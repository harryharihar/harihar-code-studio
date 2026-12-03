import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { chat, stopRun } from "./chat";
import type { DB } from "./db";
import { limit, needPass, newPass, perDay } from "./guard";
import type { LLM } from "./llm";
import { spentToday, splitTokens, tokensToday, usageReport } from "./usage";

// The AI gateway: the only door between the phone and the AI.
const id = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
const ChatBody = z.object({ clientId: id, conversationId: id, text: z.string().trim().min(1, "Pehle kuch likhiye.").max(2000) });

// SSE: one open line, the server keeps sending small pieces down it.
function openStream(res: Response) {
  const gone = new AbortController();
  res.on("close", () => { if (!res.writableEnded) gone.abort(); }); // the phone left (network or app closed)
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const emit = (e: object) => { if (!res.writableEnded && !gone.signal.aborted) res.write(`data: ${JSON.stringify(e)}\n\n`); };
  return { emit, gone: gone.signal };
}

export function createApp(db: DB, llm: LLM) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "64kb" }));
  app.use((req, res, next) => {
    const t = Date.now();
    res.on("close", () => { if (process.env.NODE_ENV !== "test") console.log(`${req.method} ${req.path} ${res.statusCode} · ${Date.now() - t} ms`); });
    next();
  });

  app.get("/health", (_q, r) => { r.json({ ok: true, model: llm.model, practice: llm.fake }); });
  app.post("/auth/device", async (req, res) => {
    const p = z.object({ deviceId: id }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ code: "bad_request", error: "Invalid device." }); return; }
    res.json({ token: await newPass(db, p.data.deviceId) });
  });

  app.use(needPass);

  const valid = (s: z.ZodType) => (req: Request, res: Response, next: NextFunction) => {
    const p = s.safeParse(req.body);
    if (!p.success) { res.status(400).json({ code: "bad_request", error: p.error.issues[0].message }); return; }
    req.body = p.data;
    next();
  };

  app.post("/chat", valid(ChatBody), limit(db), async (req, res) => {
    const out = openStream(res);
    try { await chat({ db, llm, userId: res.locals.userId, ...req.body, ...out }); }
    catch (e: any) { if (!e.status) console.error(e); out.emit({ t: "error", code: "failed", error: e.status === 404 ? e.message : "Kuch gadbad ho gayi. Dobara try kijiye." }); }
    finally { res.end(); }
  });
  app.post("/chat/stop", valid(z.object({ clientId: id })), (req, res) => { res.json({ stopped: stopRun(res.locals.userId, req.body.clientId) }); });

  app.post("/tokens", valid(z.object({ text: z.string().min(1).max(4000) })), (req, res) => { res.json(splitTokens(req.body.text)); });
  app.get("/usage", async (req, res) => {
    const user = res.locals.userId, conv = typeof req.query.conversationId === "string" ? req.query.conversationId : undefined;
    res.json({ ...(await usageReport(db, user, conv)), today: await tokensToday(db, user), spentToday: await spentToday(db, user), perDay: perDay(), model: llm.model, practice: llm.fake });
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
