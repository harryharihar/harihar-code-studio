import { createHmac, timingSafeEqual } from "node:crypto";

const hmac = (secret: string, data: string | Buffer) => createHmac("sha256", secret).update(data).digest("hex");

/** Compares without leaking how many characters matched. */
function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Checkout gives the app a signature. Only someone with the key secret can make it,
 * so a match proves Razorpay really took this payment for this order.
 * Use the order id saved on the server, not one the app sends.
 */
export const paymentSignature = (orderId: string, paymentId: string, keySecret: string) =>
  hmac(keySecret, `${orderId}|${paymentId}`);

export const isRealPayment = (orderId: string, paymentId: string, signature: string, keySecret: string) =>
  same(paymentSignature(orderId, paymentId, keySecret), signature);

/** Webhooks are signed over the exact bytes Razorpay sent, with the webhook secret (not the key secret). */
export const isRealWebhook = (rawBody: Buffer, signature: string, webhookSecret: string) =>
  same(hmac(webhookSecret, rawBody), signature);
