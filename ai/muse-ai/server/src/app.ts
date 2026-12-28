import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { DB } from "./db.ts";
import { CartError, DELIVERY_FEE, FREE_DELIVERY_FROM, PRODUCTS } from "./catalog.ts";
import { getOrder, listOrders, logAttempt, markPaid } from "./orders.ts";
import { AddressSchema, ItemsSchema, placeOrder, type Gateway } from "./place-order.ts";
import { agentRouter, ownerRouter } from "./agent.ts";
import { openApi } from "./openapi.ts";
import { isRealPayment, isRealWebhook } from "./signature.ts";
import { SHOP } from "./config.ts";

export type { Gateway };

type Deps = { db: DB; gateway: Gateway; keyId: string; keySecret: string; webhookSecret: string; agentKey?: string };

// Only what the customer picked and where to deliver. Anything else, like a "price", is dropped.
const NewOrder = z.object({ source: z.enum(["app", "web"]), items: ItemsSchema, address: AddressSchema });

const Verify = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

const Failed = z.object({
  code: z.string().optional(),
  description: z.string().max(300).optional(),
  payment_id: z.string().optional(),
});

export function createApp({ db, gateway, keyId, keySecret, webhookSecret, agentKey = "" }: Deps) {
  const app = express();
  app.set("trust proxy", "loopback");

  // The public tunnel (ngrok) is only for Razorpay's webhook and for Muse.
  // The shop's own pages and the seller dashboard stay on this computer and its Wi-Fi.
  const PUBLIC = ["/api/webhooks/", "/api/agent/", "/openapi.json", "/health", "/static/"];
  app.use((req, res, next) => {
    const viaTunnel = Boolean(req.header("x-forwarded-for")) || /ngrok/i.test(req.hostname);
    if (viaTunnel && !PUBLIC.some((p) => req.path.startsWith(p))) return res.status(404).json({ error: "Not found" });
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ ok: true, keys: Boolean(keyId && keySecret), webhook: Boolean(webhookSecret) });
  });

  // Webhook first: the signature is over the raw bytes, so this route must not parse JSON.
  app.post("/api/webhooks/razorpay", express.raw({ type: "*/*", limit: "1mb" }), async (req, res) => {
    const signature = req.header("x-razorpay-signature") ?? "";
    if (!webhookSecret || !Buffer.isBuffer(req.body) || !isRealWebhook(req.body, signature, webhookSecret)) {
      console.warn("Webhook rejected: wrong signature");
      return res.status(400).json({ error: "bad signature" });
    }
    const eventId = req.header("x-razorpay-event-id");
    if (eventId) {
      const fresh = await db.q(`INSERT INTO webhook_events (id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id`, [eventId]);
      if (!fresh.length) return res.json({ ok: true, duplicate: true });
    }
    const event = JSON.parse(req.body.toString("utf8"));
    const payment = event.payload?.payment?.entity;
    if (event.event === "order.paid" && payment?.order_id) {
      const [order] = await db.q(`SELECT amount FROM orders WHERE razorpay_order_id = $1`, [payment.order_id]);
      if (order && Number(payment.amount) === order.amount) {
        const { changed, orderId } = await markPaid(db, payment.order_id, payment.id, "webhook");
        console.log(`Webhook order.paid: ${orderId} ${changed ? "is now PAID" : "was already PAID"}`);
      }
    } else if (event.event === "payment.failed" && payment?.order_id) {
      const [order] = await db.q(`SELECT id FROM orders WHERE razorpay_order_id = $1`, [payment.order_id]);
      if (order) await logAttempt(db, order.id, "failed", "webhook", payment.id, payment.error_description);
    }
    res.json({ ok: true }); // a quick 200, or Razorpay sends it again
  });

  app.use(express.json({ limit: "20kb" }));

  // The logo, so Razorpay's checkout on the phone can show it.
  app.use("/static", express.static(fileURLToPath(new URL("../static", import.meta.url)), { maxAge: "1h" }));

  app.get("/api/products", (_req, res) => {
    // The key id is public: checkout needs it. The key secret is never sent.
    res.json({ shop: SHOP.name, keyId, products: PRODUCTS, freeDeliveryFrom: FREE_DELIVERY_FROM, deliveryFee: DELIVERY_FEE });
  });

  // Step 1 and 2: the server works out the price and creates the Razorpay order.
  app.post("/api/orders", async (req, res) => {
    if (!keyId || !keySecret) return res.status(503).json({ error: "Razorpay keys are missing on the server. Check server/.env." });
    const input = NewOrder.parse(req.body);
    const result = await placeOrder({ db, gateway, keyId }, input);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    // The key id is public. The key secret never leaves this server.
    res.status(201).json({ order: result.order, razorpayOrderId: result.razorpayOrderId, keyId, shop: SHOP.name });
  });

  // Step 6: the app says "paid". We believe it only if the signature matches.
  app.post("/api/payments/verify", async (req, res) => {
    const body = Verify.parse(req.body);
    const [order] = await db.q(`SELECT id, razorpay_order_id FROM orders WHERE razorpay_order_id = $1`, [body.razorpay_order_id]);
    if (!order) return res.status(404).json({ error: "We could not find this order" });
    if (!isRealPayment(order.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature, keySecret)) {
      await logAttempt(db, order.id, "rejected", "signature", body.razorpay_payment_id, "Invalid signature: not a real payment proof");
      return res.status(400).json({ error: "Invalid signature. The order was not marked PAID.", order: await getOrder(db, order.id) });
    }
    await markPaid(db, order.razorpay_order_id, body.razorpay_payment_id, "signature");
    res.json({ order: await getOrder(db, order.id) });
  });

  // Checkout closed with an error. Only for the screen: a failure report can never make an order PAID.
  app.post("/api/orders/:id/payment-failed", async (req, res) => {
    const body = Failed.parse(req.body ?? {});
    const order = await getOrder(db, String(req.params.id));
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (order.status !== "PAID") await logAttempt(db, order.id, "failed", "app", body.payment_id, body.description ?? body.code);
    res.json({ order: await getOrder(db, order.id) });
  });

  app.get("/api/orders/:id", async (req, res) => {
    const order = await getOrder(db, String(req.params.id));
    if (!order) return res.status(404).json({ error: "Order not found" });
    res.json({ order });
  });

  // The seller dashboard. No login in this demo: add one before going live.
  app.get("/api/orders", async (_req, res) => {
    res.json({ orders: await listOrders(db) });
  });

  // Muse: its own key, its own rules. The owner's switch and coupon approvals: local only.
  app.get("/openapi.json", (req, res) => res.json(openApi(`${req.protocol}://${req.get("host")}`)));
  app.use("/api/agent", (req, res, next) => (keyId && keySecret) || req.method === "GET" ? next() : res.status(503).json({ error: "Razorpay keys are missing on the server." }));
  app.use("/api/agent", agentRouter({ db, gateway, keyId, agentKey }));
  app.use("/api/seller", ownerRouter(db));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      // Tell the app which field is wrong, so it can show the error on that input.
      const fields: Record<string, string> = {};
      for (const i of err.issues) { const key = String(i.path.at(-1) ?? ""); if (key && !fields[key]) fields[key] = i.message; }
      return res.status(400).json({ error: err.issues[0]?.message ?? "Invalid request", fields });
    }
    if (err instanceof CartError) return res.status(400).json({ error: err.message });
    const detail = (err as any)?.error?.description ?? (err as Error)?.message ?? String(err);
    console.error("Request failed:", detail);
    res.status(502).json({ error: `Something went wrong: ${detail}` });
  });

  return app;
}
