import { mkdirSync } from "node:fs";
import pg from "pg";

export type Row = Record<string, any>;
export interface DB { q(sql: string, params?: unknown[]): Promise<Row[]>; close(): Promise<void> }

const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer TEXT NOT NULL,
  source TEXT NOT NULL,                       -- app or web
  items JSONB NOT NULL,
  address JSONB NOT NULL,
  subtotal INT NOT NULL,                      -- paise, worked out by the server
  shipping INT NOT NULL,
  amount INT NOT NULL,                        -- subtotal + shipping, the amount Razorpay charges
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'PENDING',     -- PENDING until the payment is proven, then PAID
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT,
  paid_via TEXT,                              -- signature (from the app) or webhook (from Razorpay)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ
);
-- every attempt: verified, failed, or rejected (a fake signature)
CREATE TABLE IF NOT EXISTS payments (
  id BIGSERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  razorpay_payment_id TEXT,
  result TEXT NOT NULL,
  via TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Razorpay can send the same webhook more than once
CREATE TABLE IF NOT EXISTS webhook_events (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
`;

/** Real PostgreSQL when DATABASE_URL is set, otherwise PGlite: PostgreSQL saved in a folder, nothing to install. */
export async function openDB(url?: string, dir: string | null = ".data"): Promise<DB> {
  if (url) {
    const pool = new pg.Pool({ connectionString: url });
    await pool.query(SCHEMA);
    return { q: async (s, p) => (await pool.query(s, p as any[])).rows, close: () => pool.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = dir ? new PGlite(`${dir}/pg`) : new PGlite();
  await lite.exec(SCHEMA);
  return { q: async (s, p) => (await lite.query(s, p as any[])).rows as Row[], close: () => lite.close() };
}
