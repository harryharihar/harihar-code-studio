import { z } from "zod";
import type { DB } from "./db.ts";
import { priceCart } from "./catalog.ts";
import { getOrder, newOrderId } from "./orders.ts";
import { SHOP } from "./config.ts";

/** The one call we need from Razorpay's SDK. Tests pass a fake one. */
export interface Gateway {
  createOrder(input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
}

export const ItemsSchema = z.array(z.object({ id: z.string(), qty: z.number().int().min(1).max(10), size: z.string().max(10).nullish() })).min(1).max(20);
export const AddressSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(60),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Please enter a valid 10-digit mobile number"),
  line: z.string().trim().min(5, "Please enter your full address").max(160),
  city: z.string().trim().min(2, "Please enter your city").max(60),
  pincode: z.string().trim().regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
});

type Input = {
  source: "app" | "web" | "muse";
  items: z.infer<typeof ItemsSchema>;
  address: z.infer<typeof AddressSchema>;
  coupon?: string;
  notes?: string[];
};

/**
 * Every order, from the app, the website or Muse, is made here.
 * The price comes from the catalogue. A discount comes only from a coupon the owner approved.
 */
export async function placeOrder({ db, gateway }: { db: DB; gateway: Gateway; keyId: string }, input: Input) {
  const { lines, subtotal, shipping } = priceCart(input.items);
  let discount = 0, coupon: string | null = null;
  if (input.coupon) {
    const code = input.coupon.trim().toUpperCase();
    const [c] = await db.q(`SELECT code, percent, status FROM coupons WHERE code = $1`, [code]);
    if (!c) return { ok: false as const, status: 422, error: `Coupon ${code} does not exist.` };
    if (c.status !== "ACTIVE") return { ok: false as const, status: 422, error: `Coupon ${code} is ${c.status === "DRAFT" ? "only a draft" : c.status.toLowerCase()} and cannot be used. The shop owner has to approve it first.` };
    discount = Math.floor((subtotal * c.percent) / 100);
    coupon = c.code;
  }
  const amount = subtotal - discount + shipping;
  const id = newOrderId();
  const razorpay = await gateway.createOrder({
    amount, // paise
    currency: SHOP.currency,
    receipt: id,
    notes: { shop: SHOP.name, source: input.source },
  });
  const notes = (input.notes ?? []).map((note) => ({ at: new Date().toISOString(), note }));
  await db.q(
    `INSERT INTO orders (id, customer, source, items, address, subtotal, shipping, amount, currency, razorpay_order_id, discount, coupon, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [id, input.address.name, input.source, JSON.stringify(lines), JSON.stringify(input.address), subtotal, shipping, amount, SHOP.currency, razorpay.id, discount, coupon, JSON.stringify(notes)],
  );
  return { ok: true as const, order: (await getOrder(db, id))!, razorpayOrderId: razorpay.id };
}
