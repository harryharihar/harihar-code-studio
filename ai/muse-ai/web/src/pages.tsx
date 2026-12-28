import { useEffect, useRef, useState } from "react";
import { api, ApiError, DEMO_ADDRESS, EMPTY_ADDRESS, openCheckout, rupees, validateAddress, type Access, type Address, type Coupon, type FieldErrors, type Order, type Product } from "./api";
import { Confetti, Reveal } from "./fx";
import { cartStore, estimate, go, uiStore, useCart, useCatalog } from "./store";
import { ProductCard, Steps } from "./ui";

function Showcase({ products }: { products: Product[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % products.length), 3200);
    return () => clearInterval(t);
  }, [products.length]);
  const p = products[i];
  return (
    <div className="showcase">
      <div className="showcase-stage">
        {products.map((x, k) => <img key={x.id} src={`/products/${x.id}.jpg`} alt={x.name} className={k === i ? "on" : ""} />)}
      </div>
      <button className="showcase-card" onClick={() => go(`#/p/${p.id}`)} key={p.id}>
        <span className="tag">{p.category}</span>
        <b>{p.name}</b>
        <span className="price-row"><b>{rupees(p.price)}</b><s>{rupees(p.mrp)}</s></span>
      </button>
      <div className="showcase-dots">{products.map((x, k) => <button key={x.id} className={k === i ? "on" : ""} onClick={() => setI(k)} aria-label={x.name} />)}</div>
    </div>
  );
}

export function Home() {
  const { catalog, error } = useCatalog();
  const [category, setCategory] = useState("All");
  const categories = ["All", ...new Set(catalog?.products.map((p) => p.category))];
  const shown = catalog?.products.filter((p) => category === "All" || p.category === category) ?? [];
  const pick = (c: string) => { setCategory(c); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); };
  const firstOf = (c: string) => catalog?.products.find((p) => p.category === c);
  return (
    <main>
      <section className="hero">
        <div className="hero-glow" />
        <div className="hero-inner">
          <div className="hero-text">
            <span className="eyebrow">Official merch · Harihar Code Studio</span>
            <h1>Merch for developers <span className="grad">who ship.</span></h1>
            <p>Premium tees, hoodies, mugs and desk gear for people who write code, drink chai and push to main.</p>
            <div className="hero-cta">
              <button className="btn" onClick={() => document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" })}>Shop the collection</button>
              <button className="btn ghost" onClick={() => go("#/p/hoodie-works")}>New: the hoodie →</button>
            </div>
            <ul className="trust">
              <li><Icon d="M3 7h11v8H3zM14 10h4l3 3v2h-7z M7 18a1.5 1.5 0 1 0 0-.1M17 18a1.5 1.5 0 1 0 0-.1" />Free delivery above ₹999</li>
              <li><Icon d="M6 10V8a6 6 0 0 1 12 0v2M5 10h14v10H5z" />Secure Razorpay checkout</li>
              <li><Icon d="M4 12l5 5L20 6" />Server-verified orders</li>
            </ul>
          </div>
          {catalog ? <Showcase products={catalog.products} /> : <div className="showcase skeleton" />}
        </div>
      </section>

      <section className="wrap">
        <Reveal><div className="section-head"><div><span className="eyebrow">Browse</span><h2>Shop by category</h2></div></div></Reveal>
        <div className="cats">
          {["T-shirts", "Hoodies", "Mugs", "Accessories"].map((c, i) => {
            const p = firstOf(c);
            return (
              <Reveal key={c} delay={i * 90}>
                <button className="cat" onClick={() => pick(c)}>
                  {p && <img src={`/products/${p.id}.jpg`} alt="" />}
                  <span>{c}<i>→</i></span>
                </button>
              </Reveal>
            );
          })}
        </div>
      </section>

      <section className="wrap" id="shop">
        <Reveal>
          <div className="section-head">
            <div><span className="eyebrow">The collection</span><h2>Bestsellers & new drops</h2></div>
            <div className="chips">{categories.map((c) => <button key={c} className={c === category ? "chip on" : "chip"} onClick={() => setCategory(c)}>{c}</button>)}</div>
          </div>
        </Reveal>
        {error && <p className="note">Could not load the store: {error}</p>}
        {!catalog && !error && <div className="grid">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="card skeleton tall" />)}</div>}
        <div className="grid" key={category}>{shown.map((p, i) => <div key={p.id} className="pop-in" style={{ animationDelay: `${i * 70}ms` }}><ProductCard product={p} /></div>)}</div>
      </section>

      <section className="how">
        <div className="how-inner">
          <Reveal><span className="eyebrow light">Safe by design</span><h2>How your payment is protected</h2><p className="how-sub">Your app never decides that an order is paid. Our server does.</p></Reveal>
          <div className="how-steps">
            {[
              ["01", "Server creates the order", "Prices come from our server, so nobody can change ₹499 to ₹1."],
              ["02", "You pay on Razorpay", "UPI, cards, netbanking or wallets, on Razorpay's secure checkout."],
              ["03", "Signature is verified", "Our server checks Razorpay's signature before the order turns PAID."],
            ].map(([n, t, d], i) => (
              <Reveal key={n} delay={i * 140}><div className="how-step"><span className="how-n">{n}</span><h3>{t}</h3><p>{d}</p></div></Reveal>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

export function ProductPage({ id }: { id: string }) {
  const { catalog } = useCatalog();
  const product = catalog?.products.find((p) => p.id === id);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  if (!catalog) return <main className="wrap"><p className="muted">Loading…</p></main>;
  if (!product) return <main className="wrap"><p>Product not found. <a href="#/">Back to the store</a></p></main>;
  const needsSize = product.sizes.length > 0;
  const add = (buyNow: boolean) => {
    if (needsSize && !size) return;
    cartStore.add(product.id, needsSize ? size : null, qty);
    if (buyNow) go("#/cart");
    else { setAdded(true); uiStore.added(`${product.name}${size ? ` · ${size}` : ""}`, `/products/${product.id}.jpg`); setTimeout(() => setAdded(false), 1800); }
  };
  return (
    <main className="wrap">
      <a href="#/" className="back">← All products</a>
      <div className="pdp fade-up">
        <div className="pdp-img card zoom">{product.badge && <span className="ribbon">{product.badge}</span>}<img src={`/products/${product.id}.jpg`} alt={product.name} /></div>
        <div className="pdp-info">
          <span className="tag">{product.category}</span>
          <h1>{product.name}</h1>
          <div className="pdp-price">{rupees(product.price)} <s>{rupees(product.mrp)}</s> <em>{Math.round((1 - product.price / product.mrp) * 100)}% off</em> <small>incl. taxes</small></div>
          <p className="lead">{product.detail}</p>
          {needsSize && (
            <div className="pick">
              <h4>Size {!size && <span className="hint">Please choose a size</span>}</h4>
              <div className="sizes">{product.sizes.map((s) => <button key={s} className={s === size ? "size on" : "size"} onClick={() => setSize(s)}>{s}</button>)}</div>
            </div>
          )}
          <div className="pick">
            <h4>Quantity</h4>
            <div className="qty"><button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Less">−</button><span>{qty}</span><button onClick={() => setQty(Math.min(10, qty + 1))} aria-label="More">+</button></div>
          </div>
          <div className="pdp-cta">
            <button className="btn ghost" disabled={needsSize && !size} onClick={() => add(false)}>{added ? "✓ Added" : "Add to cart"}</button>
            <button className="btn" disabled={needsSize && !size} onClick={() => add(true)}>Buy now</button>
          </div>
          <ul className="facts">
            <li>Delivery ₹49, free above ₹999</li>
            <li>Pay with UPI, card, netbanking or wallet</li>
          </ul>
        </div>
      </div>
    </main>
  );
}


export function CartPage() {
  const { catalog } = useCatalog();
  const lines = useCart();
  const [address, setAddress] = useState<Address>(() => JSON.parse(localStorage.getItem("harihar-store-address") ?? "null") ?? DEMO_ADDRESS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  if (!catalog) return <main className="wrap"><p className="muted">Loading…</p></main>;
  const total = estimate(lines, catalog);
  const field = (k: keyof Address, label: string, props: object = {}) => (
    <label className={`field ${fieldErrors[k] ? "has-error" : ""}`}>
      <span>{label}</span>
      <input id={`f-${k}`} value={address[k]} aria-invalid={!!fieldErrors[k]}
        onChange={(e) => { setAddress({ ...address, [k]: e.target.value }); if (fieldErrors[k]) setFieldErrors({ ...fieldErrors, [k]: undefined }); }} {...props} />
      {fieldErrors[k] && <small className="field-error">{fieldErrors[k]}</small>}
    </label>
  );
  const showErrors = (errs: FieldErrors) => {
    setFieldErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) document.getElementById(`f-${first}`)?.focus();
  };

  async function pay() {
    const errs = validateAddress(address);
    if (Object.keys(errs).length) return showErrors(errs);
    setBusy(true);
    setError(null);
    localStorage.setItem("harihar-store-address", JSON.stringify(address));
    let order: Order | null = null;
    try {
      // Steps 1-2: the server works out the price, creates the Razorpay order, and saves it as PENDING.
      const created = await api.createOrder(lines, address);
      order = created.order;
      // Steps 3-5: Razorpay's checkout takes the payment.
      const proof = await openCheckout(created.order, created.keyId, created.shop);
      // Step 6: the server checks the signature. Only then is it PAID.
      await api.verify(proof);
    } catch (e) {
      if (!order) {
        if (e instanceof ApiError && e.fields && Object.keys(e.fields).length) showErrors(e.fields);
        else setError(e instanceof Error ? e.message : "Something went wrong");
      }
    } finally {
      setBusy(false);
      if (order) {
        go(`#/order/${order.id}`); // the order page owns the order from here (retry lives there)
        cartStore.clear();
      }
    }
  }

  if (lines.length === 0) {
    return (
      <main className="wrap empty">
        <h1>Your cart is empty</h1>
        <p className="muted">Add some developer merch to get started.</p>
        <button className="btn" onClick={() => go("#/")}>Shop now</button>
      </main>
    );
  }

  return (
    <main className="wrap">
      <h1 className="page-title">Checkout</h1>
      <ol className="crumbs"><li className="on">Bag</li><li className="on">Address</li><li>Payment</li></ol>
      <div className="checkout fade-up">
        <div className="col">
          <section className="card pad">
            <h2>Your bag</h2>
            {lines.map((l, i) => {
              const p = catalog.products.find((x) => x.id === l.id);
              if (!p) return null;
              return (
                <div className="bag-line" key={`${l.id}-${l.size}`}>
                  <img src={`/products/${p.id}.jpg`} alt="" />
                  <div className="bag-text"><b>{p.name}</b><span className="muted">{l.size ? `Size ${l.size} · ` : ""}{rupees(p.price)}</span></div>
                  <div className="qty small"><button onClick={() => cartStore.setQty(i, l.qty - 1)} aria-label="Less">−</button><span>{l.qty}</span><button onClick={() => cartStore.setQty(i, l.qty + 1)} aria-label="More">+</button></div>
                  <b className="line-total">{rupees(p.price * l.qty)}</b>
                </div>
              );
            })}
          </section>
          <section className="card pad">
            <div className="addr-head">
              <h2>Delivery address</h2>
              <div className="addr-actions">
                <button type="button" onClick={() => { setAddress(DEMO_ADDRESS); setFieldErrors({}); }}>Use demo details</button>
                <button type="button" onClick={() => { setAddress(EMPTY_ADDRESS); setFieldErrors({}); }}>Clear</button>
              </div>
            </div>
            <div className="form">
              {field("name", "Full name", { autoComplete: "name", placeholder: "Riya Sharma" })}
              {field("phone", "Mobile number", { inputMode: "numeric", maxLength: 10, placeholder: "98765 43210" })}
              <div className="span2">{field("line", "Address", { autoComplete: "street-address", placeholder: "House no, street, area" })}</div>
              {field("city", "City", { placeholder: "Pune" })}
              {field("pincode", "Pincode", { inputMode: "numeric", maxLength: 6, placeholder: "411001" })}
            </div>
          </section>
        </div>
        <aside className="card pad summary">
          <h2>Order summary</h2>
          <div className="sum"><span>Subtotal</span><span>{rupees(total.subtotal)}</span></div>
          <div className="sum"><span>Delivery</span><span>{total.shipping ? rupees(total.shipping) : "Free"}</span></div>
          {total.shipping > 0 && <p className="nudge">Add {rupees(catalog.freeDeliveryFrom - total.subtotal)} more for free delivery</p>}
          <div className="sum grand"><span>Total</span><span>{rupees(total.total)}</span></div>
          <button className="btn pay wide" disabled={busy} onClick={pay}>{busy ? "Opening Razorpay…" : `Pay ${rupees(total.total)}`}</button>
          {error && <p className="note">{error}</p>}
          <p className="secure">🔒 Payments by Razorpay. The total is checked again on our server.</p>
        </aside>
      </div>
    </main>
  );
}

export function OrderPage({ id }: { id: string }) {
  const { catalog } = useCatalog();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    const load = () => api.order(id).then((r) => { if (!stop) setOrder(r.order); }).catch((e) => setError(e.message));
    load();
    // A webhook can make the order PAID at any time, so keep asking while it waits.
    const timer = setInterval(() => { if (!stop) load(); }, 2500);
    return () => { stop = true; clearInterval(timer); };
  }, [id]);

  if (error && !order) return <main className="wrap"><p className="note">{error}</p></main>;
  if (!order) return <main className="wrap"><p className="muted">Loading…</p></main>;
  const paid = order.status === "PAID";

  async function retry() {
    if (!order || !catalog) return;
    setBusy(true);
    try { const proof = await openCheckout(order, catalog.keyId, catalog.shop); setOrder((await api.verify(proof)).order); }
    catch { api.order(order.id).then((r) => setOrder(r.order)).catch(() => {}); }
    finally { setBusy(false); }
  }

  return (
    <main className="wrap narrow">
      {paid && <Confetti />}
      <section className={`card pad status ${paid ? "paid" : "pending"}`}>
        <div className={`status-icon ${paid ? "ok" : "wait"}`}>{paid ? <svg viewBox="0 0 52 52"><path d="M14 27 l8 8 l16 -18" /></svg> : "!"}</div>
        <div className="status-top">
          <span className="badge">{paid ? "✓ PAID" : "PAYMENT PENDING"}</span>
          <span className="mono">{order.id}</span>
        </div>
        <h1>{paid ? `Thank you, ${order.address.name.split(" ")[0]}! Order confirmed.` : "Payment not completed yet"}</h1>
        <p className="muted">
          {paid
            ? order.paidVia === "webhook" ? "Razorpay notified our server directly (webhook). Payment verified." : "Our server verified Razorpay's signature. Payment verified."
            : "We pack your order only after our server verifies the payment. You can try paying again."}
        </p>
        {!paid && order.lastProblem && <p className="note">Last attempt: {order.lastProblem}</p>}
        <Steps paid={paid} />
        {!paid && <button className="btn pay wide" disabled={busy || !catalog} onClick={retry}>{busy ? "Opening Razorpay…" : `Pay ${order.amountText}`}</button>}
      </section>
      <section className="card pad">
        <h2>Items</h2>
        {order.items.map((i) => (
          <div className="bag-line" key={`${i.id}-${i.size}`}>
            <img src={`/products/${i.id}.jpg`} alt="" />
            <div className="bag-text"><b>{i.name}</b><span className="muted">{i.size ? `Size ${i.size} · ` : ""}Qty {i.qty}</span></div>
            <b className="line-total">{rupees(i.price * i.qty)}</b>
          </div>
        ))}
        <div className="sum"><span>Subtotal</span><span>{rupees(order.subtotal)}</span></div>
        <div className="sum"><span>Delivery</span><span>{order.shipping ? rupees(order.shipping) : "Free"}</span></div>
        <div className="sum grand"><span>Total</span><span>{order.amountText}</span></div>
        <p className="muted small">Deliver to: {order.address.name}, {order.address.line}, {order.address.city} {order.address.pincode}</p>
        {order.paymentId && <p className="mono">Payment {order.paymentId}</p>}
      </section>
      <button className="btn ghost" onClick={() => go("#/")}>Continue shopping</button>
    </main>
  );
}

/** The seller's screen: every order from the app and the website, live. */
export function Seller() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const paidBefore = useRef<Set<string> | null>(null);

  useEffect(() => {
    const load = () =>
      api.orders().then(({ orders }) => {
        setError(null);
        setOrders(orders);
        const paid = new Set(orders.filter((o) => o.status === "PAID").map((o) => o.id));
        if (paidBefore.current) {
          const justPaid = [...paid].filter((id) => !paidBefore.current!.has(id));
          if (justPaid.length) { setFresh(new Set(justPaid)); ding(); }
        }
        paidBefore.current = paid;
      }).catch((e) => setError(e.message));
    load();
    const timer = setInterval(load, 1500);
    return () => clearInterval(timer);
  }, []);

  const paid = orders.filter((o) => o.status === "PAID");
  const [muse, setMuse] = useState<{ access: Access; coupons: Coupon[] } | null>(null);
  useEffect(() => {
    const load = () => api.muse().then(setMuse).catch(() => {});
    load();
    const timer = setInterval(load, 1500);
    return () => clearInterval(timer);
  }, []);
  const setAccess = (a: Access) => api.setAccess(a).then(() => setMuse((m) => m && { ...m, access: a }));
  const decide = (code: string, d: "approve" | "reject") => api.decide(code, d).then(() => api.muse().then(setMuse));
  return (
    <main className="wrap">
      <div className="seller-head">
        <div>
          <span className="pill dark">Seller dashboard</span>
          <h1 className="page-title">Orders</h1>
          <p className="muted">Pack only <b>PAID</b> orders. PENDING orders are not verified yet.</p>
        </div>
        <div className="stats">
          <div className="card"><b>{paid.length}</b><span>Paid</span></div>
          <div className="card"><b>{orders.length - paid.length}</b><span>Pending</span></div>
          <div className="card"><b>{rupees(paid.reduce((s, o) => s + o.amount, 0))}</b><span>Collected</span></div>
        </div>
      </div>
      {muse && (
        <section className="card muse-panel">
          <div className="muse-row">
            <div>
              <span className="muse-name"><MuseIcon /> Muse access</span>
              <p className="muted small">What the AI assistant may do in this shop. Prices, discounts and shipping rules are checked by the server.</p>
            </div>
            <div className="seg">
              {([["off", "Off"], ["read", "View only"], ["draft", "View + drafts"]] as const).map(([a, label]) => (
                <button key={a} className={muse.access === a ? "on" : ""} onClick={() => setAccess(a)}>{label}</button>
              ))}
            </div>
          </div>
          {muse.coupons.length > 0 && (
            <div className="coupons">
              {muse.coupons.map((c) => (
                <div key={c.code} className={`coupon ${c.status.toLowerCase()}`}>
                  <b className="mono">{c.code}</b>
                  <span>{c.percent}% off</span>
                  <span className="muted small">{c.created_by === "muse" ? "drafted by Muse" : ""}</span>
                  {c.status === "DRAFT" ? (
                    <span className="coupon-actions">
                      <button className="btn small-btn" onClick={() => decide(c.code, "approve")}>Approve</button>
                      <button className="btn ghost small-btn" onClick={() => decide(c.code, "reject")}>Reject</button>
                    </span>
                  ) : (
                    <span className="badge">{c.status === "ACTIVE" ? "✓ Approved" : "Rejected"}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {error && <p className="note">Cannot reach the server: {error}</p>}
      {orders.length === 0 && !error && <p className="muted center">No orders yet. Place one from the app or the website.</p>}
      <div className="orders">
        {orders.map((o) => (
          <article key={o.id} className={`card order ${o.status === "PAID" ? "paid" : "pending"} ${fresh.has(o.id) ? "fresh" : ""}`}>
            <header>
              <span className="badge">{o.status === "PAID" ? "✓ PAID" : "PENDING"}</span>
              <span className="src">
                {o.source === "muse" ? <MuseIcon /> : o.source === "app" ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" /></svg>
                )}
                {o.source === "muse" ? "Muse" : o.source === "app" ? "App" : "Website"}
              </span>
            </header>
            <div className="thumbs">{o.items.map((i) => <img key={`${i.id}-${i.size}`} src={`/products/${i.id}.jpg`} alt={i.name} title={i.name} />)}</div>
            <h3>{o.items.map((i) => `${i.qty} × ${i.name}${i.size ? ` (${i.size})` : ""}`).join(", ")}</h3>
            <p className="who">{o.customer} · {o.address.city} · <b>{o.amountText}</b>{o.coupon && ` (coupon ${o.coupon})`} · {time(o.createdAt)}</p>
            <p className="say">
              {o.shippedAt ? "✓ Shipped" : o.status === "PAID" ? (o.paidVia === "webhook" ? "Verified by webhook. Ready to pack!" : "Verified by signature. Ready to pack!") : "Payment not verified yet. Do not ship."}
            </p>
            {(o.failedAttempts > 0 || o.rejectedAttempts > 0) && (
              <p className="warn">
                {o.failedAttempts > 0 && `${o.failedAttempts} failed ${o.failedAttempts === 1 ? "payment" : "payments"}`}
                {o.failedAttempts > 0 && o.rejectedAttempts > 0 && " · "}
                {o.rejectedAttempts > 0 && `${o.rejectedAttempts} fake ${o.rejectedAttempts === 1 ? "signature" : "signatures"} rejected`}
              </p>
            )}
            {o.notes.map((n, i) => <p key={i} className="blocked">🛡 {n.note}</p>)}
            <footer className="mono">{o.id}</footer>
          </article>
        ))}
      </div>
    </main>
  );
}

function MuseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" /><path d="M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" /></svg>;
}

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

/** A short "order paid" chime. Browsers allow sound only after you have clicked the page once. */
function ding() {
  try {
    const ctx = new AudioContext();
    for (const [i, f] of [880, 1320].entries()) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + i * 0.12 + 0.55);
    }
  } catch { /* no sound is fine */ }
}
