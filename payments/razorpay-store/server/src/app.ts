import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { DB } from "./db.ts";
import { CartError, DELIVERY_FEE, FREE_DELIVERY_FROM, PRODUCTS, priceCart } from "./catalog.ts";
import { getOrder, listOrders, logAttempt, markPaid, newOrderId } from "./orders.ts";
import { isRealPayment, isRealWebhook } from "./signature.ts";
import { SHOP } from "./config.ts";

/** The one call we need from Razorpay's SDK. Tests pass a fake one. */
export interface Gateway {
  createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
}

type Deps = { db: DB; gateway: Gateway; keyId: string; keySecret: string; webhookSecret: string };

// Only what the customer picked and where to deliver. Anything else, like a "price", is dropped.
const NewOrder = z.object({
  source: z.enum(["app", "web"]),
  items: z.array(z.object({ id: z.string(), qty: z.number().int().min(1).max(10), size: z.string().max(10).nullish() })).min(1).max(20),
  address: z.object({
    name: z.string().trim().min(2, "Please enter your name").max(60),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Please enter a valid 10-digit mobile number"),
    line: z.string().trim().min(5, "Please enter your full address").max(160),
    city: z.string().trim().min(2, "Please enter your city").max(60),
    pincode: z.string().trim().regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
  }),
});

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

export function createApp({ db, gateway, keyId, keySecret, webhookSecret }: Deps) {
  const app = express();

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
    const { lines, subtotal, shipping, amount } = priceCart(input.items);
    const id = newOrderId();
    const razorpay = await gateway.createOrder({
      amount, // paise
      currency: SHOP.currency,
      receipt: id,
      notes: { shop: SHOP.name, source: input.source },
    });
    await db.q(
      `INSERT INTO orders (id, customer, source, items, address, subtotal, shipping, amount, currency, razorpay_order_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [id, input.address.name, input.source, JSON.stringify(lines), JSON.stringify(input.address), subtotal, shipping, amount, SHOP.currency, razorpay.id],
    );
    // The key id is public. The key secret never leaves this server.
    res.status(201).json({ order: await getOrder(db, id), razorpayOrderId: razorpay.id, keyId, shop: SHOP.name });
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
    const order = await getOrder(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (order.status !== "PAID") await logAttempt(db, order.id, "failed", "app", body.payment_id, body.description ?? body.code);
    res.json({ order: await getOrder(db, order.id) });
  });

  app.get("/api/orders/:id", async (req, res) => {
    const order = await getOrder(db, req.params.id);
    if (!order) return res.status(404).json({ error: "Order not found" });
    res.json({ order });
  });

  // The seller dashboard. No login in this demo: add one before going live.
  app.get("/api/orders", async (_req, res) => {
    res.json({ orders: await listOrders(db) });
  });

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
