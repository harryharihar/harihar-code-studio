import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, Image, useWindowDimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, DEMO_ADDRESS, EMPTY_ADDRESS, rupees, validateAddress, type Address, type CartLine, type Catalog, type FieldErrors, type Order, type Product } from "./api";
import { LOGO, PRODUCT_IMAGES } from "./images";
import { Bounce, FadeUp, Squish, useSlide } from "./motion";
import { pay } from "./pay";
import { C, card } from "./theme";

type Screen = { name: "home" } | { name: "product"; id: string } | { name: "cart" } | { name: "order"; id: string; problem?: string };

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Store />
    </SafeAreaProvider>
  );
}

function Store() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [history, setHistory] = useState<Screen[]>([{ name: "home" }]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [address, setAddress] = useState<Address>(DEMO_ADDRESS);
  const [toast, setToast] = useState<{ text: string; id: string; n: number } | null>(null);
  const [bump, setBump] = useState(0);
  const screen = history[history.length - 1];
  const open = (s: Screen) => setHistory((h) => [...h, s]);
  const back = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
  const home = () => setHistory([{ name: "home" }]);

  const load = useCallback(() => {
    setLoadError(null);
    api.catalog().then(setCatalog).catch((e) => setLoadError(e.message));
  }, []);
  useEffect(load, [load]);

  const addToCart = (id: string, size: string | null, qty: number) => {
    const n = Date.now();
    const name = catalog?.products.find((p) => p.id === id)?.name ?? "";
    setToast({ text: `${name}${size ? ` · ${size}` : ""}`, id, n });
    setBump((b) => b + 1);
    setTimeout(() => setToast((t) => (t?.n === n ? null : t)), 2400);
    setCart((c) => {
      const found = c.find((l) => l.id === id && l.size === size);
      return found ? c.map((l) => (l === found ? { ...l, qty: Math.min(10, l.qty + qty) } : l)) : [...c, { id, size, qty }];
    });
  };
  const count = cart.reduce((n, l) => n + l.qty, 0);

  if (!catalog) {
    return (
      <SafeAreaView style={[s.fill, s.center]}>
        <Image source={LOGO} style={{ width: 96, height: 96, marginBottom: 18 }} />
        {loadError ? (
          <>
            <Text style={s.errorText}>{loadError}</Text>
            <Btn label="Try again" onPress={load} />
          </>
        ) : <ActivityIndicator color={C.teal} />}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.fill} edges={["top"]}>
      {screen.name === "home" && <Home catalog={catalog} count={count} bump={bump} onAdd={(id) => addToCart(id, null, 1)} onOpen={(id) => open({ name: "product", id })} onCart={() => open({ name: "cart" })} />}
      {screen.name === "product" && (
        <ProductScreen
          product={catalog.products.find((p) => p.id === screen.id)!}
          count={count}
          bump={bump}
          onBack={back}
          onCart={() => open({ name: "cart" })}
          onAdd={(size, qty, buyNow) => { addToCart(screen.id, size, qty); if (buyNow) open({ name: "cart" }); }}
        />
      )}
      {screen.name === "cart" && (
        <CartScreen
          catalog={catalog} cart={cart} setCart={setCart} address={address} setAddress={setAddress} onBack={back}
          onOrder={(id, problem) => { setCart([]); setHistory([{ name: "home" }, { name: "order", id, problem }]); }}
        />
      )}
      {screen.name === "order" && <OrderScreen catalog={catalog} id={screen.id} firstProblem={screen.problem} onHome={home} />}
      <Toast toast={toast} onView={() => { setToast(null); open({ name: "cart" }); }} />
    </SafeAreaView>
  );
}

/* ---------- Home ---------- */

function Home({ catalog, count, bump, onOpen, onCart, onAdd }: {
  catalog: Catalog; count: number; bump: number; onOpen: (id: string) => void; onCart: () => void; onAdd: (id: string) => void;
}) {
  const [category, setCategory] = useState("All");
  const categories = useMemo(() => ["All", ...new Set(catalog.products.map((p) => p.category))], [catalog]);
  const shown = catalog.products.filter((p) => category === "All" || p.category === category);
  const { width } = useWindowDimensions();
  const tileW = Math.floor((width - 16 * 2 - 14) / 2); // two columns, 16 side padding, 14 gap
  return (
    <View style={s.fill}>
      <View style={s.topbar}>
        <Image source={LOGO} style={s.logo} />
        <View style={{ flex: 1 }}>
          <Text style={s.brand}>Harihar Store</Text>
          <Text style={s.brandSub}>by Harihar Code Studio</Text>
        </View>
        <CartButton count={count} bump={bump} onPress={onCart} />
      </View>
      <View style={s.testBanner}><Text style={s.testText}>Free delivery above ₹999 · <Text style={{ color: C.yellow }}>Test mode</Text>: no real money</Text></View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={s.hero}>
          <FadeUp><Text style={s.eyebrow}>OFFICIAL MERCH · HARIHAR CODE STUDIO</Text></FadeUp>
          <FadeUp delay={100}><Text style={s.heroTitle}>Merch for developers <Text style={{ color: C.teal }}>who ship.</Text></Text></FadeUp>
          <FadeUp delay={200}><Text style={s.heroSub}>Tees, hoodies, mugs and desk gear for people who write code and drink chai.</Text></FadeUp>
          <FadeUp delay={300}><Showcase products={catalog.products} onOpen={onOpen} /></FadeUp>
          <FadeUp delay={400}>
            <View style={s.trust}>
              <Text style={s.trustText}>🚚 Free delivery ₹999+</Text>
              <Text style={s.trustText}>🔒 Razorpay checkout</Text>
            </View>
          </FadeUp>
        </View>
        <Text style={s.sectionEyebrow}>THE COLLECTION</Text>
        <Text style={s.sectionTitle}>Bestsellers & new drops</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {categories.map((c) => (
            <Squish key={c} onPress={() => setCategory(c)} style={[s.chip, c === category && s.chipOn]}>
              <Text style={[s.chipText, c === category && { color: C.cream }]}>{c}</Text>
            </Squish>
          ))}
        </ScrollView>
        <View style={s.grid} key={category}>
          {shown.map((p, i) => (
            <FadeUp key={p.id} delay={i * 80} style={{ width: tileW }}>
              <Squish onPress={() => onOpen(p.id)} outer={{ width: tileW }} style={[card, s.tile, { width: tileW }]}>
                <View style={{ width: tileW - 2, height: tileW - 2, backgroundColor: C.paper }}>
                  <Image source={PRODUCT_IMAGES[p.id]} style={{ width: tileW - 2, height: tileW - 2 }} resizeMode="cover" />
                  {p.badge && <Text style={[s.ribbon, p.badge === "New" && { backgroundColor: C.ink, color: C.white }]}>{p.badge}</Text>}
                  {p.sizes.length === 0 && (
                    <Pressable onPress={() => onAdd(p.id)} hitSlop={6} style={s.plus} accessibilityLabel={`Add ${p.name}`}>
                      <Text style={s.plusText}>+</Text>
                    </Pressable>
                  )}
                </View>
                <View style={s.tileBody}>
                  <Text style={s.tag}>{p.category}</Text>
                  <Text style={s.tileName} numberOfLines={2}>{p.name}</Text>
                  <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                    <Text style={s.tilePrice}>{rupees(p.price)}</Text>
                    <Text style={s.mrp}>{rupees(p.mrp)}</Text>
                  </View>
                  <Text style={s.off}>{Math.round((1 - p.price / p.mrp) * 100)}% off</Text>
                </View>
              </Squish>
            </FadeUp>
          ))}
        </View>
        <FadeUp delay={500} style={[card, s.promo]}>
          <Text style={s.promoEyebrow}>BUNDLE & SAVE</Text>
          <Text style={s.promoTitle}>Spend ₹999, get free delivery</Text>
          <Squish onPress={() => onOpen("hoodie-works")} style={s.promoBtn}><Text style={{ fontWeight: "900", color: C.ink }}>Get the hoodie →</Text></Squish>
        </FadeUp>
      </ScrollView>
    </View>
  );
}

function Showcase({ products, onOpen }: { products: Product[]; onOpen: (id: string) => void }) {
  const [i, setI] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 280, useNativeDriver: true }).start(() => {
        setI((n) => (n + 1) % products.length);
        Animated.timing(fade, { toValue: 1, duration: 420, useNativeDriver: true }).start();
      });
    }, 3200);
    return () => clearInterval(t);
  }, [products.length, fade]);
  const p = products[i];
  const size = useWindowDimensions().width - 40; // hero has 20 padding each side
  const scale = fade.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] });
  return (
    <Pressable onPress={() => onOpen(p.id)}>
      <View style={[s.showcase, { width: size, height: size }]}>
        <Animated.Image source={PRODUCT_IMAGES[p.id]} resizeMode="cover" style={{ width: size, height: size, opacity: fade, transform: [{ scale }] }} />
      </View>
      <Animated.View style={[s.showcaseInfo, { opacity: fade }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.tag}>{p.category}</Text>
          <Text style={s.bagName} numberOfLines={1}>{p.name}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={s.tilePrice}>{rupees(p.price)}</Text>
          <Text style={s.mrp}>{rupees(p.mrp)}</Text>
        </View>
      </Animated.View>
      <View style={s.dots}>{products.map((x, k) => <View key={x.id} style={[s.dot, k === i && s.dotOn]} />)}</View>
    </Pressable>
  );
}

function Toast({ toast, onView }: { toast: { text: string; id: string } | null; onView: () => void }) {
  const last = useRef(toast);
  if (toast) last.current = toast;
  const anim = useSlide(!!toast);
  const insets = useSafeAreaInsets();
  const t = last.current;
  if (!t) return null;
  return (
    <Animated.View pointerEvents={toast ? "auto" : "none"} style={[s.toast, { bottom: insets.bottom + 90 }, anim]}>
      <Image source={PRODUCT_IMAGES[t.id]} style={s.toastImg} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.cream, fontWeight: "800" }}>Added to bag ✓</Text>
        <Text style={{ color: "#AEB8BC", fontSize: 13 }} numberOfLines={1}>{t.text}</Text>
      </View>
      <Pressable onPress={onView} style={s.toastBtn}><Text style={{ fontWeight: "900", color: C.ink }}>View</Text></Pressable>
    </Animated.View>
  );
}

/* ---------- Product ---------- */

function ProductScreen({ product, count, bump, onBack, onCart, onAdd }: {
  product: Product; count: number; bump: number; onBack: () => void; onCart: () => void; onAdd: (size: string | null, qty: number, buyNow: boolean) => void;
}) {
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const needsSize = product.sizes.length > 0;
  const ready = !needsSize || size !== null;
  const imgW = useWindowDimensions().width - 36; // screen width minus 18 padding each side
  const insets = useSafeAreaInsets();
  return (
    <View style={s.fill}>
      <Bar title="" onBack={onBack} right={<CartButton count={count} bump={bump} onPress={onCart} />} />
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 140 }}>
        <FadeUp style={[card, { overflow: "hidden", width: imgW, height: imgW }]}>
          <Image source={PRODUCT_IMAGES[product.id]} style={{ width: imgW - 2, height: imgW - 2 }} resizeMode="cover" />
          {product.badge && <Text style={[s.ribbon, product.badge === "New" && { backgroundColor: C.ink, color: C.white }]}>{product.badge}</Text>}
        </FadeUp>
        <FadeUp delay={120}>
          <Text style={[s.tag, { marginTop: 20 }]}>{product.category}</Text>
          <Text style={s.pdpName}>{product.name}</Text>
          <Text style={s.pdpPrice}>{rupees(product.price)}  <Text style={[s.mrp, { fontSize: 16 }]}>{rupees(product.mrp)}</Text>  <Text style={[s.off, { fontSize: 16 }]}>{Math.round((1 - product.price / product.mrp) * 100)}% off</Text></Text>
          <Text style={s.lead}>{product.detail}</Text>
        </FadeUp>
        {needsSize && (
          <>
            <Text style={s.label}>Size {!size && <Text style={{ color: C.red }}>· please choose a size</Text>}</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {product.sizes.map((x) => (
                <Squish key={x} onPress={() => setSize(x)} style={[s.size, size === x && s.sizeOn]}>
                  <Text style={[s.sizeText, size === x && { color: C.cream }]}>{x}</Text>
                </Squish>
              ))}
            </View>
          </>
        )}
        <Text style={s.label}>Quantity</Text>
        <Stepper value={qty} onChange={(n) => setQty(Math.max(1, Math.min(10, n)))} />
      </ScrollView>
      <View style={[s.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <Btn label={added ? "✓ Added" : "Add to cart"} ghost disabled={!ready} style={{ flex: 1 }}
          onPress={() => { onAdd(size, qty, false); setAdded(true); setTimeout(() => setAdded(false), 1500); }} />
        <Btn label="Buy now" disabled={!ready} style={{ flex: 1 }} onPress={() => onAdd(size, qty, true)} />
      </View>
    </View>
  );
}

/* ---------- Cart + address + pay ---------- */

function CartScreen({ catalog, cart, setCart, address, setAddress, onBack, onOrder }: {
  catalog: Catalog; cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void;
  address: Address; setAddress: (a: Address) => void; onBack: () => void; onOrder: (id: string, problem?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const insets = useSafeAreaInsets();
  const subtotal = cart.reduce((sum, l) => sum + (catalog.products.find((p) => p.id === l.id)?.price ?? 0) * l.qty, 0);
  const shipping = subtotal === 0 || subtotal >= catalog.freeDeliveryFrom ? 0 : catalog.deliveryFee;
  const total = subtotal + shipping; // only shown here: the server works it out again
  const setQty = (i: number, qty: number) => setCart((c) => (qty <= 0 ? c.filter((_, j) => j !== i) : c.map((l, j) => (j === i ? { ...l, qty: Math.min(10, qty) } : l))));

  const showErrors = (errs: FieldErrors) => {
    setFieldErrors(errs);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  async function checkout() {
    const errs = validateAddress(address);
    if (Object.keys(errs).length) return showErrors(errs);
    setBusy(true);
    setError(null);
    try {
      // Steps 1-2: the server prices the cart and creates the Razorpay order.
      const created = await api.createOrder(cart, address);
      // Steps 3-6: Razorpay checkout, then the server checks the signature.
      const result = await pay(created.order, created.keyId, created.shop);
      onOrder(created.order.id, result.problem);
    } catch (e) {
      if (e instanceof ApiError && e.fields && Object.keys(e.fields).length) showErrors(e.fields);
      else setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (cart.length === 0) {
    return (
      <View style={s.fill}>
        <Bar title="Cart" onBack={onBack} />
        <View style={[s.fill, s.center]}>
          <Text style={s.bigTitle}>Your cart is empty</Text>
          <Text style={[s.muted, { marginBottom: 18 }]}>Add some developer merch to get started.</Text>
          <Btn label="Shop now" onPress={onBack} />
        </View>
      </View>
    );
  }

  const field = (k: keyof Address, label: string, extra: object = {}) => (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput value={address[k]} placeholderTextColor="#9AA3A7" {...extra}
        onChangeText={(t) => { setAddress({ ...address, [k]: t }); if (fieldErrors[k]) setFieldErrors({ ...fieldErrors, [k]: undefined }); }}
        style={[s.input, fieldErrors[k] && s.inputError]} />
      {fieldErrors[k] && <Text style={s.fieldError}>{fieldErrors[k]}</Text>}
    </View>
  );

  return (
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Bar title="Checkout" onBack={onBack} />
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 18, gap: 18, paddingBottom: 150 }} keyboardShouldPersistTaps="handled">
        <View style={[card, s.pad]}>
          <Text style={s.cardTitle}>Your bag</Text>
          {cart.map((l, i) => {
            const p = catalog.products.find((x) => x.id === l.id);
            if (!p) return null;
            return (
              <View key={`${l.id}-${l.size}`} style={s.bagLine}>
                <Image source={PRODUCT_IMAGES[p.id]} style={s.bagImg} />
                <View style={{ flex: 1 }}>
                  <Text style={s.bagName} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.muted}>{l.size ? `Size ${l.size} · ` : ""}{rupees(p.price)}</Text>
                </View>
                <Stepper small value={l.qty} onChange={(n) => setQty(i, n)} />
              </View>
            );
          })}
        </View>
        <View style={[card, s.pad]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <Text style={[s.cardTitle, { marginBottom: 0 }]}>Delivery address</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              <Pressable onPress={() => { setAddress(DEMO_ADDRESS); setFieldErrors({}); }} style={s.miniBtn}><Text style={s.miniText}>Demo</Text></Pressable>
              <Pressable onPress={() => { setAddress(EMPTY_ADDRESS); setFieldErrors({}); }} style={s.miniBtn}><Text style={s.miniText}>Clear</Text></Pressable>
            </View>
          </View>
          {field("name", "Full name", { placeholder: "Riya Sharma", textContentType: "name" })}
          {field("phone", "Mobile number", { placeholder: "9876543210", keyboardType: "number-pad", maxLength: 10 })}
          {field("line", "Address", { placeholder: "House no, street, area" })}
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>{field("city", "City", { placeholder: "Pune" })}</View>
            <View style={{ flex: 1 }}>{field("pincode", "Pincode", { placeholder: "411001", keyboardType: "number-pad", maxLength: 6 })}</View>
          </View>
        </View>
        <View style={[card, s.pad]}>
          <Row label="Subtotal" value={rupees(subtotal)} />
          <Row label="Delivery" value={shipping ? rupees(shipping) : "Free"} />
          {shipping > 0 && <Text style={s.nudge}>Add {rupees(catalog.freeDeliveryFrom - subtotal)} more for free delivery</Text>}
          <View style={s.divider} />
          <Row label="Total" value={rupees(total)} big />
        </View>
        {error && <Text style={s.note}>{error}</Text>}
      </ScrollView>
      <View style={[s.bottom, { paddingBottom: insets.bottom + 12, flexDirection: "column", gap: 6 }]}>
        <Btn label={busy ? "Opening Razorpay…" : `Pay ${rupees(total)}`} disabled={busy} onPress={checkout} />
        <Text style={[s.muted, { textAlign: "center", fontSize: 12 }]}>🔒 Secured by Razorpay · total checked on our server</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

/* ---------- Order status ---------- */

function OrderScreen({ catalog, id, firstProblem, onHome }: { catalog: Catalog; id: string; firstProblem?: string; onHome: () => void }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [problem, setProblem] = useState(firstProblem);
  const [busy, setBusy] = useState(false);
  const pop = useRef(new Animated.Value(0.6)).current;
  const paid = order?.status === "PAID";

  useEffect(() => {
    let stop = false;
    const load = () => api.order(id).then((r) => { if (!stop) setOrder(r.order); }).catch(() => {});
    load();
    // A webhook can make it PAID at any time, so keep asking while it waits.
    const timer = setInterval(() => { if (!stop) load(); }, 2500);
    return () => { stop = true; clearInterval(timer); };
  }, [id]);

  useEffect(() => {
    if (paid) Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  }, [paid, pop]);

  async function retry() {
    if (!order) return;
    setBusy(true);
    try { const r = await pay(order, catalog.keyId, catalog.shop); setOrder(r.order); setProblem(r.problem); }
    catch (e) { setProblem(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(false); }
  }

  if (!order) return <View style={[s.fill, s.center]}><ActivityIndicator color={C.teal} /></View>;
  const first = order.address.name.split(" ")[0];
  const steps = ["Placed", "Verified", "Packing", "Shipped"];
  const done = paid ? 2 : 1;
  return (
    <ScrollView contentContainerStyle={{ padding: 18, gap: 18, paddingBottom: 40 }}>
      <View style={[card, s.pad, { backgroundColor: paid ? C.tealSoft : C.amberSoft, alignItems: "center" }]}>
        <Animated.View style={[s.bigBadge, { backgroundColor: paid ? C.teal : C.yellow, transform: [{ scale: paid ? pop : 1 }] }]}>
          <Text style={{ fontSize: 34, color: paid ? C.white : C.ink, fontWeight: "900" }}>{paid ? "✓" : "!"}</Text>
        </Animated.View>
        <Text style={[s.statusPill, { backgroundColor: paid ? C.teal : C.yellow, color: paid ? C.white : C.ink }]}>{paid ? "PAID" : "PAYMENT PENDING"}</Text>
        <Text style={s.statusTitle}>{paid ? `Thank you, ${first}!\nOrder confirmed.` : "Payment not completed yet"}</Text>
        <Text style={[s.muted, { textAlign: "center" }]}>
          {paid
            ? order.paidVia === "webhook" ? "Razorpay notified our server directly (webhook)." : "Our server verified Razorpay's signature."
            : "We pack your order only after our server verifies the payment."}
        </Text>
        {!paid && problem && <Text style={[s.note, { marginTop: 12 }]}>{problem}</Text>}
        <View style={s.steps}>
          {steps.map((label, i) => (
            <FadeUp key={label} delay={300 + i * 150} style={{ alignItems: "center", flex: 1 }}>
              <View style={[s.stepDot, i < done && { backgroundColor: C.teal }, i === done && { backgroundColor: C.yellow }]}>
                <Text style={{ fontWeight: "800", color: i < done ? C.white : C.ink }}>{i < done ? "✓" : i + 1}</Text>
              </View>
              <Text style={s.stepText}>{label}</Text>
            </FadeUp>
          ))}
        </View>
        {!paid && <Btn label={busy ? "Opening Razorpay…" : `Pay ${order.amountText}`} disabled={busy} onPress={retry} style={{ alignSelf: "stretch" }} />}
      </View>
      <View style={[card, s.pad]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
          <Text style={s.cardTitle}>Order</Text>
          <Text style={s.mono}>{order.id}</Text>
        </View>
        {order.items.map((i) => (
          <View key={`${i.id}-${i.size}`} style={s.bagLine}>
            <Image source={PRODUCT_IMAGES[i.id]} style={s.bagImg} />
            <View style={{ flex: 1 }}>
              <Text style={s.bagName} numberOfLines={1}>{i.name}</Text>
              <Text style={s.muted}>{i.size ? `Size ${i.size} · ` : ""}Qty {i.qty}</Text>
            </View>
            <Text style={s.bagName}>{rupees(i.price * i.qty)}</Text>
          </View>
        ))}
        <Row label="Delivery" value={order.shipping ? rupees(order.shipping) : "Free"} />
        <View style={s.divider} />
        <Row label="Total" value={order.amountText} big />
        <Text style={[s.muted, { marginTop: 8, fontSize: 13 }]}>Deliver to {order.address.name}, {order.address.line}, {order.address.city} {order.address.pincode}</Text>
      </View>
      <Btn label="Continue shopping" ghost onPress={onHome} />
    </ScrollView>
  );
}

/* ---------- Small parts ---------- */

function Bar({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  return (
    <View style={s.topbar}>
      <Pressable onPress={onBack} hitSlop={12} style={s.round}><Text style={{ fontSize: 20, fontWeight: "800" }}>←</Text></Pressable>
      <Text style={[s.brand, { flex: 1, textAlign: "center" }]}>{title}</Text>
      {right ?? <View style={{ width: 44 }} />}
    </View>
  );
}

function CartButton({ count, bump = 0, onPress }: { count: number; bump?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={s.round} accessibilityLabel={`Cart, ${count} items`}>
      <Text style={{ fontSize: 19 }}>🛒</Text>
      {count > 0 && <Bounce trigger={bump} style={s.count}><Text style={s.countText}>{count}</Text></Bounce>}
    </Pressable>
  );
}

function Stepper({ value, onChange, small }: { value: number; onChange: (n: number) => void; small?: boolean }) {
  const size = small ? 32 : 44;
  return (
    <View style={s.stepper}>
      <Pressable onPress={() => onChange(value - 1)} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><Text style={s.stepSign}>−</Text></Pressable>
      <Text style={{ minWidth: 22, textAlign: "center", fontWeight: "800" }}>{value}</Text>
      <Pressable onPress={() => onChange(value + 1)} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><Text style={s.stepSign}>+</Text></Pressable>
    </View>
  );
}

function Btn({ label, onPress, ghost, disabled, style }: { label: string; onPress: () => void; ghost?: boolean; disabled?: boolean; style?: object }) {
  return (
    <Squish onPress={onPress} disabled={disabled} outer={style} style={[s.btn, ghost && { backgroundColor: C.white, borderWidth: 1, borderColor: C.line }, disabled && { opacity: 0.45 }]}>
      <Text style={[s.btnText, ghost && { color: C.ink }]}>{label}</Text>
    </Squish>
  );
}

const Row = ({ label, value, big }: { label: string; value: string; big?: boolean }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 }}>
    <Text style={big ? s.bigRow : s.rowText}>{label}</Text>
    <Text style={big ? s.bigRow : s.rowText}>{value}</Text>
  </View>
);

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.cream },
  center: { alignItems: "center", justifyContent: "center", padding: 24 },
  topbar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: C.cream },
  logo: { width: 42, height: 42 },
  brand: { fontSize: 19, fontWeight: "800", color: C.ink, letterSpacing: -0.3 },
  brandSub: { fontSize: 12, color: C.muted },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: C.white, shadowColor: C.ink, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 8 },
  count: { position: "absolute", top: -5, right: -5, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.yellow, alignItems: "center", justifyContent: "center" },
  countText: { fontSize: 11, fontWeight: "900", color: C.ink },
  testBanner: { paddingVertical: 8, backgroundColor: C.ink },
  testText: { color: "#C9D1D4", textAlign: "center", fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 16 },
  chip: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: C.paper },
  chipOn: { backgroundColor: C.ink },
  chipText: { fontWeight: "700", color: C.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 16, paddingHorizontal: 16 },
  hero: { paddingHorizontal: 20, paddingTop: 26, paddingBottom: 8 },
  eyebrow: { color: C.tealDark, fontWeight: "800", fontSize: 11, letterSpacing: 1.4, marginBottom: 10 },
  heroTitle: { fontSize: 40, lineHeight: 43, fontWeight: "900", color: C.ink, letterSpacing: -1.5 },
  heroSub: { fontSize: 16, lineHeight: 23, color: C.muted, marginTop: 12, marginBottom: 22 },
  showcase: { borderRadius: 28, overflow: "hidden", backgroundColor: "#F7E3C2", shadowColor: C.ink, shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.14, shadowRadius: 26 },
  showcaseInfo: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, paddingHorizontal: 4 },
  dots: { flexDirection: "row", gap: 5, justifyContent: "center", marginTop: 14 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "rgba(14,19,22,0.25)" },
  dotOn: { width: 22, backgroundColor: C.ink },
  trust: { flexDirection: "row", justifyContent: "center", gap: 18, marginTop: 18 },
  trustText: { color: C.muted, fontSize: 13, fontWeight: "600" },
  sectionEyebrow: { color: C.tealDark, fontWeight: "800", fontSize: 11, letterSpacing: 1.4, marginTop: 26, paddingHorizontal: 20 },
  sectionTitle: { fontSize: 26, fontWeight: "900", color: C.ink, letterSpacing: -0.8, paddingHorizontal: 20, marginTop: 4 },
  tile: { overflow: "hidden" },
  ribbon: { position: "absolute", top: 10, left: 10, backgroundColor: C.white, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, fontSize: 11, fontWeight: "800", overflow: "hidden", color: C.ink },
  plus: { position: "absolute", right: 10, bottom: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" },
  plusText: { color: C.cream, fontSize: 22, fontWeight: "700", marginTop: -2 },
  mrp: { fontSize: 12, color: C.muted, textDecorationLine: "line-through" },
  off: { fontSize: 12, color: C.tealDark, fontWeight: "800" },
  promo: { margin: 16, marginTop: 28, padding: 22, backgroundColor: C.ink, borderColor: C.ink },
  promoEyebrow: { color: C.yellow, fontWeight: "900", fontSize: 12, letterSpacing: 1.5 },
  promoTitle: { color: C.white, fontWeight: "900", fontSize: 22, marginVertical: 8 },
  promoBtn: { alignSelf: "flex-start", backgroundColor: C.white, borderRadius: 999, paddingVertical: 11, paddingHorizontal: 18 },
  toast: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "rgba(14,19,22,0.95)", borderRadius: 20, padding: 10, shadowColor: C.ink, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.25, shadowRadius: 24 },
  toastImg: { width: 46, height: 46, borderRadius: 10 },
  toastBtn: { backgroundColor: C.white, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  tileBody: { padding: 10, gap: 3 },
  tag: { fontSize: 11, fontWeight: "800", color: C.tealDark, letterSpacing: 0.8, textTransform: "uppercase" },
  tileName: { fontSize: 14, fontWeight: "700", color: C.ink, minHeight: 36 },
  tilePrice: { fontSize: 16, fontWeight: "900", color: C.ink },
  pdpName: { fontSize: 28, fontWeight: "900", color: C.ink, letterSpacing: -0.8, marginTop: 4 },
  pdpPrice: { fontSize: 24, fontWeight: "900", color: C.ink, marginTop: 6 },
  muted: { color: C.muted, fontSize: 14, fontWeight: "500" },
  lead: { fontSize: 16, color: C.muted, lineHeight: 23, marginTop: 10 },
  label: { fontSize: 15, fontWeight: "800", color: C.ink, marginTop: 22, marginBottom: 10 },
  size: { width: 56, height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", backgroundColor: C.white },
  sizeOn: { backgroundColor: C.ink, borderColor: C.ink },
  sizeText: { fontWeight: "800", fontSize: 16, color: C.ink },
  stepper: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: C.white },
  stepSign: { fontSize: 20, fontWeight: "700" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: C.cream, borderTopWidth: 1, borderColor: C.line },
  btn: { backgroundColor: C.ink, borderRadius: 999, paddingVertical: 16, paddingHorizontal: 22, alignItems: "center", shadowColor: C.ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 14 },
  btnText: { color: C.white, fontWeight: "800", fontSize: 16 },
  pad: { padding: 16 },
  cardTitle: { fontSize: 19, fontWeight: "900", color: C.ink, marginBottom: 8 },
  bagLine: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line, borderStyle: "dashed" },
  bagImg: { width: 54, height: 54, borderRadius: 10, borderWidth: 1, borderColor: C.line },
  bagName: { fontWeight: "700", fontSize: 15, color: C.ink },
  miniBtn: { backgroundColor: C.paper, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  miniText: { fontSize: 13, fontWeight: "700", color: C.muted },
  inputError: { borderColor: C.red, backgroundColor: "#FFF7F7" },
  fieldError: { color: C.red, fontSize: 13, fontWeight: "600", marginTop: 6 },
  fieldLabel: { fontWeight: "700", fontSize: 13, marginBottom: 6, color: C.ink },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, backgroundColor: C.cream, color: C.ink },
  rowText: { fontSize: 15, color: C.ink },
  bigRow: { fontSize: 21, fontWeight: "900", color: C.ink },
  divider: { height: 1, backgroundColor: C.line, marginVertical: 8 },
  nudge: { color: C.tealDark, fontWeight: "700", fontSize: 13 },
  note: { backgroundColor: C.amberSoft, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 14, color: C.ink, overflow: "hidden" },
  errorText: { textAlign: "center", color: C.ink, marginBottom: 16, fontSize: 15 },
  bigTitle: { fontSize: 26, fontWeight: "900", color: C.ink, marginBottom: 6 },
  bigBadge: { width: 74, height: 74, borderRadius: 37, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  statusPill: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, fontWeight: "900", fontSize: 12, letterSpacing: 0.6, overflow: "hidden" },
  statusTitle: { fontSize: 24, fontWeight: "900", color: C.ink, textAlign: "center", marginVertical: 10 },
  steps: { flexDirection: "row", marginVertical: 18, alignSelf: "stretch" },
  stepDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 12, fontWeight: "700", marginTop: 6, color: C.ink },
  mono: { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 12, color: C.muted },
});
