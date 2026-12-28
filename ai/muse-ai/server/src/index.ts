import Razorpay from "razorpay";
import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { openDB } from "./db.ts";

const db = await openDB(config.databaseUrl);
const razorpay = new Razorpay({ key_id: config.keyId || "missing", key_secret: config.keySecret || "missing" });

const app = createApp({
  db,
  keyId: config.keyId,
  keySecret: config.keySecret,
  webhookSecret: config.webhookSecret,
  agentKey: config.agentKey,
  gateway: { createOrder: (input) => razorpay.orders.create(input) },
});

app.listen(config.port, "0.0.0.0", () => {
  console.log(`Harihar Store server on http://localhost:${config.port}`);
  if (!config.keyId || !config.keySecret) console.warn("Razorpay keys missing: put them in server/.env, then restart.");
  else if (!config.keyId.startsWith("rzp_test_")) console.warn("These are LIVE keys. Use test keys while learning.");
  if (!config.webhookSecret) console.warn("RAZORPAY_WEBHOOK_SECRET is empty, so webhooks will be refused.");
});
