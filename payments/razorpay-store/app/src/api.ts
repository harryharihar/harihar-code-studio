import { NativeModules } from "react-native";

const PORT = 3020;

/** In development the app's code is loaded from the laptop, so the server is at the same address. */
export function serverUrl() {
  if (process.env.EXPO_PUBLIC_SERVER_URL) return process.env.EXPO_PUBLIC_SERVER_URL;
  const loadedFrom: string | undefined = NativeModules.SourceCode?.getConstants?.().scriptURL;
  const laptop = loadedFrom?.match(/^https?:\/\/([^:/]+)/)?.[1] ?? "localhost";
  return `http://${laptop}:${PORT}`;
}

export type Product = { id: string; name: string; category: string; price: number; mrp: number; badge: string | null; sizes: string[]; detail: string };
export type Catalog = { shop: string; keyId: string; products: Product[]; freeDeliveryFrom: number; deliveryFee: number };
export type Address = { name: string; phone: string; line: string; city: string; pincode: string };
export type CartLine = { id: string; size: string | null; qty: number };
export type Order = {
  id: string; customer: string; source: "app" | "web";
  items: { id: string; name: string; size: string | null; qty: number; price: number }[];
  address: Address; subtotal: number; shipping: number;
  amount: number; amountText: string; status: "PENDING" | "PAID"; razorpayOrderId: string;
  paidVia: "signature" | "webhook" | null; paymentId: string | null;
  failedAttempts: number; rejectedAttempts: number; lastProblem: string | null;
};
export type NewOrder = { order: Order; razorpayOrderId: string; keyId: string; shop: string };
export type Proof = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const url = serverUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(json.error ?? `Server error ${res.status}`, json.fields);
    return json as T;
  } catch (e) {
    if (e instanceof ApiError || (e instanceof Error && !/abort|network/i.test(e.message))) throw e;
    throw new Error(`Cannot reach the server (${url}). Is it running on your laptop, and are both on the same Wi-Fi?`);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  catalog: () => call<Catalog>("/api/products"),
  // Only what was picked and where to deliver. No price: the server decides.
  createOrder: (items: CartLine[], address: Address) => call<NewOrder>("/api/orders", { source: "app", items, address }),
  verify: (proof: Proof) => call<{ order: Order }>("/api/payments/verify", proof),
  failed: (id: string, info: { code?: string; description?: string; payment_id?: string }) =>
    call<{ order: Order }>(`/api/orders/${id}/payment-failed`, info),
  order: (id: string) => call<{ order: Order }>(`/api/orders/${id}`),
};

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export type FieldErrors = Partial<Record<keyof Address, string>>;

/** Checks the address before calling the server, so each mistake shows on its own field. The server checks again. */
export function validateAddress(a: Address): FieldErrors {
  const e: FieldErrors = {};
  if (a.name.trim().length < 2) e.name = "Please enter your name";
  if (!/^[6-9]\d{9}$/.test(a.phone.trim())) e.phone = "Please enter a valid 10-digit mobile number";
  if (a.line.trim().length < 5) e.line = "Please enter your full address";
  if (a.city.trim().length < 2) e.city = "Please enter your city";
  if (!/^\d{6}$/.test(a.pincode.trim())) e.pincode = "Please enter a valid 6-digit pincode";
  return e;
}

/** An error from the server that may say which fields are wrong. */
export class ApiError extends Error {
  constructor(message: string, public fields?: FieldErrors) { super(message); }
}

/** Pre-filled so a demo or a video recording does not need typing. */
export const DEMO_ADDRESS: Address = { name: "Riya Sharma", phone: "9000090000", line: "12, MG Road, Near Metro Station", city: "Pune", pincode: "411001" };
export const EMPTY_ADDRESS: Address = { name: "", phone: "", line: "", city: "", pincode: "" };
