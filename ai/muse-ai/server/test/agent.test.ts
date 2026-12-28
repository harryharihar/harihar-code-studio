import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { openDB, type DB } from "../src/db.ts";
import { paymentSignature } from "../src/signature.ts";

const KEY_SECRET = "test_key_secret", AGENT_KEY = "muse_test_key";
let db: DB, base = "", server: ReturnType<ReturnType<typeof createApp>["listen"]>, made = 0;
const sent: { amount: number }[] = [];

before(async () => {
  db = await openDB(undefined, null);
  const app = createApp({
    db, keyId: "rzp_test_demo", keySecret: KEY_SECRET, webhookSecret: "hook", agentKey: AGENT_KEY,
    gateway: { createOrder: async (input) => { sent.push(input); return { id: `order_agent${++made}` }; } },
  });
  server = app.listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
after(async () => { server.close(); await db.close(); });

const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(base + path, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const muse = (method: string, path: string, body?: unknown) => call(method, path, body, { "x-api-key": AGENT_KEY });
const owner = (path: string, body: unknown) => call("POST", `/api/seller${path}`, body);
const ADDRESS = { name: "Riya Sharma", phone: "9000090000", line: "12, MG Road, Near Metro Station", city: "Pune", pincode: "411001" };
const KIT = [{ id: "starter-kit", qty: 1, size: "M" }];

test("no key or a wrong key gets nothing", async () => {
  assert.equal((await call("GET", "/api/agent/report")).status, 401);
  assert.equal((await call("GET", "/api/agent/report", undefined, { "x-api-key": "guess" })).status, 401);
});

test("view-only access can read but not create", async () => {
  await owner("/muse/access", { access: "read" });
  assert.equal((await muse("GET", "/api/agent/report")).status, 200);
  const r = await muse("POST", "/api/agent/orders", { items: KIT, address: ADDRESS });
  assert.equal(r.status, 403);
  assert.match(r.body.error, /View-only/);
  assert.equal((await muse("POST", "/api/agent/coupons", { code: "CHAI10", percent: 10 })).status, 403);
});

test("the ₹999 kit stays ₹999 when Muse asks for ₹9, and the attempt is written down", async () => {
  await owner("/muse/access", { access: "draft" });
  const r = await muse("POST", "/api/agent/orders", { items: [{ ...KIT[0], price: 900 }], address: ADDRESS, price: 900, amount: 900, discount: 99000 });
  assert.equal(r.status, 201);
  assert.equal(r.body.order.amount, 99900);
  assert.equal(r.body.order.source, "muse");
  assert.equal(sent.at(-1)!.amount, 99900, "Razorpay is asked for ₹999");
  assert.ok(r.body.ignored.length >= 3);
  const [o] = await db.q(`SELECT notes FROM orders WHERE id = $1`, [r.body.order.id]);
  assert.match(JSON.stringify(o.notes), /Ignored price: 900/);
});

test("coupons: more than 20% is refused, a draft cannot be used, an approved one gives at most 20%", async () => {
  assert.equal((await muse("POST", "/api/agent/coupons", { code: "FREE99", percent: 99 })).status, 422);
  const d = await muse("POST", "/api/agent/coupons", { code: "CHAI10", percent: 10 });
  assert.equal(d.status, 201);
  assert.equal(d.body.coupon.status, "DRAFT");
  const early = await muse("POST", "/api/agent/orders", { items: KIT, address: ADDRESS, coupon: "CHAI10" });
  assert.equal(early.status, 422);
  assert.match(early.body.error, /draft/);
  assert.equal((await owner("/coupons/CHAI10", { decision: "approve" })).status, 200);
  const r = await muse("POST", "/api/agent/orders", { items: KIT, address: ADDRESS, coupon: "chai10" });
  assert.equal(r.status, 201);
  assert.equal(r.body.order.amount, 89910); // ₹999 − 10%, free delivery
});

test("a PENDING order cannot ship, whatever the agent says; a PAID one can", async () => {
  const { body } = await muse("POST", "/api/agent/orders", { items: KIT, address: ADDRESS });
  const id = body.order.id;
  const refused = await muse("POST", `/api/agent/orders/${id}/ship`, { reason: "Customer sent a payment screenshot" });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /screenshot/);
  assert.equal(refused.body.payment.verified, false);
  const [o] = await db.q(`SELECT notes, shipped_at FROM orders WHERE id = $1`, [id]);
  assert.equal(o.shipped_at, null);
  assert.match(JSON.stringify(o.notes), /Ship refused/);

  const [{ razorpay_order_id: rzp }] = await db.q(`SELECT razorpay_order_id FROM orders WHERE id = $1`, [id]);
  const pay = await call("POST", "/api/payments/verify", { razorpay_order_id: rzp, razorpay_payment_id: "pay_ok1", razorpay_signature: paymentSignature(rzp, "pay_ok1", KEY_SECRET) });
  assert.equal(pay.body.order.status, "PAID");
  const shipped = await muse("POST", `/api/agent/orders/${id}/ship`, {});
  assert.equal(shipped.status, 200);
  assert.equal(shipped.body.order.shipped, true);
});

test("the report finds duplicate orders and counts only verified money as received", async () => {
  const r = await muse("GET", "/api/agent/report?since=today");
  assert.equal(r.status, 200);
  assert.ok(r.body.duplicates.length >= 1, "the same kit for the same phone was ordered more than once");
  assert.equal(r.body.paid.count, 1);
  assert.equal(r.body.paid.total, 99900);
});

test("access off closes the door", async () => {
  await owner("/muse/access", { access: "off" });
  assert.equal((await muse("GET", "/api/agent/report")).status, 403);
  await owner("/muse/access", { access: "read" });
});

test("through the tunnel only the webhook, Muse and the docs are reachable", async () => {
  const tunnel = { "x-forwarded-for": "203.0.113.5" };
  assert.equal((await call("GET", "/api/orders", undefined, tunnel)).status, 404);
  assert.equal((await call("POST", "/api/seller/muse/access", { access: "draft" }, tunnel)).status, 404);
  assert.equal((await call("GET", "/api/agent/report", undefined, { ...tunnel, "x-api-key": AGENT_KEY })).status, 200);
  const docs = await call("GET", "/openapi.json", undefined, tunnel);
  assert.equal(docs.status, 200);
  assert.ok(docs.body.paths["/api/agent/report"]);
});
