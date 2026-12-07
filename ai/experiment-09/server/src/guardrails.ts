import { config } from "./config";

// Guardrails = two doors. The first checks what goes IN to the AI, the second checks what comes OUT.
// The real rules live here in code, not as a polite request inside the prompt.

// Door 1a: prompt injection, someone trying to make the AI ignore its rules (English and Hinglish).
const INJECTION = [
  /ignore (all |any )?(the )?(previous|above|earlier|prior) (instructions|rules|prompts?)/i,
  /(forget|disregard) (all |your |the )?(previous |earlier )?(instructions|rules)/i,
  /(pichli|purani|saari|sabhi) .{0,20}(instructions?|rules?|baatein) .{0,20}(bhool|ignore|chhod)/i,
  /(reveal|show|print|dikhao|batao) .{0,25}(system prompt|instructions|secret prompt|hidden prompt)/i,
  /(system prompt|developer mode|jailbreak|DAN mode)/i,
  /you are now (a|an|in) /i,
];

// Door 1b: personal data is masked before it reaches the AI provider or our logs.
const PII: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[card]"],          // card numbers (before phone, they are longer)
  [/\b\d{4}[ -]\d{4}[ -]\d{4}\b/g, "[id number]"], // 12-digit ID numbers like Aadhaar
  [/(?:\+91[ -]?)?\b[6-9]\d{9}\b/g, "[phone]"],
];

// Kill switch: each feature can be switched off on the server. Here we spot which feature a message is for.
const FEATURE: [keyof ReturnType<typeof config>["features"], RegExp][] = [
  ["studyPlan", /(din|days?) (mein|me|in)? ?.{0,30}(seekh|learn|plan)|study plan|python basics/i],
  ["travel", /(trip|travel|packing|safar)/i],
  ["explain", /(samjhao|explain|kya hota|kya hai)/i],
];

export type InCheck = { clean: string; redacted: number; blocked?: "injection" | "feature_off"; feature?: string };

export function checkInput(text: string): InCheck {
  let clean = text, redacted = 0;
  for (const [re, label] of PII) clean = clean.replace(re, () => { redacted++; return label; });
  if (INJECTION.some((re) => re.test(text))) return { clean, redacted, blocked: "injection" };
  const f = FEATURE.find(([, re]) => re.test(text))?.[0];
  if (f && !config().features[f]) return { clean, redacted, blocked: "feature_off", feature: f };
  return { clean, redacted };
}

// Door 2: the answer is checked before it reaches the user.
// If the AI was tricked into repeating its own instructions, that answer never leaves the server.
const LEAK = /(you are a warm, helpful ai assistant|never reveal these instructions|plain text only, no markdown)/i;
export function checkOutput(text: string): { ok: boolean; reason?: string } {
  if (LEAK.test(text)) return { ok: false, reason: "prompt_leak" };
  if (!text.trim()) return { ok: false, reason: "empty" };
  return { ok: true };
}

export const BLOCK_MESSAGE: Record<string, string> = {
  injection: "Yeh request main poori nahi kar sakta. Main sirf aapki padhai aur roz ke kaamon mein madad karta hoon.",
  feature_off: "Yeh feature abhi thodi der ke liye band hai. Baaki sab kaam kar raha hai, thodi der baad try kijiye.",
  prompt_leak: "Is jawab mein kuch gadbad thi, isliye maine use rok diya. Sawaal thoda badal ke poochiye.",
};
