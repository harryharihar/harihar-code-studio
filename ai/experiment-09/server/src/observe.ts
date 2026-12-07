import { createHash, randomUUID } from "node:crypto";
import type { DB } from "./db";
import { breakerReport, queueReport } from "./reliability";
import { costINR } from "./usage";

// Observability = logs + metrics + tracing + alerts.
// Every AI call gets a trace id. Each stop on its way (guardrails, cache, model, ...) writes down how long it took.
// Logs never hold what the user wrote: no message text, no names, no phone numbers.

export type Span = { name: string; start: number; ms: number; status: "ok" | "fail" | "skip" | "hit"; note?: string };
export type Trace = {
  id: string; at: number; user: string; promptVersion?: string; provider?: string; model?: string;
  result: "ok" | "cached" | "blocked" | "fallback" | "failed" | "stopped"; spans: Span[];
  totalMs?: number; firstMs?: number | null; tokens?: { input: number; output: number }; usd?: number | null; redacted?: number; feature?: string;
};

const RECENT = 150;
const recent: Trace[] = [];
export const hashUser = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 6);

export function startTrace(userId: string) {
  const t0 = Date.now();
  const tr: Trace = { id: `tr_${randomUUID().slice(0, 8)}`, at: t0, user: hashUser(userId), result: "ok", spans: [] };
  return {
    tr,
    // time one stop on the way
    begin(name: string) { const s: Span = { name, start: Date.now() - t0, ms: 0, status: "ok" }; tr.spans.push(s); return s; },
    end(s: Span, status: Span["status"] = "ok", note?: string) { s.ms = Date.now() - t0 - s.start; s.status = status; if (note) s.note = note; },
    add(s: Span) { tr.spans.push(s); },
    since: () => Date.now() - t0,
  };
}
export type Tracer = ReturnType<typeof startTrace>;

export async function finishTrace(db: DB, userId: string, conversationId: string | null, t: Tracer, extra: Partial<Trace> & { attempts?: number; fallback?: boolean }) {
  Object.assign(t.tr, extra);
  t.tr.totalMs ??= t.since();
  recent.unshift(t.tr);
  if (recent.length > RECENT) recent.pop();
  const tr = t.tr;
  // a structured log line: easy to search, no personal data
  if (process.env.NODE_ENV !== "test") console.log(JSON.stringify({ level: tr.result === "failed" ? "error" : "info", trace: tr.id, user: tr.user, result: tr.result, provider: tr.provider, model: tr.model, prompt: tr.promptVersion, ms: tr.totalMs, firstMs: tr.firstMs, tokens: tr.tokens, redacted: tr.redacted }));
  await db.q(
    `INSERT INTO ai_calls (trace_id, user_id, conversation_id, result, provider, model, prompt_version, input_tokens, output_tokens, usd, first_ms, total_ms, fallback, attempts, redacted)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [tr.id, userId, conversationId, tr.result, tr.provider ?? null, tr.model ?? null, tr.promptVersion ?? null, tr.tokens?.input ?? 0, tr.tokens?.output ?? 0,
     tr.usd ?? null, tr.firstMs ?? null, tr.totalMs ?? null, Boolean(extra.fallback), extra.attempts ?? 0, tr.redacted ?? 0]);
  return tr;
}
export const traces = (n = 40) => recent.slice(0, n);
export const traceById = (id: string) => recent.find((t) => t.id === id);
export function clearTraces() { recent.length = 0; alertsOn.clear(); alertLog.length = 0; }

// ---------- metrics: the four numbers on the dashboard, and a few more ----------
export async function metrics(db: DB) {
  const [m] = await db.q(`
    SELECT
      count(*) FILTER (WHERE at > now() - interval '1 minute')::int per_min,
      count(*) FILTER (WHERE at > now() - interval '5 minutes')::int last5,
      count(*) FILTER (WHERE at > now() - interval '5 minutes' AND result='failed')::int failed5,
      percentile_cont(0.95) WITHIN GROUP (ORDER BY total_ms) FILTER (WHERE at > now() - interval '15 minutes' AND result IN ('ok','fallback'))::int p95,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY total_ms) FILTER (WHERE at > now() - interval '15 minutes' AND result IN ('ok','fallback'))::int p50,
      avg(first_ms) FILTER (WHERE at > now() - interval '15 minutes' AND first_ms IS NOT NULL)::int first_ms,
      sum(usd) FILTER (WHERE at >= date_trunc('day', now()))::float usd_today,
      sum(usd) FILTER (WHERE at >= date_trunc('day', now()) - interval '1 day' AND at < date_trunc('day', now()))::float usd_yesterday,
      coalesce(sum(input_tokens+output_tokens) FILTER (WHERE at > now() - interval '10 minutes'),0)::int tokens10,
      coalesce(sum(input_tokens+output_tokens) FILTER (WHERE at > now() - interval '70 minutes' AND at <= now() - interval '10 minutes'),0)::int tokens_prev60,
      count(*) FILTER (WHERE at >= date_trunc('day', now()))::int today,
      count(*) FILTER (WHERE at >= date_trunc('day', now()) AND result='cached')::int cached,
      count(*) FILTER (WHERE at >= date_trunc('day', now()) AND result='blocked')::int blocked,
      count(*) FILTER (WHERE at >= date_trunc('day', now()) AND fallback)::int fallbacks,
      count(*) FILTER (WHERE at >= date_trunc('day', now()) AND result='failed')::int failed,
      count(*) FILTER (WHERE at >= date_trunc('day', now()) AND provider='small')::int small
    FROM ai_calls`);
  const series = await db.q(`
    SELECT extract(epoch FROM date_trunc('minute', at))::bigint * 1000 AS t, count(*)::int n, count(*) FILTER (WHERE result='failed')::int failed
    FROM ai_calls WHERE at > now() - interval '15 minutes' GROUP BY 1 ORDER BY 1`);
  const errorRate = m.last5 ? m.failed5 / m.last5 : 0;
  const out = {
    perMinute: m.per_min, errorRate, p95: m.p95, p50: m.p50, firstMs: m.first_ms,
    today: m.today, cached: m.cached, blocked: m.blocked, fallbacks: m.fallbacks, failed: m.failed, small: m.small,
    cacheRate: m.today ? m.cached / m.today : 0,
    spend: { usd: m.usd_today, inr: costINR(m.usd_today), yesterdayInr: costINR(m.usd_yesterday) },
    tokens10: m.tokens10, tokensPrev10avg: Math.round(m.tokens_prev60 / 6),
    series, breakers: breakerReport(), queue: queueReport(),
  };
  return { ...out, alerts: alerts(out, m.last5) };
}

// ---------- alerts: you should not have to stare at the dashboard ----------
type Alert = { id: string; level: "red" | "orange"; title: string; detail: string; since: number };
const alertsOn = new Map<string, Alert>();
const alertLog: { at: number; id: string; title: string; state: "fired" | "resolved" }[] = [];
function alerts(m: any, last5: number) {
  const want: Omit<Alert, "since">[] = [];
  if (last5 >= 5 && m.errorRate > 0.1) want.push({ id: "errors", level: "red", title: `Errors ${(m.errorRate * 100).toFixed(0)}% in 5 min`, detail: "More than 1 in 10 answers are failing." });
  if (m.p95 && m.p95 > 10_000) want.push({ id: "slow", level: "orange", title: `Slow: p95 ${(m.p95 / 1000).toFixed(1)} s`, detail: "The slowest 5% of users wait more than 10 seconds." });
  if (m.tokens10 > 3000 && m.tokens10 > 3 * Math.max(1, m.tokensPrev10avg)) want.push({ id: "spend", level: "red", title: "Spend spike: 3x normal", detail: `${m.tokens10.toLocaleString("en-IN")} tokens in the last 10 minutes.` });
  for (const [k, b] of Object.entries(m.breakers) as [string, any][]) if (b.state === "open") want.push({ id: `breaker-${k}`, level: "orange", title: `Circuit open: ${k}`, detail: "Calls to this provider are paused. The ladder uses the backup." });
  if (m.queue.waiting > 5) want.push({ id: "queue", level: "orange", title: `Queue: ${m.queue.waiting} waiting`, detail: "More people are asking than the provider allows at once." });
  const ids = new Set(want.map((w) => w.id));
  for (const w of want) if (!alertsOn.has(w.id)) { alertsOn.set(w.id, { ...w, since: Date.now() }); alertLog.unshift({ at: Date.now(), id: w.id, title: w.title, state: "fired" }); }
  for (const [id, a] of [...alertsOn]) if (!ids.has(id)) { alertsOn.delete(id); alertLog.unshift({ at: Date.now(), id, title: a.title, state: "resolved" }); }
  for (const w of want) Object.assign(alertsOn.get(w.id)!, { title: w.title, detail: w.detail });
  if (alertLog.length > 30) alertLog.length = 30;
  return { active: [...alertsOn.values()], log: alertLog };
}
