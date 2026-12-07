import { randomUUID, timingSafeEqual } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import { z } from "zod";
import { chat } from "./chat";
import { config, DEFAULTS, PROMPTS, resetConfig, saveConfig, type PromptVersion } from "./config";
import type { DB } from "./db";
import { latestScore, runEvals, scoreboard } from "./evals";
import type { Providers } from "./llm";
import { clearTraces, metrics, traceById, traces } from "./observe";
import { retentionDays } from "./privacy";
import { resetBreakers } from "./reliability";

// The Control Room: the team's side of production. It lives on the server (never in the user's app)
// and every call needs the admin key from .env.
const adminKey = () => process.env.ADMIN_KEY || "";
function needAdmin(req: Request, res: Response, next: NextFunction) {
  const got = Buffer.from(String(req.headers["x-admin-key"] ?? "")), want = Buffer.from(adminKey());
  if (!want.length || got.length !== want.length || !timingSafeEqual(got, want)) { res.status(401).json({ code: "no_admin", error: "Admin key needed." }); return; }
  next();
}

const version = z.enum(["v1", "v2", "v3"]);
const ConfigPatch = z.object({
  promptVersion: version.optional(),
  rollout: z.object({ version: version.nullable().optional(), percent: z.number().int().min(0).max(100).optional() }).optional(),
  routing: z.boolean().optional(),
  maxTokens: z.number().int().min(20).max(4000).optional(),
  features: z.object({ studyPlan: z.boolean().optional(), travel: z.boolean().optional(), explain: z.boolean().optional() }).optional(),
  banner: z.string().max(140).nullable().optional(),
  chaos: z.object({ primaryDown: z.boolean().optional(), slowPrimary: z.boolean().optional(), rateLimited: z.boolean().optional() }).optional(),
}).strict();

const LOAD_QUESTIONS = ["3 din mein Python basics seekhne ka plan do", "Python list ek line mein samjhao", "Weekend trip ke liye packing list banao", "hi", "Kal maa ka birthday hai, budget 500 rupaye hai", "maa ke liye 4 line ki kavita"];
let load = { running: false, sent: 0, done: 0, failed: 0, users: 0, startedAt: 0, endedAt: 0 };

export function adminRoutes(db: DB, providers: Providers, started: number) {
  const r = express.Router();
  const dir = path.join(__dirname, "..", "console");
  r.get("/console", (_q, res) => { res.sendFile(path.join(dir, "index.html")); });
  r.use("/console", express.static(dir));
  r.use("/admin", needAdmin);

  r.get("/admin/overview", async (_q, res) => {
    const fb = await db.q("SELECT id, rating, question, answer, prompt_version, model, in_golden, created_at FROM feedback ORDER BY id DESC LIMIT 20");
    const golden = await db.q("SELECT id, question FROM golden_extra ORDER BY id");
    res.json({
      env: process.env.APP_ENV || "production", practice: providers.primary.fake, uptimeS: Math.round((Date.now() - started) / 1000),
      models: { primary: providers.primary.model, backup: providers.backup.model, small: providers.small.model },
      config: config(), prompts: Object.fromEntries(Object.entries(PROMPTS).map(([k, v]) => [k, v.label])),
      metrics: await metrics(db), traces: traces(30), evals: await scoreboard(db), feedback: fb, golden, load, retentionDays: retentionDays(),
    });
  });
  r.get("/admin/trace/:id", (req, res) => { const t = traceById(String(req.params.id)); if (!t) { res.status(404).json({ error: "Trace not found." }); return; } res.json(t); });

  r.post("/admin/config", async (req, res) => {
    const p = ConfigPatch.safeParse(req.body);
    if (!p.success) { res.status(400).json({ code: "bad_request", error: p.error.issues[0].message }); return; }
    // The eval gate: a prompt version goes live (fully or in a rollout) only after a full pass on the exam.
    for (const v of [p.data.promptVersion, p.data.rollout?.version].filter(Boolean) as PromptVersion[]) {
      if (v === config().promptVersion && v !== p.data.rollout?.version) continue;
      const s = await latestScore(db, v);
      if (!s) { res.status(409).json({ code: "eval_gate", error: `${v} has not taken the exam yet. Run evals first.` }); return; }
      if (!s.ok) { res.status(409).json({ code: "eval_gate", error: `${v} scored ${s.passed}/${s.total}. Score gira, live nahi jaayega.` }); return; }
    }
    res.json(await saveConfig(db, p.data as any));
  });
  r.post("/admin/evals", async (req, res) => {
    const p = z.object({ version }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: "Pick v1, v2 or v3." }); return; }
    res.json(await runEvals(db, providers, p.data.version));
  });
  r.post("/admin/golden", async (req, res) => {
    const p = z.object({ feedbackId: z.number().int() }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: "feedbackId needed." }); return; }
    const [f] = await db.q("UPDATE feedback SET in_golden=true WHERE id=$1 RETURNING question", [p.data.feedbackId]);
    if (!f?.question) { res.status(404).json({ error: "Feedback not found." }); return; }
    await db.q("INSERT INTO golden_extra (question) VALUES ($1) ON CONFLICT (question) DO NOTHING", [f.question]);
    res.json({ ok: true });
  });

  // Load test: many pretend users at the same time, through the SAME pipeline (queue, cache, ladder, metrics).
  r.post("/admin/loadtest", async (req, res) => {
    const p = z.object({ users: z.number().int().min(1).max(500) }).safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: "users: 1–500" }); return; }
    if (load.running) { res.status(409).json({ error: "A load test is already running." }); return; }
    load = { running: true, sent: 0, done: 0, failed: 0, users: p.data.users, startedAt: Date.now(), endedAt: 0 };
    res.json(load);
    const gone = new AbortController().signal;
    await Promise.all(Array.from({ length: p.data.users }, async (_, i) => {
      const q = LOAD_QUESTIONS[i % LOAD_QUESTIONS.length] + (i % 3 ? ` (user ${i})` : ""); // some repeat (cache hits), most are new
      load.sent++;
      let failed = false;
      await chat({ db, providers, userId: `load-${i}`, conversationId: `load-${randomUUID()}`, clientId: randomUUID(), text: q, gone, emit: (e: any) => { if (e.t === "error") failed = true; } }).catch(() => { failed = true; });
      if (failed) load.failed++; else load.done++;
    }));
    load.running = false; load.endedAt = Date.now();
  });

  // Back to a clean demo: switches off, breakers closed, traces cleared. Data stays.
  r.post("/admin/reset", async (_q, res) => {
    resetConfig(); await saveConfig(db, structuredClone(DEFAULTS)); resetBreakers(); clearTraces();
    res.json({ ok: true });
  });
  return r;
}
