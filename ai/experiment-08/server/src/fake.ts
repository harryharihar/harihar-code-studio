import type { Item, LLM, Usage } from "./llm";
import { roughTokens } from "./usage";

// Practice mode: a scripted AI for tests and for recording without a key. It never calls OpenAI.
// It streams word by word and, like the real one, only "remembers" what the app sends it.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PLAN = `Kal maa ka birthday hai aur budget ₹500 hai, toh yeh plan dekhiye:
• Haath se likhi ek chitthi · ₹0
• Purani family photos ka chhota album · ₹150
• Unke pasandeeda phool · ₹100
• Ghar par unka pasandeeda naashta · ₹200
Total ₹450, aur ₹50 bach bhi jaayenge.`;
const POEM = `Subah ki pehli dhoop ho tum, ghar ki thandi chhaon ho tum,
Har mushkil mein haath pakad lo, aisi meethi baat ho tum.
Tumse hi to ghar ghar lagta, tumse hi har tyohaar,
Janamdin mubarak ho maa, tumhe dher saara pyaar.`;
const DAY = `Maa ke birthday ka poora din:
• Subah 7 baje: sab milkar wish karein aur chitthi dein.
• Subah 9 baje: ghar par unka pasandeeda naashta.
• Dopahar 1 baje: purani photos dekhte hue saath mein khana.
• Shaam 5 baje: phool aur ek chhota sa surprise.
• Raat 8 baje: poori family ke saath video call aur kheer.
Kul kharcha ₹450 ke andar rahega.`;

const PY_PLAN = `3 din mein Python basics ka plan:
• Din 1 · Variables, data types aur print · 2 ghante
• Din 2 · if-else, loops aur lists · 2 ghante
• Din 3 · Functions aur ek chhota project, jaise to-do list · 3 ghante
Har din aakhri 30 minute khud code likhkar practice kijiye.`;
const PY_PRACTICE = `Din 1 ke liye 3 practice sawaal:
1. Apna naam aur umar variables mein rakhkar print kijiye.
2. Do numbers ka jod, ghata aur guna print kijiye.
3. Ek word ki length nikaliye aur use ulta karke print kijiye.`;

function answer(input: Item[]): { text: string; slow?: boolean } {
  const q = input.at(-1)?.content.toLowerCase() ?? "";
  const earlier = input.slice(0, -1).map((m) => m.content.toLowerCase()).join(" ");
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  if (has("practice", "sawaal")) return earlier.includes("python")
    ? { text: PY_PRACTICE, slow: true }
    : { text: "Kis topic ke practice sawaal chahiye? Thoda bataiye, toh main sahi sawaal dunga." };
  if (has("python") && has("plan", "seekh", "din mein")) return { text: PY_PLAN, slow: true };
  if (has("packing", "trip")) return { text: "Weekend trip ki packing list:\n• 2 jodi kapde aur ek jacket\n• Charger, power bank aur earphones\n• ID card aur thode cash\n• Paani ki bottle aur chhoti medicine kit" };
  if (has("list")) return { text: "Python mein list ek dabba hai, jisme aap kai cheezein ek saath aur ek order mein rakh sakte ho, jaise [10, 20, 30]." };
  if (has("kavita", "poem")) return { text: POEM, slow: true };
  if (has("meetha", "cake")) return earlier.includes("maa")
    ? { text: "Toh maa ke liye cake ki jagah kuch namkeen lijiye, jaise dhokla, samosa ya unki pasand ki kachori. Yeh ₹100 ke andar aa jaayega." }
    : { text: "Aap kiske liye pooch rahe hain? Thoda bataiye, toh main sahi idea dunga." };
  if (has("subah se shaam", "poore din", "pura din", "poora din", "din ka plan")) return { text: DAY, slow: true };
  if (has("birthday", "janamdin")) return { text: PLAN };
  if (has("kitne ke", "kitne mein", "price")) return { text: "Ek chhota guldasta lagbhag ₹100 ka padega." };
  if (has("phool", "flower")) return { text: "Phool aapke paas ki phoolon ki dukaan ya mandir ke bahar sabse sasta milte hain. Ek chhota guldasta ₹80 se ₹120 mein mil jaata hai." };
  if (has("gift", "tohfa")) return { text: "₹500 mein maa ke liye ek photo frame lijiye, jisme aapki aur unki purani photo ho. Lagbhag ₹250 ka padega." };
  if (/^(hi|hello|namaste|hey)\b/.test(q.trim())) return { text: "Namaste! Batayiye, main aapki kya madad karoon?" };
  return { text: "Main aapki madad ke liye yahan hoon. Thoda aur bataiye, toh main sahi jawaab dunga." };
}

export function fakeLLM(delay = 70): LLM {
  const use = (input: unknown, out: string): Usage => ({ input: roughTokens(JSON.stringify(input)), cached: 0, output: roughTokens(out) });
  return {
    fake: true,
    model: "practice mode",
    async stream({ instructions, input, signal, onText }) {
      await sleep(delay * 6); // "thinking" before the first word
      if (instructions.startsWith("Summarize")) {
        const all = JSON.stringify(input).toLowerCase();
        const text = all.includes("python") ? "User 3 din mein Python basics seekh raha hai. Din 1 ka plan aur practice sawaal diye ja chuke hain." : "Maa ka birthday kal hai, budget ₹500. Unko meetha pasand nahi.";
        return { text, usage: use(input, "summary") };
      }
      const a = answer(input);
      let text = "";
      for (const w of a.text.split(/(?<=\s)/)) {
        if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        await sleep(a.slow ? delay * 2 : delay);
        text += w; onText?.(w);
      }
      return { text, usage: use([instructions, input], text) };
    },
  };
}
