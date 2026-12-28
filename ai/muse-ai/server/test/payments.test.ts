import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { openDB, type DB } from "../src/db.ts";
import { paymentSignature } from "../src/signature.ts";

const KEY_SECRET = "test_key_secret", HOOK_SECRET = "test_webhook_secret";
let db: DB, base = "", server: ReturnType<ReturnType<typeof createApp>["listen"]>, made = 0;
const sent: { amount: number }[] = [];

before(async () => {
  db = await openDB(undefined, null); // PostgreSQL in memory
  const app = createApp({
    db, keyId: "rzp_test_demo", keySecret: KEY_SECRET, webhookSecret: HOOK_SECRET,
    gateway: { createOrder: async (input) => { sent.push(input); return { id: `order_test${++made}` }; } },
  });
  server = app.listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
after(async () => { server.close(); await db.close(); });

const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const ADDRESS = { name: "Riya Sharma", phone: "9876543210", line: "12, MG Road, Near Metro Station", city: "Pune", pincode: "411001" };
const newOrder = (extra: object = {}) => post("/api/orders", { source: "app", items: [{ id: "tee-chai", qty: 1, size: "M" }], address: ADDRESS, ...extra });

test("the server sets the price and delivery: Rs 499 + Rs 49, whatever the app says", async () => {
  const { status, body } = await newOrder({ price: 1, amount: 100, shipping: 0 });
  assert.equal(status, 201);
  assert.equal(body.order.subtotal, 49900);
  assert.equal(body.order.shipping, 4900);
  assert.equal(body.order.amount, 54800);
  assert.equal(sent.at(-1)!.amount, 54800);
  assert.equal(body.order.status, "PENDING");
  assert.equal(body.keyId, "rzp_test_demo");
  assert.ok(!JSON.stringify(body).includes(KEY_SECRET), "the key secret never goes to the app");
});

test("delivery is free from Rs 999", async () => {
  const { body } = await newOrder({ items: [{ id: "hoodie-works", qty: 1, size: "L" }] });
  assert.equal(body.order.shipping, 0);
  assert.equal(body.order.amount, 129900);
});

test("an unknown product, a missing size or a bad pincode is refused", async () => {
  assert.equal((await newOrder({ items: [{ id: "free-laptop", qty: 1 }] })).status, 400);
  assert.equal((await newOrder({ items: [{ id: "tee-chai", qty: 1 }] })).status, 400);
  assert.equal((await newOrder({ address: { ...ADDRESS, pincode: "12" } })).status, 400);
});

test("a fake signature does not make the order PAID", async () => {
  const { body } = await newOrder();
  const res = await post("/api/payments/verify", { razorpay_order_id: body.razorpayOrderId, razorpay_payment_id: "pay_FAKE", razorpay_signature: "abc123" });
  assert.equal(res.status, 400);
  assert.equal(res.body.order.status, "PENDING");
  assert.equal(res.body.order.rejectedAttempts, 1);
});

test("a real signature makes the order PAID, and a second one changes nothing", async () => {
  const { body } = await newOrder();
  const proof = { razorpay_order_id: body.razorpayOrderId, razorpay_payment_id: "pay_1", razorpay_signature: paymentSignature(body.razorpayOrderId, "pay_1", KEY_SECRET) };
  const first = await post("/api/payments/verify", proof);
  assert.equal(first.status, 200);
  assert.equal(first.body.order.status, "PAID");
  assert.equal(first.body.order.paidVia, "signature");
  const again = await post("/api/payments/verify", proof);
  assert.equal(again.body.order.status, "PAID");
});

test("a failure report never makes an order PAID", async () => {
  const { body } = await newOrder();
  const res = await post(`/api/orders/${body.order.id}/payment-failed`, { code: "BAD_REQUEST_ERROR", description: "UPI failed" });
  assert.equal(res.body.order.status, "PENDING");
  assert.equal(res.body.order.failedAttempts, 1);
  assert.equal(res.body.order.lastProblem, "UPI failed");
});

const hook = (event: object, id: string, secret = HOOK_SECRET) => {
  const raw = JSON.stringify(event);
  return post("/api/webhooks/razorpay", raw, { "x-razorpay-signature": createHmac("sha256", secret).update(raw).digest("hex"), "x-razorpay-event-id": id });
};
const paidEvent = (orderId: string, amount = 54800) => ({ event: "order.paid", payload: { payment: { entity: { id: "pay_hook", order_id: orderId, amount } } } });

test("webhook order.paid makes the order PAID even if the app never came back", async () => {
  const { body } = await newOrder();
  assert.equal((await hook(paidEvent(body.razorpayOrderId), "evt_1")).status, 200);
  const res = await fetch(`${base}/api/orders/${body.order.id}`).then((r) => r.json());
  assert.equal(res.order.status, "PAID");
  assert.equal(res.order.paidVia, "webhook");
  const dup = await hook(paidEvent(body.razorpayOrderId), "evt_1");
  assert.equal(dup.body.duplicate, true);
});

test("a webhook with a wrong signature or a wrong amount is ignored", async () => {
  const { body } = await newOrder();
  assert.equal((await hook(paidEvent(body.razorpayOrderId), "evt_2", "guess")).status, 400);
  await hook(paidEvent(body.razorpayOrderId, 100), "evt_3");
  const res = await fetch(`${base}/api/orders/${body.order.id}`).then((r) => r.json());
  assert.equal(res.order.status, "PENDING");
});

test("the same failed payment reported twice counts as one failed attempt", async () => {
  const { body } = await newOrder();
  const report = { code: "BAD_REQUEST_ERROR", description: "Payment failed", payment_id: "pay_failed_once" };
  await post(`/api/orders/${body.order.id}/payment-failed`, report);
  const second = await post(`/api/orders/${body.order.id}/payment-failed`, report);
  assert.equal(second.body.order.failedAttempts, 1);
  assert.equal(second.body.order.status, "PENDING");
});
