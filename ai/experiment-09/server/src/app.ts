import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { adminRoutes } from "./admin";
import { chat, stopRun } from "./chat";
import { config, publicConfig } from "./config";
import type { DB } from "./db";
import { limit, needPass, newPass, perDay } from "./guard";
import type { Providers } from "./llm";
import { traceById } from "./observe";
import { deleteUser, retentionDays } from "./privacy";
import { breakerReport } from "./reliability";
import { spentToday, splitTokens, tokensToday, usageReport } from "./usage";

// The AI gateway: the only door between the phone and the AI.
const id = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
const ChatBody = z.object({ clientId: id, conversationId: id, text: z.string().trim().min(1, "Pehle kuch likhiye.").max(2000, "Message bahut lamba hai.") });

// SSE: one open line, the server keeps sending small pieces down it.
function openStream(res: Response) {
  const gone = new AbortController();
  res.on("close", () => { if (!res.writableEnded) gone.abort(); }); // the phone left (network or app closed)
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const emit = (e: object) => { if (!res.writableEnded && !gone.signal.aborted) res.write(`data: ${JSON.stringify(e)}\n\n`); };
  return { emit, gone: gone.signal };
}

export function createApp(db: DB, providers: Providers) {
  const started = Date.now();
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "64kb" }));
  app.use((req, res, next) => {
    const t = Date.now();
    res.on("close", () => { if (process.env.NODE_ENV !== "test" && !req.path.startsWith("/admin")) console.log(`${req.method} ${req.path} ${res.statusCode} · ${Date.now() - t} ms`); });
    next();
  });

  // Health check: the platform asks "are you alive?" every few seconds. No answer = a new server is started.
  app.get("/health", async (_q, r) => {
    const db_ok = await db.q("SELECT 1").then(() => true, () => false);
    r.status(db_ok ? 200 : 503).json({ ok: db_ok, env: process.env.APP_ENV || "production", uptimeS: Math.round((Date.now() - started) / 1000), model: providers.primary.model, practice: providers.primary.fake });
  });
  // Remote config the phone reads: feature switches and a banner. Nothing secret.
  app.get("/config", (_q, r) => { r.json(publicConfig()); });
  // A public status card: is the AI healthy right now?
  app.get("/status", (_q, r) => {
    const b = breakerReport();
    r.json({ env: process.env.APP_ENV || "production", promptVersion: config().promptVersion, primary: b.primary.state, backup: b.backup.state, retentionDays: retentionDays() });
  });
  app.post("/auth/device", async (req, res) => {
    const p = z.object({ deviceId: id }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ code: "bad_request", error: "Invalid device." }); return; }
    res.json({ token: await newPass(db, p.data.deviceId) });
  });

  app.use(adminRoutes(db, providers, started)); // the Control Room has its own key

  app.use(needPass);

  const valid = (s: z.ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const p = s.safeParse(req.body);
    if (!p.success) { res.status(400).json({ code: "bad_request", error: p.error.issues[0].message }); return; }
    req.body = p.data;
    next();
  };

  app.post("/chat", valid(ChatBody), limit(db), async (req, res) => {
    const out = openStream(res);
    try { await chat({ db, providers, userId: res.locals.userId, ...req.body, ...out }); }
    catch (e: any) { if (!e.status) console.error(e); out.emit({ t: "error", code: "failed", error: e.status === 404 ? e.message : "Kuch gadbad ho gayi. Dobara try kijiye." }); }
    finally { res.end(); }
  });
  app.post("/chat/stop", valid(z.object({ clientId: id })), (req, res) => { res.json({ stopped: stopRun(res.locals.userId, req.body.clientId) }); });

  // 👍 / 👎: saved with the prompt version and model, so the team knows WHICH version made the bad answer.
  app.post("/feedback", valid(z.object({ traceId: z.string().regex(/^tr_[a-f0-9]{8}$/), rating: z.union([z.literal(1), z.literal(-1)]) })), async (req, res) => {
    const user = res.locals.userId as string;
    const [m] = await db.q("SELECT content, reply FROM messages WHERE user_id=$1 AND reply->>'traceId'=$2", [user, req.body.traceId]);
    if (!m) { res.status(404).json({ code: "not_found", error: "Answer not found." }); return; }
    await db.q(`INSERT INTO feedback (user_id, trace_id, rating, question, answer, prompt_version, model) VALUES ($1,$2,$3,$4,$5,$6,$7)
                ON CONFLICT (user_id, trace_id) DO UPDATE SET rating=excluded.rating, created_at=now()`,
      [user, req.body.traceId, req.body.rating, m.content, m.reply?.text ?? "", m.reply?.promptVersion ?? null, m.reply?.model ?? null]);
    res.json({ ok: true });
  });
  // The trace of one of MY answers (the phone shows it in the answer details).
  app.get("/trace/:id", async (req, res) => {
    const [m] = await db.q("SELECT 1 FROM messages WHERE user_id=$1 AND reply->>'traceId'=$2", [res.locals.userId, req.params.id]);
    const t = m && traceById(String(req.params.id));
    if (!t) { res.status(404).json({ error: "Trace not found." }); return; }
    res.json(t);
  });
  // "Delete my data": one button, everything on the server goes.
  app.delete("/me", async (_q, res) => { res.json({ deleted: await deleteUser(db, res.locals.userId) }); });

  app.post("/tokens", valid(z.object({ text: z.string().min(1).max(4000) })), (req, res) => { res.json(splitTokens(req.body.text)); });
  app.get("/usage", async (req, res) => {
    const user = res.locals.userId, conv = typeof req.query.conversationId === "string" ? req.query.conversationId : undefined;
    res.json({ ...(await usageReport(db, user, conv)), today: await tokensToday(db, user), spentToday: await spentToday(db, user), perDay: perDay(), model: providers.primary.model, practice: providers.primary.fake, retentionDays: retentionDays() });
  });

  app.use((e: any, _q: Request, res: Response, _n: NextFunction) => {
    if (res.headersSent) { res.end(); return; }
    if (e.type === "entity.too.large") { res.status(413).json({ code: "too_big", error: "Message is too long." }); return; }
    if (e.type === "entity.parse.failed") { res.status(400).json({ code: "bad_json", error: "Invalid request." }); return; }
    if (process.env.NODE_ENV !== "test") console.error(e);
    res.status(500).json({ code: "failed", error: "Kuch gadbad ho gayi. Dobara try kijiye." });
  });
  return app;
}
