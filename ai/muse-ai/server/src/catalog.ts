/** The only place prices live. mrp and badge are only for display; price is what is charged. The app and the website send what was picked, never a price. All money is in paise: Rs 499 = 49900. */
export const PRODUCTS = [
  { id: "starter-kit", name: "Developer Starter Kit", category: "Combos", price: 99900, mrp: 149700, badge: "Combo", sizes: ["S", "M", "L", "XL"], detail: "The console.log(\"chai\") Tee, the npm i chai Mug and the Dev Sticker Pack in one box. Free delivery." },
  { id: "tee-chai", name: "console.log(\"chai\") Tee", category: "T-shirts", price: 49900, mrp: 79900, badge: "Bestseller", sizes: ["S", "M", "L", "XL"], detail: "Soft cotton, regular fit. For every developer who runs on chai." },
  { id: "hoodie-works", name: "Works On My Machine Hoodie", category: "Hoodies", price: 129900, mrp: 169900, badge: "New", sizes: ["S", "M", "L", "XL"], detail: "Warm fleece hoodie with a front pocket. The excuse every developer has used once." },
  { id: "mug-chai", name: "npm i chai Mug", category: "Mugs", price: 34900, mrp: 49900, badge: "Bestseller", sizes: [], detail: "350 ml ceramic mug. Install your morning dependency." },
  { id: "stickers-dev", name: "Dev Sticker Pack", category: "Accessories", price: 14900, mrp: 19900, badge: null, sizes: [], detail: "Five vinyl stickers for your laptop: git push, </>, it works!, 404 sleep and // todo." },
  { id: "sleeve-ship", name: "Ship It Laptop Sleeve", category: "Accessories", price: 89900, mrp: 119900, badge: "New", sizes: [], detail: "Padded sleeve with a zip. Fits most 13 and 14 inch laptops." },
  { id: "cap-push", name: "git push Cap", category: "Accessories", price: 39900, mrp: 49900, badge: null, sizes: [], detail: "Cotton cap with an embroidered git push. One size, adjustable." },
] as const;

export const FREE_DELIVERY_FROM = 99900; // Rs 999
export const DELIVERY_FEE = 4900; // Rs 49

export type Line = { id: string; name: string; size: string | null; qty: number; price: number };

/** Turns what the customer picked into lines with the server's own prices, plus delivery. */
export function priceCart(picked: { id: string; qty: number; size?: string | null }[]) {
  const lines: Line[] = picked.map(({ id, qty, size }) => {
    const product = PRODUCTS.find((p) => p.id === id);
    if (!product) throw new CartError(`"${id}" is not in the store`);
    const sizes: readonly string[] = product.sizes;
    if (sizes.length && !sizes.includes(size ?? "")) throw new CartError(`Please choose a size for ${product.name}`);
    return { id, name: product.name, size: sizes.length ? size! : null, qty, price: product.price };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const shipping = subtotal >= FREE_DELIVERY_FROM ? 0 : DELIVERY_FEE;
  return { lines, subtotal, shipping, amount: subtotal + shipping };
}

export class CartError extends Error {}

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
