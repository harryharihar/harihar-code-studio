// "Midnight Ember": deep navy-black, the HCS orange as the main colour, green for good news.
export const C = {
  bg: "#080A12", bg2: "#06070C", card: "rgba(255,255,255,0.055)", card2: "rgba(255,255,255,0.09)", line: "rgba(255,255,255,0.09)",
  ink: "#F6F2EA", sub: "#A2A7B8", faint: "#636A80",
  brand: "#FF7A3D", brandLight: "#FFB27F", brandSoft: "rgba(255,122,61,0.16)",
  orange: "#FFB23F", orangeSoft: "rgba(255,178,63,0.16)", red: "#FF5C6C", redSoft: "rgba(255,92,108,0.16)", green: "#3DDC97", greenSoft: "rgba(61,220,151,0.14)",
  violet: "#7B6CFF", cream: "#F6F2EA",
};
export const G = {
  brand: ["#FF9A4D", "#F2552E"] as const,             // user bubble, send button, active tab
  hero: ["rgba(255,122,61,0.22)", "rgba(123,108,255,0.10)", "rgba(255,255,255,0.03)"] as const,
  orb: ["#FFD08A", "#FF7A3D", "#E2366B", "#7B6CFF"] as const,
  sky: ["#0D1222", "#080A12", "#06070C"] as const,     // page background
};
export const num = (n: number) => n.toLocaleString("en-IN");
export const money = (u: { inr?: number | null; usd?: number | null } | undefined) => {
  if (u?.inr != null) return u.inr < 0.01 ? "under 1 paisa" : `₹${u.inr.toFixed(2)}`;
  if (u?.usd != null) return u.usd < 0.0001 ? "under $0.0001" : `$${u.usd.toFixed(4)}`;
  return null;
};
