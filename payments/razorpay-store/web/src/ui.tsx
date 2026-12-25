import { useEffect, useState } from "react";
import { rupees, type Product } from "./api";
import { Tilt } from "./fx";
import { cartStore, estimate, go, uiStore, useCart, useCatalog, useUI } from "./store";

export function Header({ page }: { page: string }) {
  const count = useCart().reduce((n, l) => n + l.qty, 0);
  const { bump } = useUI();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(scrollY > 10);
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return (
    <>
      <div className="announce">Free delivery on orders above ₹999 <span>·</span> <b>Test mode</b>: no real money is charged</div>
      <header className={`header ${scrolled ? "scrolled" : ""}`}>
        <a className="brand" href="#/">
          <img src="/logo.svg" alt="" width={44} height={44} className="brand-logo" />
          <span><b>Harihar Store</b><small>by Harihar Code Studio</small></span>
        </a>
        <nav className="nav">
          <a href="#/" className={page === "home" ? "on" : ""}>Home</a>
          <a href="#shop" onClick={(e) => { e.preventDefault(); if (location.hash.length > 2) { go("#/"); setTimeout(() => document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }), 80); } else document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }}>Shop</a>
          <a href="#/seller" className={page === "seller" ? "on" : ""}>Seller</a>
          <button className="cart-link" onClick={uiStore.openDrawer} aria-label={`Cart, ${count} items`}>
            <CartIcon /> Cart {count > 0 && <span key={bump} className="count bump">{count}</span>}
          </button>
        </nav>
      </header>
      <CartDrawer />
      <Toast />
    </>
  );
}

function CartDrawer() {
  const { drawer } = useUI();
  const lines = useCart();
  const { catalog } = useCatalog();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && uiStore.closeDrawer();
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);
  const total = catalog ? estimate(lines, catalog) : null;
  const left = catalog && total ? catalog.freeDeliveryFrom - total.subtotal : 0;
  const progress = catalog && total ? Math.min(100, (total.subtotal / catalog.freeDeliveryFrom) * 100) : 0;
  return (
    <>
      <div className={`scrim ${drawer ? "show" : ""}`} onClick={uiStore.closeDrawer} />
      <aside className={`drawer ${drawer ? "open" : ""}`} aria-hidden={!drawer}>
        <div className="drawer-head"><h2>Your bag</h2><button className="x" onClick={uiStore.closeDrawer} aria-label="Close">✕</button></div>
        {lines.length === 0 || !catalog ? (
          <div className="drawer-empty"><div className="big-emoji">🛍️</div><p>Your bag is empty.</p><button className="btn" onClick={() => { uiStore.closeDrawer(); go("#/"); }}>Start shopping</button></div>
        ) : (
          <>
            <div className="ship-meter">
              <p>{left > 0 ? <>Add <b>{rupees(left)}</b> more for <b>free delivery</b></> : <>🎉 You unlocked <b>free delivery</b></>}</p>
              <div className="bar"><span style={{ width: `${progress}%` }} /></div>
            </div>
            <div className="drawer-lines">
              {lines.map((l, i) => {
                const p = catalog.products.find((x) => x.id === l.id);
                if (!p) return null;
                return (
                  <div className="d-line" key={`${l.id}-${l.size}`}>
                    <img src={`/products/${p.id}.jpg`} alt="" />
                    <div><b>{p.name}</b><span className="muted">{l.size ? `Size ${l.size}` : p.category}</span>
                      <div className="qty small"><button onClick={() => cartStore.setQty(i, l.qty - 1)}>−</button><span>{l.qty}</span><button onClick={() => cartStore.setQty(i, l.qty + 1)}>+</button></div>
                    </div>
                    <b>{rupees(p.price * l.qty)}</b>
                  </div>
                );
              })}
            </div>
            <div className="drawer-foot">
              <div className="sum"><span>Subtotal</span><b>{rupees(total!.subtotal)}</b></div>
              <button className="btn wide" onClick={() => { uiStore.closeDrawer(); go("#/cart"); }}>Checkout →</button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

function Toast() {
  const { toast } = useUI();
  if (!toast) return null;
  return (
    <div className="toast" key={toast.n}>
      <img src={toast.img} alt="" />
      <div><b>Added to bag</b><span>{toast.text}</span></div>
      <button onClick={uiStore.openDrawer}>View</button>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-cta">
        <img className="cta-logo" src="/logo.svg" alt="" width={84} height={84} />
        <div className="cta-text">
          <span className="eyebrow light">Free tutorial</span>
          <h2>Learn to build this store</h2>
          <p>Razorpay payments with React, React Native and Node.js, step by step.</p>
        </div>
        <a className="yt-btn" href="https://www.youtube.com/@hariharcodestudio" target="_blank" rel="noreferrer">
          <span className="yt-play"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span>
          Watch on YouTube
        </a>
      </div>
      <div className="footer-inner">
        <div>
          <div className="brand"><img src="/logo.svg" alt="" width={36} height={36} /><b>Harihar Store</b></div>
          <p>Developer merch from Harihar Code Studio. This store is a coding demo of Razorpay payments in test mode.</p>
        </div>
        <div><h4>Shop</h4><a href="#/">All products</a><a href="#/cart">Checkout</a><a href="#/seller">Seller dashboard</a></div>
        <div><h4>Learn</h4><a href="https://www.youtube.com/@hariharcodestudio" target="_blank" rel="noreferrer">YouTube channel</a><a href="https://github.com/harryharihar/harihar-code-studio" target="_blank" rel="noreferrer">Source code</a></div>
        <div><h4>We accept</h4><div className="pay-badges"><span>UPI</span><span>VISA</span><span>Mastercard</span><span>RuPay</span><span>Netbanking</span></div></div>
      </div>
      <div className="footer-bottom">© Harihar Code Studio · Built with React, Node.js and Razorpay</div>
    </footer>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const off = Math.round((1 - product.price / product.mrp) * 100);
  const quickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (product.sizes.length) return go(`#/p/${product.id}`); // needs a size first
    cartStore.add(product.id, null);
    uiStore.added(product.name, `/products/${product.id}.jpg`);
  };
  return (
    <Tilt className="card product">
      <div className="product-click" onClick={() => go(`#/p/${product.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(`#/p/${product.id}`)}>
        <div className="product-img">
          {product.badge && <span className={`ribbon ${product.badge === "New" ? "new" : ""}`}>{product.badge}</span>}
          <img src={`/products/${product.id}.jpg`} alt={product.name} loading="lazy" />
          <button className="quick" onClick={quickAdd}>{product.sizes.length ? "Choose size" : "+ Quick add"}</button>
        </div>
        <div className="product-body">
          <span className="tag">{product.category}</span>
          <h3>{product.name}</h3>
          <div className="price-row"><b>{rupees(product.price)}</b><s>{rupees(product.mrp)}</s><em>{off}% off</em></div>
        </div>
      </div>
    </Tilt>
  );
}

export const CartIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2" /><circle cx="10" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" />
  </svg>
);

export function Steps({ paid }: { paid: boolean }) {
  const steps = ["Order placed", "Payment verified", "Packing", "Shipped"];
  const done = paid ? 2 : 1;
  return (
    <ol className="steps">
      {steps.map((s, i) => <li key={s} className={i < done ? "done" : i === done ? "now" : ""} style={{ animationDelay: `${i * 120}ms` }}><span>{i < done ? "✓" : i + 1}</span>{s}</li>)}
    </ol>
  );
}
