import "dotenv/config";

export const config = {
  port: Number(process.env.PORT || 3020),
  keyId: process.env.RAZORPAY_KEY_ID ?? "",
  keySecret: process.env.RAZORPAY_KEY_SECRET ?? "", // stays on this server, always
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? "",
  agentKey: process.env.MUSE_API_KEY ?? "", // for Muse only: never the Razorpay secret
  databaseUrl: process.env.DATABASE_URL || undefined,
};

export const SHOP = { name: "Harihar Store", currency: "INR" } as const;
