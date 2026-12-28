import { useEffect, useState, useSyncExternalStore } from "react";
import { api, type CartLine, type Catalog } from "./api";

// The cart lives in the browser. It holds ids, sizes and quantities only, never prices.
const KEY = "harihar-store-cart";
let cart: CartLine[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
const listeners = new Set<() => void>();
const save = (next: CartLine[]) => { cart = next; localStorage.setItem(KEY, JSON.stringify(cart)); listeners.forEach((l) => l()); };

export const cartStore = {
  add(id: string, size: string | null, qty = 1) {
    const found = cart.find((l) => l.id === id && l.size === size);
    save(found ? cart.map((l) => (l === found ? { ...l, qty: Math.min(10, l.qty + qty) } : l)) : [...cart, { id, size, qty }]);
  },
  setQty(index: number, qty: number) { save(qty <= 0 ? cart.filter((_, i) => i !== index) : cart.map((l, i) => (i === index ? { ...l, qty: Math.min(10, qty) } : l))); },
  clear() { save([]); },
};
// Small UI events: the cart drawer and the "added" toast
type UI = { drawer: boolean; toast: { text: string; img: string; n: number } | null; bump: number };
let ui: UI = { drawer: false, toast: null, bump: 0 };
const uiListeners = new Set<() => void>();
const setUI = (patch: Partial<UI>) => { ui = { ...ui, ...patch }; uiListeners.forEach((l) => l()); };
export const uiStore = {
  openDrawer: () => setUI({ drawer: true }),
  closeDrawer: () => setUI({ drawer: false }),
  added: (text: string, img: string) => {
    const n = Date.now();
    setUI({ toast: { text, img, n }, bump: ui.bump + 1 });
    setTimeout(() => { if (ui.toast?.n === n) setUI({ toast: null }); }, 2600);
  },
};
export const useUI = () => useSyncExternalStore((l) => { uiListeners.add(l); return () => uiListeners.delete(l); }, () => ui);

export const useCart = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => cart);

let catalogPromise: Promise<Catalog> | null = null;
export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    catalogPromise ??= api.catalog();
    catalogPromise.then(setCatalog).catch((e) => { catalogPromise = null; setError(e.message); });
  }, []);
  return { catalog, error };
}

/** Only for showing a total before paying. The server works it out again and its number is the one charged. */
export function estimate(lines: CartLine[], catalog: Catalog) {
  const subtotal = lines.reduce((s, l) => s + (catalog.products.find((p) => p.id === l.id)?.price ?? 0) * l.qty, 0);
  const shipping = subtotal === 0 || subtotal >= catalog.freeDeliveryFrom ? 0 : catalog.deliveryFee;
  return { subtotal, shipping, total: subtotal + shipping };
}

export const go = (hash: string) => { location.hash = hash; scrollTo({ top: 0 }); };
