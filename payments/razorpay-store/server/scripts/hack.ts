// The hack from the video: try to buy a Rs 499 T-shirt for Rs 1 with free delivery, then try to fake "payment done".
// Run it while the server is running: npm run hack
const BASE = process.env.SERVER_URL ?? "http://localhost:3020";
const post = (path: string, body: unknown) =>
  fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json() }));

console.log("\nHACK 1: the app sends price: 1, amount: 100 and shipping: 0");
const address = { name: "Hacker", phone: "9999999999", line: "1, Hacker Street", city: "Delhi", pincode: "110001" };
const order = await post("/api/orders", { source: "web", items: [{ id: "tee-chai", qty: 1, size: "M", price: 1 }], address, price: 1, amount: 100, shipping: 0 });
if (order.status !== 201) { console.log("Server said:", order.body.error); process.exit(1); }
const o = order.body.order;
console.log(`Server made the order for ${o.amountText} (T-shirt ₹${o.subtotal / 100} + delivery ₹${o.shipping / 100}). It ignored my price.`);

console.log("\nHACK 2: no payment, just tell the server it is paid, with a made-up signature");
const fake = await post("/api/payments/verify", {
  razorpay_order_id: order.body.razorpayOrderId,
  razorpay_payment_id: "pay_FAKE123",
  razorpay_signature: "0123456789abcdef",
});
console.log(`Server said (${fake.status}): ${fake.body.error}`);
console.log(`Order ${fake.body.order.id} is still ${fake.body.order.status}.\n`);
