import RazorpayCheckout from "react-native-razorpay";
import { api, type Order } from "./api";
import { LOGO_DATA_URL } from "./logo-data";

export type PayResult = { order: Order; problem?: string };

/** Steps 3 to 6: open Razorpay's checkout, then let the server check the proof. */
export async function pay(order: Order, keyId: string, shop: string): Promise<PayResult> {
  const created = { order, razorpayOrderId: order.razorpayOrderId };
  let proof;
  try {
    proof = await RazorpayCheckout.open({
      key: keyId, // public key id only, never the secret
      order_id: order.razorpayOrderId, // the amount comes from this order
      amount: order.amount,
      currency: "INR",
      name: shop,
      description: order.items.map((i) => `${i.name} × ${i.qty}`).join(", ").slice(0, 250),
      image: LOGO_DATA_URL,
      // Razorpay needs a contact number. We already have it from the address form, so fill it in and skip that step.
      prefill: { name: order.address.name, contact: `+91${order.address.phone}`, email: "riya@example.com" },
      theme: { color: "#1FA57E" },
    });
  } catch (e) {
    const error = e as { code?: number | string; description?: string; metadata?: { payment_id?: string } };
    const problem = readable(error.description);
    const report = await api
      .failed(created.order.id, { code: String(error.code ?? ""), description: problem, payment_id: error.metadata?.payment_id })
      .catch(() => null);
    return { order: report?.order ?? created.order, problem };
  }
  // The app does NOT decide it is paid. It sends the proof, and the server checks the signature.
  const verified = await api.verify({
    razorpay_order_id: proof.razorpay_order_id ?? created.razorpayOrderId,
    razorpay_payment_id: proof.razorpay_payment_id,
    razorpay_signature: proof.razorpay_signature ?? "",
  });
  return { order: verified.order };
}

/** The SDK sometimes puts JSON inside the description. */
function readable(description?: string) {
  if (!description) return "Payment was not completed";
  try {
    const parsed = JSON.parse(description);
    return parsed?.error?.description ?? parsed?.description ?? description;
  } catch {
    return description;
  }
}
