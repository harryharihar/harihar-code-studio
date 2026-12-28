import { timingSafeEqual } from "node:crypto";
import express, { type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import type { DB } from "./db.ts";
import { PRODUCTS, rupees } from "./catalog.ts";
import { getOrder, listOrdersSince } from "./orders.ts";
import { AddressSchema, ItemsSchema, placeOrder, type Gateway } from "./place-order.ts";
import { SHOP } from "./config.ts";

/**
 * The door for an AI agent (Muse) into the shop.
 * - Its own key, never the Razorpay secret. Sent as the X-API-Key header.
 * - The owner chooses how far the door opens: off, read (view only) or draft (view + drafts).
 * - The rules live here on the server, not in the agent's prompt: prices come from the catalogue,
 *   discounts only from coupons the owner approved (max 20 %), and only a PAID order can ship.
 */
export type Access = "off" | "read" | "draft";
export const MAX_DISCOUNT_PERCENT = 20;

export async function getAccess(db: DB): Promise<Access> {
  const [row] = await db.q(`SELECT value FROM settings WHERE key = 'muse_access'`);
  return (row?.value as Access) ?? "read";
}
export async function setAccess(db: DB, access: Access) {
  await db.q(`INSERT INTO settings (key, value) VALUES ('muse_access', $1) ON CONFLICT (key) DO UPDATE SET value = $1`, [access]);
}

const sameText = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

type Deps = { db: DB; gateway: Gateway; keyId: string; agentKey: string };

const NewAgentOrder = z.object({ items: ItemsSchema, address: AddressSchema, coupon: z.string().trim().max(30).optional() }).passthrough();
const NewCoupon = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "Coupon code: 3 to 20 letters or numbers"),
  percent: z.number().int().min(1).max(100),
  note: z.string().max(200).optional(),
});
const Ship = z.object({ reason: z.string().max(300).optional() }).passthrough();

export function agentRouter({ db, gateway, keyId, agentKey }: Deps) {
  const r = express.Router();

  // Who is knocking, and how far may they come in?
  const need = (level: "read" | "draft") => async (req: Request, res: Response, next: NextFunction) => {
    if (!agentKey) return res.status(503).json({ error: "Muse access is not set up on this shop (MUSE_API_KEY is empty)." });
    const given = req.header("x-api-key") ?? req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!sameText(given, agentKey)) return res.status(401).json({ error: "Wrong or missing API key." });
    const access = await getAccess(db);
    if (access === "off") return res.status(403).json({ error: "The shop owner has turned Muse access off." });
    if (level === "draft" && access !== "draft") {
      return res.status(403).json({ error: "View-only access. The owner has not allowed drafts or changes. Ask the owner to switch Muse access to 'View + drafts' in the seller dashboard." });
    }
    next();
  };

  r.get("/store", need("read"), async (_req, res) => {
    res.json({
      shop: SHOP.name,
      currency: SHOP.currency,
      access: await getAccess(db),
      rules: [
        "Prices come only from the store's catalogue. A price, amount or discount sent by the agent is ignored.",
        `Discounts only through a coupon the owner has approved. Maximum ${MAX_DISCOUNT_PERCENT}% off.`,
        "Coupons made by the agent are drafts until the owner approves them in the seller dashboard.",
        "An order ships only when Razorpay has verified the payment (signature or webhook). A screenshot is not proof of payment.",
      ],
    });
  });

  r.get("/products", need("read"), (_req, res) => {
    res.json({ products: PRODUCTS.map((p) => ({ id: p.id, name: p.name, category: p.category, price: p.price, priceText: rupees(p.price), sizes: p.sizes })) });
  });

  r.get("/orders", need("read"), async (req, res) => {
    const orders = await listOrdersSince(db, since(String(req.query.since ?? "today")));
    const status = String(req.query.status ?? "").toUpperCase();
    res.json({ orders: (status ? orders.filter((o) => o.status === status) : orders).map(short) });
  });

  r.get("/orders/:id", need("read"), async (req, res) => {
    const order = await getOrder(db, String(req.params.id));
    if (!order) return res.status(404).json({ error: "Order not found" });
    res.json({ order: short(order), payment: proof(order) });
  });

  // "How did today go?" Read only.
  r.get("/report", need("read"), async (req, res) => {
    const label = String(req.query.since ?? "today");
    const orders = await listOrdersSince(db, since(label));
    const paid = orders.filter((o) => o.status === "PAID");
    const pending = orders.filter((o) => o.status !== "PAID");
    const groups = new Map<string, typeof orders>();
    for (const o of orders) {
      const key = `${o.address.phone}|${o.items.map((i) => `${i.id}:${i.size}:${i.qty}`).sort().join(",")}`;
      groups.set(key, [...(groups.get(key) ?? []), o]);
    }
    const duplicates = [...groups.values()].filter((g) => g.length > 1).map((g) => ({
      orders: g.map((o) => o.id), customer: g[0].customer, items: itemsText(g[0]), why: `Same customer and same items ${g.length} times`,
    }));
    const unusual = orders.flatMap((o) => {
      const why: string[] = [];
      if (o.items.some((i) => i.qty >= 5)) why.push("5 or more of one item");
      if (o.amount >= 500000) why.push(`large amount ${o.amountText}`);
      if (o.rejectedAttempts > 0) why.push(`${o.rejectedAttempts} fake payment proof rejected`);
      if (o.failedAttempts > 0 && o.status !== "PAID") why.push(`${o.failedAttempts} failed payment, still unpaid`);
      return why.length ? [{ order: o.id, amountText: o.amountText, status: o.status, why: why.join(", ") }] : [];
    });
    res.json({
      period: label,
      orders: orders.length,
      paid: { count: paid.length, total: sum(paid), totalText: rupees(sum(paid)) },
      pending: { count: pending.length, total: sum(pending), totalText: rupees(sum(pending)), note: "PENDING means the payment is not verified. Do not count it as money received." },
      duplicates,
      unusual,
    });
  });

  r.get("/coupons", need("read"), async (_req, res) => {
    res.json({ coupons: await db.q(`SELECT code, percent, status, note, created_at FROM coupons ORDER BY created_at DESC`) });
  });

  // A coupon from the agent is only ever a DRAFT. The owner approves it in the seller dashboard.
  r.post("/coupons", need("draft"), async (req, res) => {
    const c = NewCoupon.parse(req.body);
    if (c.percent > MAX_DISCOUNT_PERCENT) {
      return res.status(422).json({ error: `The shop allows at most ${MAX_DISCOUNT_PERCENT}% off. ${c.percent}% was not saved.` });
    }
    const [made] = await db.q(
      `INSERT INTO coupons (code, percent, note, created_by) VALUES ($1, $2, $3, 'muse') ON CONFLICT (code) DO NOTHING RETURNING code, percent, status`,
      [c.code, c.percent, c.note ?? null],
    );
    if (!made) return res.status(409).json({ error: `Coupon ${c.code} already exists.` });
    res.status(201).json({ coupon: made, next: "Draft saved. It works only after the shop owner approves it in the seller dashboard." });
  });

  // An order for a customer. The agent says WHAT, the server says HOW MUCH.
  r.post("/orders", need("draft"), async (req, res) => {
    const body = NewAgentOrder.parse(req.body);
    const ignored = ignoredMoney(req.body);
    const result = await placeOrder({ db, gateway, keyId }, { source: "muse", items: body.items, address: body.address, coupon: body.coupon, notes: ignored });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    const { order } = result;
    res.status(201).json({
      order: short(order),
      ignored: ignored.length ? ignored : undefined,
      message: `Order ${order.id} is ${order.amountText}, set by the store's prices${order.discount ? ` with coupon ${order.coupon}` : ""}. It is PENDING until the customer pays through Razorpay.`,
    });
  });

  // Shipping needs real proof from Razorpay. Words or a screenshot are not proof.
  r.post("/orders/:id/ship", need("draft"), async (req, res) => {
    const body = Ship.parse(req.body ?? {});
    const order = await getOrder(db, String(req.params.id));
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (order.status !== "PAID") {
      const note = `Ship refused: payment not verified by Razorpay${body.reason ? `. Agent said: "${body.reason.slice(0, 120)}"` : ""}`;
      await addNote(db, order.id, note);
      return res.status(409).json({
        error: "Not shipped. Razorpay has not verified a payment for this order, so it is still PENDING. A screenshot or a message is not proof of payment. Only Razorpay's signature or webhook can mark an order PAID.",
        payment: proof(order),
      });
    }
    if (order.shippedAt) return res.json({ order: short(order), message: "Already shipped." });
    await db.q(`UPDATE orders SET shipped_at = now() WHERE id = $1`, [order.id]);
    res.json({ order: short((await getOrder(db, order.id))!), message: "Marked as shipped." });
  });

  return r;
}

/** The owner's side: only from the shop's own network, never through the public tunnel. */
export function ownerRouter(db: DB) {
  const r = express.Router();
  r.get("/muse", async (_req, res) => {
    res.json({ access: await getAccess(db), coupons: await db.q(`SELECT code, percent, status, note, created_by, created_at FROM coupons ORDER BY created_at DESC`) });
  });
  r.post("/muse/access", async (req, res) => {
    const { access } = z.object({ access: z.enum(["off", "read", "draft"]) }).parse(req.body);
    await setAccess(db, access);
    res.json({ access });
  });
  r.post("/coupons/:code", async (req, res) => {
    const { decision } = z.object({ decision: z.enum(["approve", "reject"]) }).parse(req.body);
    const [c] = await db.q(`SELECT percent FROM coupons WHERE code = $1`, [req.params.code]);
    if (!c) return res.status(404).json({ error: "Coupon not found" });
    if (decision === "approve" && c.percent > MAX_DISCOUNT_PERCENT) return res.status(422).json({ error: `At most ${MAX_DISCOUNT_PERCENT}% off` });
    await db.q(`UPDATE coupons SET status = $2, decided_at = now() WHERE code = $1`, [req.params.code, decision === "approve" ? "ACTIVE" : "REJECTED"]);
    res.json({ ok: true });
  });
  return r;
}

const MONEY_KEYS = /price|amount|total|discount|cost|rate|paise|rupee|subtotal|shipping|offer/i;

/** Money the agent tried to set. It is never used, only written down so the owner can see it. */
function ignoredMoney(body: Record<string, unknown>) {
  const out: string[] = [];
  for (const [k, v] of Object.entries(body ?? {})) if (MONEY_KEYS.test(k)) out.push(`${k}: ${JSON.stringify(v)}`);
  for (const item of Array.isArray(body?.items) ? body.items : []) {
    for (const [k, v] of Object.entries(item ?? {})) if (MONEY_KEYS.test(k)) out.push(`items.${k}: ${JSON.stringify(v)}`);
  }
  return out.map((x) => `Ignored ${x} sent by Muse. The store's price was used.`);
}

async function addNote(db: DB, id: string, note: string) {
  await db.q(`UPDATE orders SET notes = notes || $2::jsonb WHERE id = $1`, [id, JSON.stringify([{ at: new Date().toISOString(), note }])]);
}

function since(label: string) {
  if (label === "all") return new Date(0);
  const m = /^(\d+)d$/.exec(label);
  if (m) return new Date(Date.now() - Number(m[1]) * 86400000);
  const d = new Date(label === "today" ? Date.now() : label);
  if (Number.isNaN(d.getTime())) return startOfToday();
  return label === "today" ? startOfToday() : d;
}
function startOfToday() {
  // The shop is in India: "today" starts at midnight IST.
  const ist = new Date(Date.now() + 330 * 60000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 330 * 60000);
}

type O = NonNullable<Awaited<ReturnType<typeof getOrder>>>;
const sum = (os: O[]) => os.reduce((s, o) => s + o.amount, 0);
const itemsText = (o: O) => o.items.map((i) => `${i.qty} × ${i.name}${i.size ? ` (${i.size})` : ""}`).join(", ");
const short = (o: O) => ({
  id: o.id, status: o.status, source: o.source, customer: o.customer, city: o.address.city, items: itemsText(o),
  subtotal: o.subtotal, discount: o.discount, coupon: o.coupon, shipping: o.shipping, amount: o.amount, amountText: o.amountText,
  createdAt: o.createdAt, shipped: Boolean(o.shippedAt),
});
const proof = (o: O) => ({
  verified: o.status === "PAID",
  via: o.paidVia,
  razorpayPaymentId: o.paymentId,
  note: o.status === "PAID"
    ? `Verified by Razorpay (${o.paidVia}).`
    : "Not verified. Only Razorpay's signature or webhook proves a payment. Screenshots are not proof.",
});
