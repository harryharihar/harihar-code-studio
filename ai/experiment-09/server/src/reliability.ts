import { config } from "./config";
import type { Item, LLM, Providers, Usage } from "./llm";

// Reliability: the fallback ladder.
// 1 Timeout → 2 Retry with backoff → 3 Circuit breaker → 4 Backup model → 5 Honest message (the caller does step 5).

const num = (k: string, d: number) => (process.env[k] && Number.isFinite(Number(process.env[k])) ? Number(process.env[k]) : d);
export const firstWordTimeout = () => num("FIRST_WORD_TIMEOUT_MS", 8000); // no first word in time = give up on this try
const retries = () => num("RETRIES", 2);
const backoffMs = () => num("BACKOFF_MS", 400);                            // 400 ms, 800 ms, 1.6 s ...
const breakAfter = () => num("BREAKER_FAILS", 3);                          // this many failures in a row opens the breaker
const coolMs = () => num("BREAKER_COOL_MS", 20_000);                      // then it rests, and tries one call ("half open")

// ---------- circuit breaker: like the fuse in a house ----------
type BreakerState = "closed" | "open" | "half-open";
class Breaker {
  state: BreakerState = "closed"; fails = 0; openedAt = 0;
  canTry() {
    if (this.state === "open" && Date.now() - this.openedAt >= coolMs()) this.state = "half-open";
    return this.state !== "open";
  }
  ok() { this.fails = 0; this.state = "closed"; }
  fail() {
    this.fails++;
    if (this.state === "half-open" || this.fails >= breakAfter()) { this.state = "open"; this.openedAt = Date.now(); }
  }
}
export const breakers: Record<string, Breaker> = { primary: new Breaker(), backup: new Breaker(), small: new Breaker() };
export function resetBreakers() { for (const b of Object.values(breakers)) { b.state = "closed"; b.fails = 0; } }
export const breakerReport = () => Object.fromEntries(Object.entries(breakers).map(([k, b]) => [k, { state: b.canTry() ? b.state : "open", fails: b.fails, retryInMs: b.state === "open" ? Math.max(0, coolMs() - (Date.now() - b.openedAt)) : 0 }]));

// ---------- provider limits: a queue in front of the AI ----------
// Only a few calls go to the provider at the same time. The rest wait in line instead of getting "429 too many requests".
const maxInFlight = () => num("MAX_IN_FLIGHT", 8);
let inFlight = 0;
const line: (() => void)[] = [];
export const queueReport = () => ({ inFlight, waiting: line.length, max: maxInFlight() });
async function enter() {
  if (inFlight < maxInFlight()) { inFlight++; return; }
  await new Promise<void>((r) => line.push(r));
  inFlight++;
}
function leave() { inFlight--; line.shift()?.(); }

// ---------- practice drills (chaos switches) ----------
// Turned on from the Control Room, so you can rehearse launch night: the primary provider goes down, gets slow, or rate-limits.
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((ok, fail) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); fail(Object.assign(new Error("aborted"), { name: "AbortError" })); }, { once: true });
});
async function drills(p: LLM, signal: AbortSignal) {
  if (p.name !== "primary") return;
  const c = config().chaos;
  if (c.primaryDown) { await sleep(300, signal); throw Object.assign(new Error("503 · provider unavailable"), { status: 503 }); }
  if (c.rateLimited) { await sleep(150, signal); throw Object.assign(new Error("429 · too many requests"), { status: 429 }); }
  if (c.slowPrimary) await sleep(firstWordTimeout() + 2000, signal); // slower than our timeout
}

export type Attempt = { provider: string; model: string; try: number; ok: boolean; ms: number; error?: string; skipped?: boolean };
export class LadderExhausted extends Error { constructor(public attempts: Attempt[]) { super("All providers failed."); } }

type CallArgs = { instructions: string; input: Item[]; maxTokens?: number; signal?: AbortSignal; onText?: (t: string) => void; first: LLM; providers: Providers };

// One call, going down the ladder until something answers.
export async function callAI(a: CallArgs): Promise<{ text: string; usage: Usage; provider: string; model: string; attempts: Attempt[]; fallback: boolean; waitedMs: number }> {
  const order = a.first === a.providers.backup ? [a.first] : [a.first, a.providers.backup]; // 4. backup model is the next step
  const attempts: Attempt[] = [];
  let waitedMs = 0;
  for (const p of order) {
    const br = breakers[p.name];
    if (!br.canTry()) { attempts.push({ provider: p.name, model: p.model, try: 0, ok: false, ms: 0, skipped: true, error: "circuit open · skipped" }); continue; }
    for (let t = 1; t <= retries() + 1; t++) {
      if (a.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      const local = new AbortController();
      const stopLocal = () => local.abort();
      a.signal?.addEventListener("abort", stopLocal, { once: true });
      let wrote = false;
      const q0 = Date.now(); await enter(); waitedMs += Date.now() - q0; // wait in line first; the line is not the provider's fault
      const started = Date.now();
      const timer = setTimeout(() => { if (!wrote) local.abort(new Error("timeout")); }, firstWordTimeout()); // 1. timeout starts when the call starts
      try {
        await drills(p, local.signal);
        const r = await p.stream({ instructions: a.instructions, input: a.input, maxTokens: a.maxTokens, signal: local.signal, onText: (x) => { wrote = true; a.onText?.(x); } });
        br.ok();
        attempts.push({ provider: p.name, model: p.model, try: t, ok: true, ms: Date.now() - started });
        return { ...r, provider: p.name, model: p.model, attempts, fallback: p.name !== a.first.name, waitedMs };
      } catch (e: any) {
        if (a.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" }); // the user pressed Stop
        const timedOut = local.signal.aborted && !wrote;
        attempts.push({ provider: p.name, model: p.model, try: t, ok: false, ms: Date.now() - started, error: timedOut ? `timeout · no first word in ${firstWordTimeout() / 1000}s` : (e.message ?? "failed") });
        br.fail();
        if (wrote) throw new LadderExhausted(attempts); // half an answer already went out: don't mix two answers
        if (!br.canTry()) break;                         // 3. breaker opened: stop knocking, go to the backup
        if (t <= retries()) await sleep(backoffMs() * 2 ** (t - 1), a.signal); // 2. retry, waiting a bit longer each time
      } finally { clearTimeout(timer); leave(); a.signal?.removeEventListener("abort", stopLocal); }
    }
  }
  throw new LadderExhausted(attempts);
}

// Model routing: easy questions go to a small, cheap model. Long or planning questions go to the big one.
const HARD = /(plan|step|strategy|compare|kaise|why|kyun|explain in detail|poora|detail|code|program)/i;
export function route(text: string, routing: boolean, providers: Providers): LLM {
  if (!routing) return providers.primary;
  const words = text.trim().split(/\s+/).length;
  return words <= 12 && !HARD.test(text) ? providers.small : providers.primary;
}
