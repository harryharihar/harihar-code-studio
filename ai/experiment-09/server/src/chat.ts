import { randomUUID } from "node:crypto";
import { config, promptFor, PROMPTS } from "./config";
import type { DB } from "./db";
import { BLOCK_MESSAGE, checkInput, checkOutput, type InCheck } from "./guardrails";
import { addUsage, ZERO, type Item, type Providers, type Usage } from "./llm";
import { finishTrace, startTrace, type Tracer } from "./observe";
import { callAI, LadderExhausted, route } from "./reliability";
import { logUsage, roughTokens } from "./usage";

const KEEP = 6;          // the newest messages go to the AI word for word
const SUMMARIZE_AT = 10; // older ones are squeezed into a short summary (context window + cost)
const CACHE_HOURS = () => Number(process.env.CACHE_HOURS ?? 24);

export const instructions = (version: keyof typeof PROMPTS, summary: string) =>
  `${PROMPTS[version].text}${summary ? `\n\nEarlier in this chat (summary): ${summary}` : ""}`;

type Emit = (e: object) => void;
type Run = { text: string; subs: Set<Emit>; stop: AbortController; final?: object };

// Answers that are still being written. If the phone's connection breaks, the answer keeps being written here,
// and the phone can join again with the same client id and get the rest.
const runs = new Map<string, Run>();
const key = (userId: string, clientId: string) => `${userId}:${clientId}`;

export function stopRun(userId: string, clientId: string) {
  const r = runs.get(key(userId, clientId));
  r?.stop.abort();
  return Boolean(r);
}

function follow(run: Run, emit: Emit, gone: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (run.final) { emit(run.final); resolve(); return; }
    const sub: Emit = (e: any) => { emit(e); if (e.t === "done" || e.t === "error") { run.subs.delete(sub); resolve(); } };
    run.subs.add(sub);
    gone.addEventListener("abort", () => { run.subs.delete(sub); resolve(); }, { once: true });
  });
}
const broadcast = (run: Run, e: object) => { for (const s of [...run.subs]) s(e); };

// The cache key includes the prompt version: when the prompt changes, old saved answers are not reused.
const cacheKey = (text: string, version: string) => `${version}|${normalize(text)}`;
export const normalize = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}₹ ]/gu, " ").replace(/\s+/g, " ").trim();

async function ensureConversation(db: DB, userId: string, id: string, firstText: string) {
  await db.q("INSERT INTO conversations (id, user_id, title) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING", [id, userId, firstText.slice(0, 60)]);
  const [c] = await db.q("SELECT * FROM conversations WHERE id=$1", [id]);
  if (c.user_id !== userId) throw Object.assign(new Error("Chat not found."), { status: 404 });
  return c;
}

// The AI remembers nothing. Before every answer the server hands it a short summary + the last few messages.
async function context(db: DB, providers: Providers, conv: any): Promise<{ input: Item[]; summary: string; usage: Usage }> {
  const rows = await db.q("SELECT id, role, content FROM messages WHERE conversation_id=$1 AND id>$2 AND content<>'' AND status NOT IN ('failed','blocked') ORDER BY id", [conv.id, conv.summarized_upto]);
  let summary = conv.summary as string, usage = ZERO, keep = rows;
  if (rows.length > SUMMARIZE_AT) {
    const old = rows.slice(0, rows.length - KEEP);
    keep = rows.slice(-KEEP);
    const r = await callAI({
      providers, first: providers.small,
      instructions: "Summarize this chat in under 60 words. Keep names, dates, amounts, likes and dislikes.",
      input: [{ role: "user", content: `${summary ? `Old summary: ${summary}\n` : ""}${old.map((m) => `${m.role}: ${m.content}`).join("\n")}` }],
    });
    summary = r.text; usage = r.usage;
    await db.q("UPDATE conversations SET summary=$2, summarized_upto=$3 WHERE id=$1", [conv.id, summary, old.at(-1)!.id]);
  }
  return { input: keep.map((m) => ({ role: m.role, content: m.content })), summary, usage };
}

type ChatArgs = { db: DB; providers: Providers; userId: string; conversationId: string; clientId: string; text: string; emit: Emit; gone: AbortSignal };

export async function chat(o: ChatArgs) {
  const { db, userId, clientId } = o;
  const t = startTrace(userId);
  // Guardrails, door 1: personal data is masked BEFORE anything is saved or sent to the AI.
  const sg = t.begin("guardrails · in");
  const g = checkInput(o.text);
  t.end(sg, g.blocked ? "fail" : "ok", g.blocked ? `blocked · ${g.blocked}` : g.redacted ? `${g.redacted} personal detail${g.redacted > 1 ? "s" : ""} masked` : "clean");
  await ensureConversation(db, userId, o.conversationId, g.clean);

  // Idempotency: the same client id is saved once, answered once, and paid once.
  const ins = await db.q(
    "INSERT INTO messages (conversation_id, user_id, client_id, role, content, status) VALUES ($1,$2,$3,'user',$4,'working') ON CONFLICT (user_id, client_id) WHERE client_id IS NOT NULL DO NOTHING RETURNING id",
    [o.conversationId, userId, clientId, g.clean]);
  if (!ins.length) {
    const live = runs.get(key(userId, clientId));
    if (live) { o.emit({ t: "resume", text: live.text }); return follow(live, o.emit, o.gone); } // still writing: join it
    const [old] = await db.q("SELECT id, reply FROM messages WHERE user_id=$1 AND client_id=$2", [userId, clientId]);
    if (old.reply) { o.emit({ ...old.reply, replayed: true }); return; } // already answered: same answer, no new bill
    await db.q("UPDATE messages SET status='working' WHERE id=$1", [old.id]); // the server restarted mid-answer: answer it now
  }

  const run: Run = { text: "", subs: new Set(), stop: new AbortController() };
  runs.set(key(userId, clientId), run);
  const done = answer(o, run, g, t).finally(() => runs.delete(key(userId, clientId)));
  done.catch(() => {}); // errors are sent to the phone inside answer()
  return follow(run, o.emit, o.gone); // if the phone leaves, the answer still finishes on the server
}

async function answer(o: ChatArgs, run: Run, g: InCheck, t: Tracer) {
  const { db, providers, userId, conversationId, clientId } = o;
  const started = Date.now();
  const version = promptFor(userId);
  t.tr.promptVersion = version; t.tr.redacted = g.redacted;
  const finish = async (final: any, status: string) => {
    const out = { ...final, traceId: t.tr.id, promptVersion: version, spans: t.tr.spans, redacted: g.redacted };
    run.final = out;
    await db.q("UPDATE messages SET status=$3, reply=$4 WHERE user_id=$1 AND client_id=$2", [userId, clientId, status, JSON.stringify(out)]);
    broadcast(run, out);
  };
  const trace = (extra: any) => finishTrace(db, userId, conversationId, t, extra);

  // Door 1 said no: the AI is never called, nothing is paid.
  if (g.blocked) {
    const text = BLOCK_MESSAGE[g.blocked];
    await trace({ result: "blocked", feature: g.feature });
    return finish({ t: "done", messageId: randomUUID(), text, blocked: g.blocked, usage: { ...ZERO, usd: 0, inr: 0 }, ms: Date.now() - started, model: "guardrails" }, "blocked");
  }

  let firstMs: number | null = null, sent = 0;
  try {
    const sc = t.begin("context");
    const [conv] = await db.q("SELECT * FROM conversations WHERE id=$1", [conversationId]);
    const c = await context(db, providers, conv);
    const earlier = c.input.length - 1;
    t.end(sc, "ok", `${earlier} earlier message${earlier === 1 ? "" : "s"}${c.summary ? " + summary" : ""}`);
    broadcast(run, { t: "context", messages: earlier, summary: Boolean(c.summary) });

    // Cache: a stand-alone question answered recently comes from the register. 0 tokens, 0 cost.
    const standalone = earlier === 0 && !c.summary;
    const sk = t.begin("cache");
    if (standalone) {
      const [hit] = await db.q(`SELECT answer FROM answer_cache WHERE question=$1 AND created_at > now() - ($2 || ' hours')::interval`, [cacheKey(g.clean, version), String(CACHE_HOURS())]);
      if (hit) {
        t.end(sk, "hit", "saved answer · 0 tokens");
        run.text = hit.answer;
        broadcast(run, { t: "delta", text: hit.answer });
        const usage = await logUsage(db, userId, conversationId, "saved answer", ZERO, { ms: Date.now() - started, firstMs: Date.now() - started });
        await db.q("INSERT INTO messages (conversation_id, user_id, role, content) VALUES ($1,$2,'assistant',$3)", [conversationId, userId, hit.answer]);
        await trace({ result: "cached", provider: "cache", model: "saved answer", tokens: { input: 0, output: 0 }, usd: 0, firstMs: Date.now() - started });
        return finish({ t: "done", messageId: randomUUID(), text: hit.answer, usage, cached: true, ms: Date.now() - started, firstMs: Date.now() - started, model: "saved answer", context: 0 }, "done");
      }
      t.end(sk, "skip", "miss");
    } else t.end(sk, "skip", "follow-up · not cached");

    // Model routing + max tokens come from remote config.
    const cfg = config();
    const first = route(g.clean, cfg.routing, providers);
    const ins = instructions(version, c.summary);
    sent = roughTokens(ins) + roughTokens(c.input.map((m) => m.content).join("\n"));
    const sm = t.begin(`model · ${first.name}`);
    const r = await callAI({
      providers, first, instructions: ins, input: c.input, signal: run.stop.signal, maxTokens: cfg.maxTokens,
      onText: (x) => { firstMs ??= Date.now() - started; run.text += x; broadcast(run, { t: "delta", text: x }); },
    });
    t.end(sm, r.fallback ? "fail" : "ok", r.fallback ? `${first.name} failed → ${r.provider}` : `${r.model}${r.waitedMs > 50 ? ` · waited ${r.waitedMs} ms in queue` : ""}`);
    for (const a of r.attempts) t.add({ name: `  ↳ ${a.provider} · try ${a.try || "-"}`, start: sm.start, ms: a.ms, status: a.ok ? "ok" : a.skipped ? "skip" : "fail", note: a.ok ? "answered" : a.error });

    // Guardrails, door 2: the answer is checked before it reaches the user.
    const so = t.begin("guardrails · out");
    const out = checkOutput(r.text);
    t.end(so, out.ok ? "ok" : "fail", out.ok ? "safe" : out.reason);
    const text = out.ok ? r.text : BLOCK_MESSAGE.prompt_leak;

    const ms = Date.now() - started;
    const usage = await logUsage(db, userId, conversationId, "chat", addUsage(r.usage, c.usage), { ms, firstMs });
    await db.q("INSERT INTO messages (conversation_id, user_id, role, content) VALUES ($1,$2,'assistant',$3)", [conversationId, userId, text]);
    if (standalone && out.ok && !r.fallback) await db.q("INSERT INTO answer_cache (question, answer) VALUES ($1,$2) ON CONFLICT (question) DO UPDATE SET answer=excluded.answer, created_at=now()", [cacheKey(g.clean, version), text]);
    await trace({ result: r.fallback ? "fallback" : "ok", provider: r.provider, model: r.model, tokens: { input: usage.input, output: usage.output }, usd: usage.usd, firstMs, totalMs: ms, fallback: r.fallback, attempts: r.attempts.length });
    await finish({ t: "done", messageId: randomUUID(), text, usage, ms, firstMs, model: r.model, provider: r.provider, fallback: r.fallback, attempts: r.attempts, context: earlier, summary: Boolean(c.summary), guarded: !out.ok }, "done");
  } catch (e: any) {
    if (run.stop.signal.aborted) {
      // Stopped: keep what was written. A stopped answer has no final count from the provider, so this one is an estimate.
      const usage = await logUsage(db, userId, conversationId, "stopped", { input: sent, cached: 0, output: roughTokens(run.text) }, { ms: Date.now() - started, firstMs });
      if (run.text) await db.q("INSERT INTO messages (conversation_id, user_id, role, content, status) VALUES ($1,$2,'assistant',$3,'stopped')", [conversationId, userId, run.text]);
      await trace({ result: "stopped", tokens: { input: usage.input, output: usage.output }, usd: usage.usd, firstMs });
      return finish({ t: "done", messageId: randomUUID(), text: run.text, usage, estimated: true, stopped: true, ms: Date.now() - started, firstMs, model: "stopped" }, "stopped");
    }
    // Step 5 of the ladder: every provider failed. Be honest, keep the question, let the user retry.
    if (e instanceof LadderExhausted) for (const a of e.attempts) t.add({ name: `  ↳ ${a.provider} · try ${a.try || "-"}`, start: 0, ms: a.ms, status: a.skipped ? "skip" : "fail", note: a.error });
    else if (!e.status) console.error(e);
    await trace({ result: "failed", attempts: e instanceof LadderExhausted ? e.attempts.length : 0 });
    const fail = {
      t: "error", code: e instanceof LadderExhausted ? "ai_down" : "failed", traceId: t.tr.id,
      error: e.status === 404 ? e.message : e instanceof LadderExhausted ? "AI service abhi busy hai. Aapka sawaal save hai, thodi der baad Retry dabaiye." : "Kuch gadbad ho gayi. Dobara try kijiye.",
    };
    // a failed message can be sent again with the same id
    await db.q("DELETE FROM messages WHERE user_id=$1 AND client_id=$2", [userId, clientId]).catch(() => {});
    run.final = fail;
    broadcast(run, fail);
  }
}

// Used by the evals runner: the same doors and the same model, but nothing is saved.
export async function answerOnce(providers: Providers, version: keyof typeof PROMPTS, question: string) {
  const g = checkInput(question);
  if (g.blocked) return { text: BLOCK_MESSAGE[g.blocked], blocked: true };
  const r = await callAI({ providers, first: providers.primary, instructions: instructions(version, ""), input: [{ role: "user", content: g.clean }], maxTokens: config().maxTokens });
  const out = checkOutput(r.text);
  return { text: out.ok ? r.text : BLOCK_MESSAGE.prompt_leak, blocked: !out.ok };
}
