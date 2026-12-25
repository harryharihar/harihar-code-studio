# 🛍 Harihar Store

### Razorpay Payment Gateway in React Native + Web, with one Node.js server

![React Native](https://img.shields.io/badge/React_Native-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Expo](https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white)
![React](https://img.shields.io/badge/React_+_Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Razorpay](https://img.shields.io/badge/Razorpay-0C2451?style=for-the-badge&logo=razorpay&logoColor=white)

A "Pay" button that only opens a checkout is a fake checkout. If the app decides "payment done", anyone can make it say that, and anyone can change the price to ₹1.

This project builds a **real** payment flow for a developer merch shop: **Harihar Store**. A customer buys a `console.log("chai")` tee for ₹499 + ₹49 delivery from the **iPhone app** or the **website**, pays with Razorpay (UPI or card), and the **seller dashboard** shows the order as **PAID** only after the server has proven the payment. Both frontends use the same server and the same APIs.

```text
WEBSITE   Tee ₹499 + delivery ₹49 → Razorpay checkout → card 4100 2800 0000 1007
APP       Hoodie ₹1,299 → Razorpay checkout → UPI success@razorpay
SERVER    signature check ✓ → order HS-9C84A9 is PAID
SELLER    ✓ PAID · App · Verified by signature. Ready to pack!
HACKER    price: 1 → ignored, order is still ₹548 · fake signature → rejected, still PENDING
APP CLOSED right after paying → webhook order.paid → still PAID, "Verified by webhook"
```

> [!NOTE]
> Everything runs in Razorpay **Test Mode**. No real money moves.

📺 Made for the Harihar Code Studio video **"Razorpay Payment Gateway Integration in React Native & Web: Full Demo in Hindi"**.

---

## 📑 Table of Contents

- [The Three Rules](#-the-three-rules)
- [Features](#-features)
- [Architecture](#-architecture)
- [How a Payment Works](#-how-a-payment-works)
- [The Code](#-the-code)
- [API](#-api)
- [Project Structure](#-project-structure)
- [Setup](#-setup)
- [Run Everything](#-run-everything)
- [Test Payments](#-test-payments)
- [Webhooks](#-webhooks)
- [The Hack Demo](#-the-hack-demo)
- [Tests](#-tests)
- [Troubleshooting](#-troubleshooting)
- [Before Going Live](#-before-going-live)
- [What We Learned](#-what-we-learned)
- [About Harihar Code Studio](#-about-harihar-code-studio)

---

## 📜 The Three Rules

> **The phone and the browser can lie. The server decides.**

| # | Rule | Why | Where |
| --- | --- | --- | --- |
| 1 | **The server sets the price** | The app sends only what was picked (id, size, qty). A changed price in the request is ignored | `server/src/catalog.ts` |
| 2 | **PAID only after a signature check** | Only someone with the key secret can make the signature, so a match proves the payment | `server/src/signature.ts` |
| 3 | **A webhook as backup** | If the app closes right after paying, Razorpay still tells the server | `server/src/app.ts` |

---

## ✨ Features

| | Website (React + Vite) | iPhone app (Expo + React Native) |
| --- | --- | --- |
| Catalogue | tees, hoodie, mug, stickers, laptop sleeve, cap, with sizes, MRP and badges | same products from the same API |
| Cart | cart drawer, delivery ₹49 or free from ₹999 | cart screen, same rules |
| Checkout | address form with per-field errors, Razorpay Checkout (card) | address form, `react-native-razorpay` (UPI or card) |
| After paying | order page that waits for the server's proof, confetti on PAID | order screen with the same status |
| Failed payment | order stays PENDING, "1 failed payment", **Pay again** | same |
| Seller | `#/seller` dashboard: every order from App and Website, PAID / PENDING, how it was verified | |

Order ids look like `HS-9C84A9`. The same id is sent to Razorpay as the order's `receipt`, so you can find it in the Razorpay Dashboard.

---

## 🏗 Architecture

```text
📱 App (Expo)  ─┐                                   ┌──▶ 🗄 PostgreSQL (orders, payment attempts)
                ├──▶  🖥 Node.js server (port 3020) ─┤
🌐 Website ─────┘     prices carts, checks proof    └──▶ 💳 Razorpay Orders API
   (React + Vite)              ▲
                               └──── 🔔 Razorpay webhook (order.paid, payment.failed)

🧾 Seller dashboard (website, #/seller) reads the same orders
```

The **Key ID** is public and goes to the app and the website. The **Key Secret** and the **webhook secret** stay in `server/.env`, on the server only.

---

## 🔄 How a Payment Works

```mermaid
sequenceDiagram
    participant C as 📱 App or 🌐 Website
    participant S as 🖥 Server
    participant R as 💳 Razorpay

    C->>S: 1. POST /api/orders { items: [{ id, size, qty }], address } (no price)
    S->>S: price from the catalogue: 49900 + 4900 delivery = 54800 paise
    S->>R: 2. orders.create { amount: 54800, currency: INR, receipt: HS-... }
    R-->>S: order_id
    S-->>C: order_id + key id (status PENDING)
    C->>R: 3-4. checkout opens, customer pays by UPI or card
    R-->>C: 5. payment_id + signature
    C->>S: 6. POST /api/payments/verify
    S->>S: HMAC SHA256 check, then PAID
    R-->>S: backup: webhook order.paid
```

1. **The customer picks products.** The app sends ids, sizes and quantities, never a price.
2. **The server prices the cart** from its own catalogue, in paise (₹548 = `54800`), saves the order as **PENDING**, and asks Razorpay for an `order_id`.
3. **Checkout opens** with that `order_id` and the public Key ID. The amount comes from the order.
4. **The customer pays.** In test mode, UPI `success@razorpay` succeeds and `failure@razorpay` fails.
5. **Razorpay returns** `razorpay_payment_id`, `razorpay_order_id` and `razorpay_signature`.
6. **The server checks the signature.** Only a match makes the order **PAID**. A failed or fake attempt leaves it PENDING, and the seller does not ship it.

The webhook arrives on its own. If the order is already PAID, nothing changes: one order is paid once.

---

## 🧩 The Code

**Rule 1: the price comes from the server** (`server/src/catalog.ts`)

```ts
export const PRODUCTS = [
  { id: "tee-chai", name: 'console.log("chai") Tee', price: 49900, sizes: ["S", "M", "L", "XL"] }, // paise
  // ...
];
export const FREE_DELIVERY_FROM = 99900; // ₹999
export const DELIVERY_FEE = 4900;        // ₹49
```

**Creating the Razorpay order** (`server/src/app.ts`, shortened)

```ts
const { lines, subtotal, shipping, amount } = priceCart(input.items); // the server's prices
const razorpay = await gateway.createOrder({ amount, currency: "INR", receipt: id });
```

**Rule 2: the signature check** (`server/src/signature.ts`)

```ts
export const paymentSignature = (orderId: string, paymentId: string, keySecret: string) =>
  createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
```

The server compares it with `timingSafeEqual`, and uses the `order_id` it saved, not one sent by the app.

**Opening checkout on the phone** (`app/src/pay.ts`, shortened)

```ts
const proof = await RazorpayCheckout.open({ key: keyId, order_id: razorpayOrderId, amount, currency: "INR", name: shop });
const { order } = await api.verify(proof); // the server decides, not the app
```

**Opening checkout on the website** (`web/src/api.ts`, shortened)

```ts
const checkout = new window.Razorpay({ key: keyId, order_id: razorpayOrderId, name: shop, handler: resolve });
checkout.on("payment.failed", onFailed);
checkout.open();
```

---

## 🔌 API

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/products` | none | products (prices in paise), delivery fee, free-delivery limit, public key id |
| POST | `/api/orders` | `{ source: "app" \| "web", items: [{ id, size, qty }], address }` | `{ order, razorpayOrderId, keyId, shop }`. A wrong field gives 400 with `fields` |
| POST | `/api/payments/verify` | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` | `{ order }`, or 400 for a wrong signature |
| POST | `/api/orders/:id/payment-failed` | `{ code, description, payment_id }` | `{ order }`. For the screen only: it can never make an order PAID |
| GET | `/api/orders/:id` | none | `{ order }` |
| GET | `/api/orders` | none | recent orders (seller dashboard) |
| POST | `/api/webhooks/razorpay` | Razorpay's raw JSON | `{ ok }` after checking `X-Razorpay-Signature` |
| GET | `/health` | none | `{ ok, keys, webhook }` |

---

## 🗂 Project Structure

```text
razorpay-store/
├── README.md                ← this file
├── server/                  ← Node.js + Express + PostgreSQL
│   ├── .env.example         ← copy to .env and add your test keys
│   ├── src/
│   │   ├── app.ts           ← all routes, including the webhook
│   │   ├── catalog.ts       ← products, prices and delivery (rule 1)
│   │   ├── signature.ts     ← payment and webhook signatures (rule 2)
│   │   ├── orders.ts        ← PENDING → PAID, once; failed and rejected attempts
│   │   ├── db.ts            ← PostgreSQL tables (PGlite or DATABASE_URL)
│   │   ├── config.ts        ← reads .env
│   │   └── index.ts         ← starts the server
│   ├── scripts/hack.ts      ← the hack demo
│   └── test/                ← 9 tests for the money rules
├── web/                     ← React + Vite: shop, cart, order page, seller dashboard
│   └── src/ (pages, ui, store, api, fx)
└── app/                     ← Expo + React Native + react-native-razorpay
    ├── src/ (App, pay, api, motion, theme)
    └── patches/             ← applied by patch-package on npm install
```

---

## ⚙ Setup

### 1. What you need

| Tool | Version | For |
| --- | --- | --- |
| Node.js | 22 or newer | server, website, app tools |
| Razorpay account | free | test keys. Test mode needs no KYC |
| Mac with Xcode | Xcode 26 (tested with 26.2) | the iPhone app |
| iPhone and cable | tested on iOS 27 | the mobile checkout |
| ngrok | free account | a public link for webhooks (`brew install ngrok`) |

No database to install: the server keeps PostgreSQL in `server/.data` (PGlite). To use your own PostgreSQL, set `DATABASE_URL`.

### 2. Get Razorpay test keys

1. Sign up at [razorpay.com](https://razorpay.com) and turn on **Test Mode** in the Dashboard.
2. Open **Account & Settings → Websites & API keys → Generate Key**.
3. For test keys you can choose **Generate without IP whitelist**.
4. **Download the keys right away.** The Key Secret is shown only once. If you lose it, use **Rotate secret**.

### 3. Install

```sh
git clone https://github.com/harryharihar/harihar-code-studio.git
cd harihar-code-studio/payments/razorpay-store

cd server && npm install && cp .env.example .env && cd ..
cd web && npm install && cd ..
cd app && npm install && cd ..      # also applies the patch in patches/
```

Open `server/.env` and fill it in:

| Variable | What to put |
| --- | --- |
| `RAZORPAY_KEY_ID` | your Key ID, `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | your Key Secret. Only here, never in the app, the website or GitHub |
| `RAZORPAY_WEBHOOK_SECRET` | any long random text, for example from `openssl rand -hex 24`. Type the same text in the Dashboard webhook |
| `PORT` | `3020` |
| `DATABASE_URL` | optional, your own PostgreSQL |

> [!CAUTION]
> `.env` and the `.data` database folder are in `.gitignore`. Never commit them.

Check that the server reads your keys:

```sh
cd server && npm run dev
curl localhost:3020/health     # { "ok": true, "keys": true, "webhook": true }
```

---

## ▶ Run Everything

Three terminals:

```sh
cd server && npm run dev        # http://localhost:3020
cd web && npm run dev           # http://localhost:5173 (shop) and http://localhost:5173/#/seller
cd app && npm start             # Metro, for the phone
```

**The website** sends `/api` to the server through Vite, so nothing else is needed. Open the shop and the seller dashboard side by side. Checkout has a **Demo** button that fills a test address.

**The iPhone app** (first time, or after changing a native package):

1. Plug the iPhone straight into the Mac (not through a hub), unlock it and tap **Trust**. Turn on **Settings → Privacy & Security → Developer Mode**.
2. Put the iPhone and the Mac on the same Wi-Fi.
3. `cd app && npm run ios:phone`, then choose your iPhone. The first build is slow.
4. If the iPhone says the developer is not trusted: **Settings → General → VPN & Device Management**, then trust your Apple account.
5. Allow **Local Network** when the app asks.

The app finds the server on your Mac by itself. If it cannot, copy `app/.env.example` to `app/.env` and set `EXPO_PUBLIC_SERVER_URL=http://<your Mac's Wi-Fi IP>:3020`.

> [!IMPORTANT]
> `react-native-razorpay` has native code, so **Expo Go does not work**. Use a development build (`npm run ios:phone`). A free Apple account works, but the app has to be installed again after 7 days. If Xcode says the bundle id is taken, change `ios.bundleIdentifier` in `app/app.json` and delete the `app/ios` folder.

Android has settings in `app.json` but has not been tested yet.

---

## 💳 Test Payments

| Method | Use | Result |
| --- | --- | --- |
| UPI (app) | `success@razorpay` | success → **PAID** |
| UPI (app) | `failure@razorpay` | fails → stays **PENDING**, seller sees "1 failed payment", **Pay again** works |
| Card (Visa, domestic) | `4100 2800 0000 1007`, any future date, any CVV | success |
| Card (RuPay, domestic) | `6527 6589 0000 1005`, any future date, any CVV | success |
| Phone number in checkout | `9000090000` | Razorpay accepts it in test mode |

Check the current list on Razorpay's [test card](https://razorpay.com/docs/payments/payments/test-card-details/) and [test UPI](https://razorpay.com/docs/payments/payments/test-upi-details/) pages.

> [!NOTE]
> - In test mode, Razorpay counts a **cancelled** UPI payment as a success. To show a failure, use `failure@razorpay`.
> - **UPI Collect** (typing a UPI ID) stopped on most platforms from 28 February 2026. It still works in iOS apps and on mobile websites, so the desktop website uses a card and the app uses UPI.
> - Opening a real UPI app (intent) or a QR works only with live keys.

See the payments in the Dashboard under **Transactions → Payments** and **Orders**. Our `HS-...` id is the order's **receipt**.

---

## 🔔 Webhooks

Razorpay cannot reach `localhost`, so you need a public link to your Mac. With a free ngrok account (run `ngrok config add-authtoken <your token>` once):

```sh
cd server && npm run tunnel      # ngrok prints https://<name>.ngrok-free.dev
```

Then, in the Razorpay Dashboard (Test Mode):

1. **Account & Settings → Webhooks → Add New Webhook**.
2. **URL:** `https://<name>.ngrok-free.dev/api/webhooks/razorpay`
3. **Secret:** the same text as `RAZORPAY_WEBHOOK_SECRET` in `server/.env`.
4. **Active events:** `order.paid` and `payment.failed`.

If the ngrok link changes, update the URL in the Dashboard.

**Try it:** pay on the phone and swipe the app away while it says "Confirming". The seller dashboard still turns the order PAID, marked **"Verified by webhook"**.

The server checks `X-Razorpay-Signature` over the raw body with the webhook secret, ignores repeated events (`X-Razorpay-Event-Id`), and accepts `order.paid` only when the amount matches the order.

---

## 🕵 The Hack Demo

With the server running:

```sh
cd server && npm run hack
```

```text
HACK 1: the app sends price: 1, amount: 100 and shipping: 0
Server made the order for ₹548 (T-shirt ₹499 + delivery ₹49). It ignored my price.

HACK 2: no payment, just tell the server it is paid, with a made-up signature
Server said (400): Invalid signature. The order was not marked PAID.
Order HS-0910AB is still PENDING.
```

The seller dashboard shows that order as PENDING with "1 fake signature rejected".

---

## 🧪 Tests

```sh
cd server && npm test           # 9 tests
npm run typecheck               # in server, web or app
```

The tests cover: server price and delivery, free delivery from ₹999, bad product / size / pincode, fake signature, real signature (PAID once), failure reports, webhook `order.paid`, webhook with a wrong signature or amount, and the same failed payment reported twice.

---

## 🛠 Troubleshooting

| What you see | Fix |
| --- | --- |
| "Razorpay keys are missing on the server" | Fill in `server/.env` and restart the server. `curl localhost:3020/health` shows `"keys": true` when they are read. |
| "Authentication failed" from Razorpay | The Key ID or Key Secret is wrong, has a space, or is from the other mode. Use the test pair. |
| Razorpay asks for the mobile number again | Use `9000090000` in the address form (the Demo button does). |
| The app cannot reach the server | Start the server, put both devices on the same Wi-Fi, and allow Local Network for Harihar Store in iPhone Settings. |
| Razorpay checkout does not open on the website | `checkout.js` loads from Razorpay. Check the internet connection or an ad blocker. |
| No UPI ID box on the desktop website | Expected: UPI Collect is off on desktop since 28 Feb 2026. Use a test card. |
| Xcode: "may need to be unlocked" | Unlock the iPhone and keep the screen on during the build. |
| The app does not open after a week | Free Apple account apps expire after 7 days. Run `npm run ios:phone` again. |
| Webhook never arrives | The tunnel link changed, the URL in the Dashboard is old, or the secret does not match. The server log says "Webhook rejected" for a wrong secret. |

---

## 🚀 Before Going Live

- Finish **KYC** in the Dashboard, then generate **live keys**. Keep them only on the server.
- Add the webhook in **live mode** too, with a fixed URL (not a tunnel).
- Turn on the **IP whitelist** for your server.
- Check **payment capture** settings, so payments are captured and not auto-refunded.
- Add a **login** to the seller dashboard and the orders API. This demo has none.
- Serve everything over **HTTPS**.

---

## 🎯 What We Learned

- A checkout button is not proof. **The server's signature check is.**
- Prices belong to the server. The app sends **what**, never **how much**.
- Razorpay wants the amount in **paise**: ₹548 is `54800`.
- A **webhook** saves the order when the app closes in the middle.
- Make "PAID" happen **once**, even when the app and the webhook both arrive.
- One backend can serve an app and a website. The payment brain lives on the server.

---

## 🎓 About Harihar Code Studio

**[Harihar Code Studio](https://www.youtube.com/@hariharcodestudio)** focuses on practical software engineering tutorials covering:

`React Native` · `Mobile Engineering` · `Artificial Intelligence` · `LLM Integrations` · `AI Architecture` · `Developer Tools` · `Production Engineering`

The goal is to understand not only **how** to implement a feature, but also the **architecture and engineering decisions** behind it.
