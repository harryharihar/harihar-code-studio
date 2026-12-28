/** What Muse (or any AI agent) reads to learn this shop's API. Served at /openapi.json. */
export function openApi(serverUrl: string) {
  const id = { name: "id", in: "path", required: true, schema: { type: "string", example: "HS-9C84A9" } };
  const since = { name: "since", in: "query", schema: { type: "string", default: "today" }, description: "today, 7d, 30d, all, or a date like 2026-12-27" };
  const address = {
    type: "object", required: ["name", "phone", "line", "city", "pincode"],
    properties: { name: { type: "string" }, phone: { type: "string", description: "10-digit Indian mobile" }, line: { type: "string" }, city: { type: "string" }, pincode: { type: "string", description: "6 digits" } },
  };
  const items = {
    type: "array", items: { type: "object", required: ["id", "qty"], properties: { id: { type: "string", description: "product id from /products" }, qty: { type: "integer", minimum: 1, maximum: 10 }, size: { type: "string", description: "needed when the product has sizes" } } },
  };
  const ok = { description: "OK" };
  return {
    openapi: "3.1.0",
    info: {
      title: "Harihar Store API for AI agents",
      version: "1.0.0",
      description:
        "The shop owner's API for an AI assistant. Read orders and sales, find duplicate or unusual orders, draft coupons and create orders for customers. " +
        "Rules enforced by the server: prices come only from the catalogue (any price or amount you send is ignored); discounts only via coupons the owner approved, max 20%; " +
        "coupons you create are drafts until the owner approves them; an order ships only after Razorpay verified the payment, a screenshot is not proof. " +
        "Access can be view-only: then POST calls return 403.",
    },
    servers: [{ url: serverUrl }],
    security: [{ apiKey: [] }],
    components: { securitySchemes: { apiKey: { type: "apiKey", in: "header", name: "X-API-Key" } } },
    paths: {
      "/api/agent/store": { get: { operationId: "getStore", summary: "Shop name, your access level and the shop's rules", responses: { 200: ok } } },
      "/api/agent/products": { get: { operationId: "listProducts", summary: "Products with prices in paise and sizes", responses: { 200: ok } } },
      "/api/agent/orders": {
        get: {
          operationId: "listOrders", summary: "Orders in a period, newest first",
          parameters: [since, { name: "status", in: "query", schema: { type: "string", enum: ["PAID", "PENDING"] } }], responses: { 200: ok },
        },
        post: {
          operationId: "createOrder", summary: "Create an order for a customer (needs 'View + drafts' access). The store sets the price.",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["items", "address"], properties: { items, address, coupon: { type: "string", description: "an ACTIVE coupon code" } } } } } },
          responses: { 201: { description: "Order created, PENDING until paid" }, 403: { description: "View-only access" }, 422: { description: "Coupon not approved" } },
        },
      },
      "/api/agent/orders/{id}": { get: { operationId: "getOrder", summary: "One order and whether Razorpay verified its payment", parameters: [id], responses: { 200: ok, 404: { description: "Not found" } } } },
      "/api/agent/orders/{id}/ship": {
        post: {
          operationId: "shipOrder", summary: "Mark an order shipped. Refused unless Razorpay verified the payment.",
          parameters: [id], requestBody: { content: { "application/json": { schema: { type: "object", properties: { reason: { type: "string" } } } } } },
          responses: { 200: ok, 409: { description: "Payment not verified: not shipped" } },
        },
      },
      "/api/agent/report": { get: { operationId: "salesReport", summary: "Order count, paid and pending totals, duplicate and unusual orders", parameters: [since], responses: { 200: ok } } },
      "/api/agent/coupons": {
        get: { operationId: "listCoupons", summary: "Coupons and their status (DRAFT, ACTIVE, REJECTED)", responses: { 200: ok } },
        post: {
          operationId: "draftCoupon", summary: "Draft a coupon (needs 'View + drafts'). The owner must approve it. Max 20% off.",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["code", "percent"], properties: { code: { type: "string" }, percent: { type: "integer" }, note: { type: "string" } } } } } },
          responses: { 201: { description: "Draft saved" }, 403: { description: "View-only access" }, 422: { description: "More than 20% off" } },
        },
      },
    },
  };
}
