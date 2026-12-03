import { randomUUID } from "node:crypto";
import type { DB } from "./db";
import { addUsage, ZERO, type Item, type LLM, type Usage } from "./llm";
import { logUsage, roughTokens } from "./usage";

const KEEP = 6;          // the newest messages go to the AI word for word
const SUMMARIZE_AT = 10; // older ones are squeezed into a short summary (context window + cost)
const CACHE_HOURS = () => Number(process.env.CACHE_HOURS ?? 24);

export const instructions = (summary: string) => `You are a warm, helpful AI assistant in a mobile app by Harihar Code Studio.
- Reply in the user's language. If they write Hinglish, reply in simple Hinglish with English letters.
- Keep answers short. Plain text only, no Markdown. Use "•" for lists. Show money in ₹.${summary ? `\n\nEarlier in this chat (summary): ${summary}` : ""}`;

type Emit = (e: object) => void;
type Run = { text: string; subs: Set<Emit>; stop: AbortController; final?: object };

// Answers that are still being written. If the phone's connection breaks, the answer keeps being written here,
// and the phone can join again with the same client id and get the rest.
const runs = new Map<string, Run>();
const key = (userId: string, clientId: string) => `${userId}:${clientId}`;

// Stop button: the phone tells the server, and the server stops the AI. No more tokens, no more bill.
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

const normalize = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}₹ ]/gu, " ").replace(/\s+/g, " ").trim();

async function ensureConversation(db: DB, userId: string, id: string, firstText: string) {
  await db.q("INSERT INTO conversations (id, user_id, title) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING", [id, userId, firstText.slice(0, 60)]);
  const [c] = await db.q("SELECT * FROM conversations WHERE id=$1", [id]);
  if (c.user_id !== userId) throw Object.assign(new Error("Chat not found."), { status: 404 });
  return c;
}

// The AI remembers nothing. Before every answer the server hands it a short summary + the last few messages.
async function context(db: DB, llm: LLM, conv: any): Promise<{ input: Item[]; summary: string; usage: Usage }> {
  const rows = await db.q("SELECT id, role, content FROM messages WHERE conversation_id=$1 AND id>$2 AND content<>'' AND status<>'failed' ORDER BY id", [conv.id, conv.summarized_upto]);
  let summary = conv.summary as string, usage = ZERO, keep = rows;
  if (rows.length > SUMMARIZE_AT) {
    const old = rows.slice(0, rows.length - KEEP);
    keep = rows.slice(-KEEP);
    const r = await llm.stream({
      instructions: "Summarize this chat in under 60 words. Keep names, dates, amounts, likes and dislikes.",
      input: [{ role: "user", content: `${summary ? `Old summary: ${summary}\n` : ""}${old.map((m) => `${m.role}: ${m.content}`).join("\n")}` }],
    });
    summary = r.text; usage = r.usage;
    await db.q("UPDATE conversations SET summary=$2, summarized_upto=$3 WHERE id=$1", [conv.id, summary, old.at(-1)!.id]);
  }
  return { input: keep.map((m) => ({ role: m.role, content: m.content })), summary, usage };
}

type ChatArgs = { db: DB; llm: LLM; userId: string; conversationId: string; clientId: string; text: string; emit: Emit; gone: AbortSignal };

export async function chat(o: ChatArgs) {
  const { db, userId, clientId } = o;
  await ensureConversation(db, userId, o.conversationId, o.text);

  // Idempotency: the same client id is saved once, answered once, and paid once.
  const ins = await db.q(
    "INSERT INTO messages (conversation_id, user_id, client_id, role, content, status) VALUES ($1,$2,$3,'user',$4,'working') ON CONFLICT (user_id, client_id) WHERE client_id IS NOT NULL DO NOTHING RETURNING id",
    [o.conversationId, userId, clientId, o.text]);
  if (!ins.length) {
    const live = runs.get(key(userId, clientId));
    if (live) { o.emit({ t: "resume", text: live.text }); return follow(live, o.emit, o.gone); } // still writing: join it
    const [old] = await db.q("SELECT id, reply FROM messages WHERE user_id=$1 AND client_id=$2", [userId, clientId]);
    if (old.reply) { o.emit({ ...old.reply, replayed: true }); return; } // already answered: send the same answer, no new bill
    await db.q("UPDATE messages SET status='working' WHERE id=$1", [old.id]); // the server restarted mid-answer: answer it now
  }

  const run: Run = { text: "", subs: new Set(), stop: new AbortController() };
  runs.set(key(userId, clientId), run);
  const done = answer(o, run).finally(() => runs.delete(key(userId, clientId)));
  done.catch(() => {}); // errors are sent to the phone inside answer()
  return follow(run, o.emit, o.gone); // if the phone leaves, the answer still finishes on the server
}

async function answer(o: ChatArgs, run: Run) {
  const { db, llm, userId, conversationId, clientId } = o;
  const started = Date.now();
  const finish = async (final: object, status: string) => {
    run.final = final;
    await db.q("UPDATE messages SET status=$3, reply=$4 WHERE user_id=$1 AND client_id=$2", [userId, clientId, status, JSON.stringify(final)]);
    broadcast(run, final);
  };
  let firstMs: number | null = null, sent = 0;
  try {
    const [conv] = await db.q("SELECT * FROM conversations WHERE id=$1", [conversationId]);
    const c = await context(db, llm, conv);
    const earlier = c.input.length - 1;
    broadcast(run, { t: "context", messages: earlier, summary: Boolean(c.summary) });

    // Cache: a stand-alone question (nothing before it) that was answered recently is answered from the register.
    const standalone = earlier === 0 && !c.summary;
    if (standalone) {
      const [hit] = await db.q(`SELECT answer FROM answer_cache WHERE question=$1 AND created_at > now() - ($2 || ' hours')::interval`, [normalize(o.text), String(CACHE_HOURS())]);
      if (hit) {
        run.text = hit.answer;
        broadcast(run, { t: "delta", text: hit.answer });
        const usage = await logUsage(db, userId, conversationId, "saved answer", ZERO, { ms: Date.now() - started, firstMs: Date.now() - started });
        await db.q("INSERT INTO messages (conversation_id, user_id, role, content) VALUES ($1,$2,'assistant',$3)", [conversationId, userId, hit.answer]);
        return finish({ t: "done", messageId: randomUUID(), text: hit.answer, usage, cached: true, ms: Date.now() - started, firstMs: Date.now() - started, model: llm.model, context: 0 }, "done");
      }
    }

    const ins = instructions(c.summary);
    sent = roughTokens(ins) + roughTokens(c.input.map((m) => m.content).join("\n"));
    const r = await llm.stream({
      instructions: ins, input: c.input, signal: run.stop.signal,
      onText: (t) => { firstMs ??= Date.now() - started; run.text += t; broadcast(run, { t: "delta", text: t }); },
    });
    const ms = Date.now() - started;
    const usage = await logUsage(db, userId, conversationId, "chat", addUsage(r.usage, c.usage), { ms, firstMs });
    await db.q("INSERT INTO messages (conversation_id, user_id, role, content) VALUES ($1,$2,'assistant',$3)", [conversationId, userId, r.text]);
    if (standalone) await db.q("INSERT INTO answer_cache (question, answer) VALUES ($1,$2) ON CONFLICT (question) DO UPDATE SET answer=excluded.answer, created_at=now()", [normalize(o.text), r.text]);
    await finish({ t: "done", messageId: randomUUID(), text: r.text, usage, ms, firstMs, model: llm.model, context: earlier, summary: Boolean(c.summary) }, "done");
  } catch (e: any) {
    if (run.stop.signal.aborted) {
      // Stopped: keep what was written. A stopped answer has no final count from OpenAI, so this one is an estimate.
      const usage = await logUsage(db, userId, conversationId, "stopped", { input: sent, cached: 0, output: roughTokens(run.text) }, { ms: Date.now() - started, firstMs });
      if (run.text) await db.q("INSERT INTO messages (conversation_id, user_id, role, content, status) VALUES ($1,$2,'assistant',$3,'stopped')", [conversationId, userId, run.text]);
      return finish({ t: "done", messageId: randomUUID(), text: run.text, usage, estimated: true, stopped: true, ms: Date.now() - started, firstMs, model: llm.model }, "stopped");
    }
    if (!e.status) console.error(e);
    run.final = { t: "error", code: "failed", error: e.status === 404 ? e.message : "Kuch gadbad ho gayi. Dobara try kijiye." };
    // a failed message can be sent again with the same id
    await db.q("DELETE FROM messages WHERE user_id=$1 AND client_id=$2", [userId, clientId]).catch(() => {});
    broadcast(run, run.final);
  }
}
