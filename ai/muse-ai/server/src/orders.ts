import { randomBytes } from "node:crypto";
import type { DB, Row } from "./db.ts";
import { rupees, type Line } from "./catalog.ts";

export const newOrderId = () => `HS-${randomBytes(3).toString("hex").toUpperCase()}`;

export type Address = { name: string; phone: string; line: string; city: string; pincode: string };

/** Marks an order PAID once. If the app and the webhook both arrive, the second one changes nothing. */
export async function markPaid(db: DB, razorpayOrderId: string, paymentId: string, via: "signature" | "webhook") {
  const [paid] = await db.q(
    `UPDATE orders SET status = 'PAID', razorpay_payment_id = $2, paid_via = $3, paid_at = now()
     WHERE razorpay_order_id = $1 AND status <> 'PAID' RETURNING id`,
    [razorpayOrderId, paymentId, via],
  );
  const [order] = await db.q(`SELECT id FROM orders WHERE razorpay_order_id = $1`, [razorpayOrderId]);
  if (order) {
    await db.q(`INSERT INTO payments (order_id, razorpay_payment_id, result, via) VALUES ($1, $2, 'verified', $3)`, [
      order.id, paymentId, via,
    ]);
  }
  return { changed: Boolean(paid), orderId: order?.id as string | undefined };
}

export async function logAttempt(db: DB, orderId: string, result: "failed" | "rejected", via: string, paymentId?: string, detail?: string) {
  await db.q(`INSERT INTO payments (order_id, razorpay_payment_id, result, via, detail) VALUES ($1, $2, $3, $4, $5)`, [
    orderId, paymentId ?? null, result, via, detail ?? null,
  ]);
}

const LIST = `
  SELECT o.*,
    -- one failed payment can be reported more than once (checkout events, the app, a webhook): count each payment once
    (SELECT count(DISTINCT coalesce(p.razorpay_payment_id, p.id::text))::int FROM payments p WHERE p.order_id = o.id AND p.result = 'failed') AS failed,
    (SELECT count(*)::int FROM payments p WHERE p.order_id = o.id AND p.result = 'rejected') AS rejected,
    (SELECT p.detail FROM payments p WHERE p.order_id = o.id AND p.result <> 'verified' ORDER BY p.id DESC LIMIT 1) AS last_problem
  FROM orders o`;

export const view = (o: Row) => ({
  id: o.id as string,
  customer: o.customer as string,
  source: o.source as "app" | "web" | "muse",
  items: o.items as Line[],
  address: o.address as Address,
  subtotal: o.subtotal as number,
  shipping: o.shipping as number,
  discount: (o.discount ?? 0) as number,
  coupon: (o.coupon ?? null) as string | null,
  amount: o.amount as number,
  amountText: rupees(o.amount),
  status: o.status as "PENDING" | "PAID",
  paidVia: (o.paid_via ?? null) as "signature" | "webhook" | null,
  paymentId: (o.razorpay_payment_id ?? null) as string | null,
  razorpayOrderId: o.razorpay_order_id as string, // safe to share: it is not a secret
  failedAttempts: o.failed ?? 0,
  rejectedAttempts: o.rejected ?? 0,
  lastProblem: (o.last_problem ?? null) as string | null,
  createdAt: o.created_at,
  paidAt: o.paid_at ?? null,
  shippedAt: o.shipped_at ?? null,
  notes: (o.notes ?? []) as { at: string; note: string }[],
});

export async function getOrder(db: DB, id: string) {
  const [o] = await db.q(`${LIST} WHERE o.id = $1`, [id]);
  return o ? view(o) : null;
}

export async function listOrders(db: DB) {
  return (await db.q(`${LIST} ORDER BY o.created_at DESC LIMIT 50`)).map(view);
}

export async function listOrdersSince(db: DB, since: Date) {
  return (await db.q(`${LIST} WHERE o.created_at >= $1 ORDER BY o.created_at DESC LIMIT 200`, [since.toISOString()])).map(view);
}
