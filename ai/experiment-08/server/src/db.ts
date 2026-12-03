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
`;

export async function openDB(url = process.env.DATABASE_URL, dir: string | null = ".data"): Promise<DB> {
  if (url) {
    const pool = new Pool({ connectionString: url });
    await pool.query(SCHEMA);
    return { q: async (s, p) => (await pool.query(s, p as any[])).rows, close: () => pool.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = dir ? new PGlite(`${dir}/pg`) : new PGlite();
  await lite.exec(SCHEMA);
  return { q: async (s, p) => (await lite.query(s, p as any[])).rows as Row[], close: () => lite.close() };
}
