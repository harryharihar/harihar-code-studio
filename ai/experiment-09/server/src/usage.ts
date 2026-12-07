import { countTokens, decode, encode } from "gpt-tokenizer/encoding/o200k_base";
import type { DB } from "./db";
import type { Usage } from "./llm";

const num = (v: string | undefined) => (v && Number.isFinite(Number(v)) ? Number(v) : null);

// Cost is shown only when the prices are set in .env, never guessed.
export function costUSD(u: Usage): number | null {
  const i = num(process.env.PRICE_INPUT), o = num(process.env.PRICE_OUTPUT);
  if (i === null || o === null) return null;
  const c = num(process.env.PRICE_CACHED) ?? i;
  return ((u.input - u.cached) * i + u.cached * c + u.output * o) / 1e6;
}
export function costINR(usd: number | null): number | null {
  const rate = num(process.env.USD_TO_INR);
  return usd === null || rate === null ? null : usd * rate;
}

export const roughTokens = (text: string) => countTokens(text);

// Shows how a sentence is cut into tokens. Pieces that would break a letter are joined back.
export function splitTokens(text: string) {
  const ids = encode(text);
  const pieces: { text: string; count: number }[] = [];
  let pending: number[] = [];
  for (const id of ids) {
    pending.push(id);
    const t = decode(pending);
    if (t.includes("�")) continue;
    pieces.push({ text: t, count: pending.length });
    pending = [];
  }
  if (pending.length) pieces.push({ text: decode(pending), count: pending.length });
  return { total: ids.length, pieces };
}

export async function logUsage(db: DB, userId: string, conversationId: string | null, feature: string, u: Usage, t?: { ms?: number; firstMs?: number | null }) {
  const usd = costUSD(u);
  await db.q(
    `INSERT INTO usage_log (user_id, conversation_id, feature, input_tokens, cached_tokens, output_tokens, usd, ms, first_ms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [userId, conversationId, feature, u.input, u.cached, u.output, usd, t?.ms ?? null, t?.firstMs ?? null],
  );
  return { ...u, usd, inr: costINR(usd) };
}

export async function usageReport(db: DB, userId: string, conversationId?: string) {
  const where = conversationId ? "user_id=$1 AND conversation_id=$2" : "user_id=$1";
  const p = conversationId ? [userId, conversationId] : [userId];
  const [t] = await db.q(
    `SELECT count(*) FILTER (WHERE feature='chat')::int answers, count(*) FILTER (WHERE feature='saved answer')::int saved,
            count(*) FILTER (WHERE feature='stopped')::int stopped,
            coalesce(sum(input_tokens),0)::int input, coalesce(sum(cached_tokens),0)::int cached, coalesce(sum(output_tokens),0)::int output,
            sum(usd)::float usd, avg(first_ms) FILTER (WHERE first_ms IS NOT NULL)::int first_ms
     FROM usage_log WHERE ${where}`, p);
  return { ...t, inr: costINR(t.usd) };
}

export async function tokensToday(db: DB, userId: string) {
  const [r] = await db.q(`SELECT coalesce(sum(input_tokens+output_tokens),0)::int n FROM usage_log WHERE user_id=$1 AND created_at >= date_trunc('day', now())`, [userId]);
  return r.n as number;
}
export async function spentToday(db: DB, userId: string) {
  const [r] = await db.q(`SELECT sum(usd)::float usd FROM usage_log WHERE user_id=$1 AND created_at >= date_trunc('day', now())`, [userId]);
  return { usd: r.usd as number | null, inr: costINR(r.usd) };
}
