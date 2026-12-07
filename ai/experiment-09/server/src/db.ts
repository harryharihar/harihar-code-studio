import { mkdirSync } from "node:fs";
import { Pool } from "pg";

// The server's big register: real PostgreSQL when DATABASE_URL is set, otherwise PGlite (PostgreSQL in a folder).
export type Row = Record<string, any>;
export interface DB { q(sql: string, params?: unknown[]): Promise<Row[]>; close(): Promise<void> }

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, summary TEXT NOT NULL DEFAULT '',
  summarized_upto BIGINT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY, conversation_id TEXT NOT NULL, user_id TEXT NOT NULL, client_id TEXT,
  role TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'done',
  reply JSONB, created_at TIMESTAMPTZ DEFAULT now());
-- idempotency: one client id = one message, even if the phone sends it twice
CREATE UNIQUE INDEX IF NOT EXISTS one_message_once ON messages (user_id, client_id) WHERE client_id IS NOT NULL;
-- cache: answers to stand-alone questions, reused for 24 hours
CREATE TABLE IF NOT EXISTS answer_cache (
  question TEXT PRIMARY KEY, answer TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS usage_log (
  id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, conversation_id TEXT, feature TEXT NOT NULL,
  input_tokens INT NOT NULL DEFAULT 0, cached_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0,
  usd NUMERIC, ms INT, first_ms INT, created_at TIMESTAMPTZ DEFAULT now());

-- Experiment 09 · production layer
-- one row per AI call (metrics + alerts). No message text in here.
CREATE TABLE IF NOT EXISTS ai_calls (
  id BIGSERIAL PRIMARY KEY, trace_id TEXT NOT NULL, user_id TEXT NOT NULL, conversation_id TEXT, result TEXT NOT NULL,
  provider TEXT, model TEXT, prompt_version TEXT, input_tokens INT NOT NULL DEFAULT 0, output_tokens INT NOT NULL DEFAULT 0,
  usd NUMERIC, first_ms INT, total_ms INT, fallback BOOLEAN NOT NULL DEFAULT false, attempts INT NOT NULL DEFAULT 0,
  redacted INT NOT NULL DEFAULT 0, at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS ai_calls_at ON ai_calls (at);
-- remote config: one row, changed from the Control Room
CREATE TABLE IF NOT EXISTS app_config (id INT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT now());
-- 👍 / 👎 from users, with the prompt version and model that made the answer
CREATE TABLE IF NOT EXISTS feedback (
  id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, trace_id TEXT NOT NULL, rating SMALLINT NOT NULL,
  question TEXT NOT NULL DEFAULT '', answer TEXT NOT NULL DEFAULT '', prompt_version TEXT, model TEXT,
  in_golden BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS one_vote ON feedback (user_id, trace_id);
-- the golden set grows from real users' 👎 questions
CREATE TABLE IF NOT EXISTS golden_extra (id BIGSERIAL PRIMARY KEY, question TEXT UNIQUE NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
-- every exam run, so you can see the score of each prompt version
CREATE TABLE IF NOT EXISTS eval_runs (
  id BIGSERIAL PRIMARY KEY, prompt_version TEXT NOT NULL, passed INT NOT NULL, total INT NOT NULL, details JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
`;

export async function openDB(url = process.env.DATABASE_URL, dir: string | null = ".data"): Promise<DB> {
  if (url) {
    const pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL || 10) }); // connection pool: a few doors, reused
    await pool.query(SCHEMA);
    return { q: async (s, p) => (await pool.query(s, p as any[])).rows, close: () => pool.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = dir ? new PGlite(`${dir}/pg`) : new PGlite();
  await lite.exec(SCHEMA);
  return { q: async (s, p) => (await lite.query(s, p as any[])).rows as Row[], close: () => lite.close() };
}
