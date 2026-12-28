import { LOGO_DATA_URL } from "./logo-data";
export type Product = { id: string; name: string; category: string; price: number; mrp: number; badge: string | null; sizes: string[]; detail: string };
export type Catalog = { shop: string; keyId: string; products: Product[]; freeDeliveryFrom: number; deliveryFee: number };
export type Address = { name: string; phone: string; line: string; city: string; pincode: string };
export type Order = {
  id: string; customer: string; source: "app" | "web" | "muse";
  items: { id: string; name: string; size: string | null; qty: number; price: number }[];
  address: Address; subtotal: number; shipping: number; discount: number; coupon: string | null; amount: number; amountText: string;
  status: "PENDING" | "PAID"; paidVia: "signature" | "webhook" | null; paymentId: string | null; razorpayOrderId: string;
  failedAttempts: number; rejectedAttempts: number; lastProblem: string | null; createdAt: string; paidAt: string | null;
  shippedAt: string | null; notes: { at: string; note: string }[];
};
export type Access = "off" | "read" | "draft";
export type Coupon = { code: string; percent: number; status: "DRAFT" | "ACTIVE" | "REJECTED"; note: string | null; created_by: string };
export type CartLine = { id: string; size: string | null; qty: number };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? `Server error ${res.status}`, json.fields);
  return json as T;
}

export const api = {
  catalog: () => call<Catalog>("/api/products"),
  // Only what was picked and where to deliver. The server works out every rupee.
  createOrder: (items: CartLine[], address: Address) =>
    call<{ order: Order; razorpayOrderId: string; keyId: string; shop: string }>("/api/orders", { source: "web", items, address }),
  verify: (proof: RazorpaySuccess) => call<{ order: Order }>("/api/payments/verify", proof),
  failed: (id: string, info: { code?: string; description?: string; payment_id?: string }) =>
    call<{ order: Order }>(`/api/orders/${id}/payment-failed`, info),
  order: (id: string) => call<{ order: Order }>(`/api/orders/${id}`),
  orders: () => call<{ orders: Order[] }>("/api/orders"),
  // The owner's side of Muse: works only on this computer, never through the tunnel.
  muse: () => call<{ access: Access; coupons: Coupon[] }>("/api/seller/muse"),
  setAccess: (access: Access) => call<{ access: Access }>("/api/seller/muse/access", { access }),
  decide: (code: string, decision: "approve" | "reject") => call<{ ok: true }>(`/api/seller/coupons/${code}`, { decision }),
};

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

// What checkout.js gives back
export type RazorpaySuccess = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayFailure = { error: { code?: string; description?: string; metadata?: { payment_id?: string } } };
type RazorpayInstance = { open(): void; on(event: "payment.failed", fn: (r: RazorpayFailure) => void): void };
declare global { interface Window { Razorpay?: new (options: object) => RazorpayInstance } }

/** Opens Razorpay's checkout for an order the server created. Resolves with the proof, or rejects. */
export function openCheckout(order: Order, keyId: string, shop: string) {
  return new Promise<RazorpaySuccess>((resolve, reject) => {
    if (!window.Razorpay) return reject(new Error("Razorpay checkout did not load. Please check your internet connection."));
    const checkout = new window.Razorpay({
      key: keyId, // public key id only
      order_id: order.razorpayOrderId, // the amount comes from this order, not from here
      name: shop,
      description: order.items.map((i) => `${i.name} × ${i.qty}`).join(", ").slice(0, 250),
      image: LOGO_DATA_URL,
      // Razorpay needs a contact number. We already have it from the address form, so fill it in and skip that step.
      prefill: { name: order.address.name, contact: `+91${order.address.phone}`, email: "riya@example.com" },
      theme: { color: "#1FA57E" },
      handler: resolve,
      modal: { ondismiss: () => reject(new Error("Payment window was closed")) },
    });
    checkout.on("payment.failed", (r) => {
      api.failed(order.id, { code: r.error.code, description: r.error.description, payment_id: r.error.metadata?.payment_id }).catch(() => {});
    });
    checkout.open();
  });
}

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
