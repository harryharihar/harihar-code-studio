import { Ionicons } from "@expo/vector-icons";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { post } from "@/api/client";
import { useChat } from "@/store/chat";
import { C, money, num } from "@/theme";
import type { Msg } from "@/types";

type Split = { total: number; pieces: { text: string; count: number }[] };
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

// One easy card: an icon, a title, and what it means.
function Box({ icon, color, title, children }: { icon: any; color: string; title: string; children: ReactNode }) {
  return (
    <View style={s.box}>
      <View style={s.boxH}><View style={[s.boxI, { backgroundColor: color + "26" }]}><Ionicons name={icon} size={17} color={color} /></View><Text style={s.boxT}>{title}</Text></View>
      {children}
    </View>
  );
}

// The words cut into pieces (tokens), each piece its own chip.
function Pieces({ split, limit }: { split: Split; limit: number }) {
  const shown = split.pieces.slice(0, limit), more = split.pieces.length - shown.length;
  return (
    <View style={s.chips}>
      {shown.map((p, i) => {
        const t = p.text.replace(/\n/g, "↵").trim() || "␣";
        return <View key={i} style={[s.chip, i % 2 ? s.chipB : s.chipA]}><Text style={[s.chipT, { color: i % 2 ? "#CBC4FF" : C.brandLight }]}>{t}</Text></View>;
      })}
      {more > 0 ? <View style={[s.chip, { backgroundColor: C.card2 }]}><Text style={[s.chipT, { color: C.sub }]}>+{more} more</Text></View> : null}
    </View>
  );
}

// What happened behind one answer, in plain words.
export function InfoSheet({ m, onClose }: { m: Msg | null; onClose: () => void }) {
  const bottom = useSafeAreaInsets().bottom;
  const messages = useChat((s) => s.messages);
  const question = m ? [...messages].reverse().find((x) => x.role === "user" && x.createdAt <= m.createdAt) : null;
  const [split, setSplit] = useState<{ q: Split | null; a: Split | null; err?: boolean }>({ q: null, a: null });
  const [showAnswer, setShowAnswer] = useState(false);
  useEffect(() => {
    setSplit({ q: null, a: null }); setShowAnswer(false);
    if (!m) return;
    let live = true;
    const ask = (t?: string) => (t ? post("/tokens", { text: t.slice(0, 1500) }) : Promise.resolve(null));
    Promise.all([ask(question?.text), ask(m.text)]).then(([q, a]) => live && setSplit({ q, a })).catch(() => live && setSplit({ q: null, a: null, err: true }));
    return () => { live = false; };
  }, [m?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const u = m?.meta.usage, meta = m?.meta;
  const first = meta?.firstMs ?? null, total = meta?.ms ?? null;
  const yours = split.q?.total ?? 0, extra = u ? Math.max(0, u.input - yours) : 0;
  const ctx = meta?.context ?? 0;
  return (
    <Modal visible={Boolean(m)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.dim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: bottom + 18 }]}>
        <View style={s.grab} />
        <View style={s.top}>
          <Text style={s.h}>How this answer was made</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={s.x}><Ionicons name="close" size={18} color={C.sub} /></Pressable>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 6 }}>

          {meta?.spans?.length ? (
            <Box icon="git-network-outline" color={C.brandLight} title="Trace · every stop on the way">
              <Text style={s.p}>Each stop wrote down how long it took. The team sees this same trace in the Control Room.</Text>
              {meta.spans.map((sp, i) => {
                const all = Math.max(1, total ?? meta.spans!.reduce((a, b) => Math.max(a, b.start + b.ms), 1)), col = sp.status === "ok" ? C.green : sp.status === "hit" ? "#5B9DFF" : sp.status === "skip" ? C.faint : C.red;
                return (
                  <View key={i} style={{ gap: 3 }}>
                    <View style={s.spRow}><Text numberOfLines={1} style={[s.spN, sp.name.startsWith("  ") && { color: C.sub, fontWeight: "600", paddingLeft: 10 }]}>{sp.name.trim()}</Text><Text style={s.spMs}>{sp.ms >= 1000 ? sec(sp.ms) : `${sp.ms} ms`}</Text></View>
                    <View style={s.spTrack}><View style={{ marginLeft: `${(sp.start / all) * 100}%`, width: `${Math.max(1.5, (sp.ms / all) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: col }} /></View>
                    {sp.note ? <Text style={s.spNote}>{sp.note}</Text> : null}
                  </View>
                );
              })}
              <Text style={s.small}>Trace {meta.traceId} · prompt {meta.promptVersion}{meta.provider ? ` · ${meta.provider}` : ""}</Text>
            </Box>
          ) : null}


          {meta?.cached ? (
            <Box icon="flash" color={C.green} title="Saved answer, free">
              <Text style={s.p}>Someone asked this exact question before. The app gave the saved answer, so the AI did no work: <Text style={s.b}>0 pieces, ₹0.</Text></Text>
            </Box>
          ) : null}

          {total != null ? (
            <Box icon="timer-outline" color={C.orange} title="Speed">
              <Text style={s.p}>Started writing in <Text style={s.b}>{first != null ? sec(first) : "—"}</Text>, finished in <Text style={s.b}>{sec(total)}</Text>.</Text>
              {first != null && total > 0 ? (
                <>
                  <View style={s.bar}>
                    <View style={[s.seg, { flex: Math.max(first, total * 0.04), backgroundColor: C.orange }]} />
                    <View style={[s.seg, { flex: Math.max(0, total - first), backgroundColor: C.green }]} />
                  </View>
                  <View style={s.legend}>
                    <View style={s.lg}><View style={[s.dot, { backgroundColor: C.orange }]} /><Text style={s.lgT}>Thinking {sec(first)}</Text></View>
                    <View style={s.lg}><View style={[s.dot, { backgroundColor: C.green }]} /><Text style={s.lgT}>Writing word by word {sec(Math.max(0, total - first))}</Text></View>
                  </View>
                </>
              ) : null}
            </Box>
          ) : null}

          {u && !meta?.cached ? (
            <Box icon="cube-outline" color={C.brandLight} title="Work done by the AI">
              <Text style={s.p}>The AI reads and writes in small word-pieces called <Text style={s.b}>tokens</Text>. You pay for every piece.</Text>
              <View style={s.nums}>
                <View style={s.num}><Ionicons name="eye-outline" size={16} color={C.sub} /><Text style={s.numN}>{num(u.input)}</Text><Text style={s.numL}>pieces it read</Text></View>
                <View style={s.num}><Ionicons name="create-outline" size={16} color={C.sub} /><Text style={s.numN}>{num(u.output)}</Text><Text style={s.numL}>pieces it wrote</Text></View>
              </View>
              {split.q && u.input > 0 ? (
                <>
                  <View style={s.bar}>
                    <View style={[s.seg, { flex: Math.max(yours, u.input * 0.03), backgroundColor: C.brand }]} />
                    <View style={[s.seg, { flex: extra, backgroundColor: C.violet }]} />
                  </View>
                  <View style={s.legend}>
                    <View style={s.lg}><View style={[s.dot, { backgroundColor: C.brand }]} /><Text style={s.lgT}>Your message · {num(yours)}</Text></View>
                    <View style={s.lg}><View style={[s.dot, { backgroundColor: C.violet }]} /><Text style={s.lgT}>App's instructions{ctx ? " + earlier chat" : ""} · {num(extra)}</Text></View>
                  </View>
                </>
              ) : null}
              {money(u) ? <View style={s.cost}><Text style={s.costL}>Cost of this answer</Text><Text style={s.costV}>{money(u)}</Text></View> : null}
            </Box>
          ) : null}

          <Box icon="albums-outline" color={C.violet} title="Memory">
            <Text style={s.p}>{ctx === 0 ? "This was the first message, so there was nothing earlier to send." : <>The AI forgets everything, so the app sent your last <Text style={s.b}>{ctx} message{ctx > 1 ? "s" : ""}</Text>{meta?.summary ? " and a short summary" : ""} again with this question.</>}</Text>
          </Box>

          <Box icon="cut-outline" color={C.green} title="How your words are cut">
            {split.err ? <Text style={s.p}>Connect to the internet to see this.</Text>
              : !split.q && !split.a ? <ActivityIndicator color={C.brandLight} style={{ alignSelf: "flex-start" }} />
              : <>
                  {split.q ? <><Text style={s.small}>Your message = {num(split.q.total)} pieces</Text><Pieces split={split.q} limit={80} /></> : null}
                  {split.a ? (showAnswer
                    ? <><Text style={[s.small, { marginTop: 6 }]}>The answer = {num(split.a.total)} pieces</Text><Pieces split={split.a} limit={60} /></>
                    : <Pressable accessibilityRole="button" onPress={() => setShowAnswer(true)} style={s.more}><Text style={s.moreT}>Show the answer's pieces</Text><Ionicons name="chevron-down" size={15} color={C.brandLight} /></Pressable>) : null}
                </>}
          </Box>

          {meta?.model ? <Text style={s.foot}>AI model: {meta.model}</Text> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  dim: { flex: 1, backgroundColor: "rgba(0,0,0,.6)" },
  sheet: { backgroundColor: "#0C0E17", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 16, paddingTop: 10, maxHeight: "86%", borderWidth: 1, borderColor: C.line },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.18)", alignSelf: "center", marginBottom: 12 },
  top: { flexDirection: "row", alignItems: "center", marginBottom: 12, paddingHorizontal: 4 }, h: { flex: 1, fontSize: 20, fontWeight: "800", color: C.ink, letterSpacing: -0.3 },
  x: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.card2, alignItems: "center", justifyContent: "center" },
  box: { backgroundColor: C.card, borderRadius: 20, padding: 15, gap: 11, borderWidth: 1, borderColor: C.line },
  boxH: { flexDirection: "row", alignItems: "center", gap: 10 }, boxI: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" }, boxT: { fontSize: 16, fontWeight: "800", color: C.ink },
  p: { fontSize: 15, lineHeight: 22, color: C.sub }, b: { color: C.ink, fontWeight: "700" }, small: { fontSize: 13, fontWeight: "700", color: C.sub },
  bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", gap: 2 }, seg: { height: 10, borderRadius: 5 },
  legend: { gap: 6 }, lg: { flexDirection: "row", alignItems: "center", gap: 8 }, dot: { width: 9, height: 9, borderRadius: 5 }, lgT: { fontSize: 13.5, color: C.sub },
  nums: { flexDirection: "row", gap: 10 }, num: { flex: 1, backgroundColor: C.card2, borderRadius: 16, padding: 12, gap: 2 },
  numN: { fontSize: 26, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"], marginTop: 4 }, numL: { fontSize: 13, color: C.sub },
  cost: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 10, borderTopWidth: 1, borderColor: C.line }, costL: { fontSize: 14.5, color: C.sub }, costV: { fontSize: 16, fontWeight: "800", color: C.green },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 5 }, chip: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, borderWidth: 1 },
  chipA: { backgroundColor: "rgba(255,122,61,0.12)", borderColor: "rgba(255,122,61,0.3)" }, chipB: { backgroundColor: "rgba(123,108,255,0.12)", borderColor: "rgba(123,108,255,0.3)" },
  chipT: { fontSize: 14, fontWeight: "600" },
  more: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 }, moreT: { color: C.brandLight, fontWeight: "700", fontSize: 14 },
  foot: { fontSize: 12.5, color: C.faint, textAlign: "center", marginTop: 4 },
  spRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 }, spN: { flex: 1, fontSize: 13.5, fontWeight: "700", color: C.ink }, spMs: { fontSize: 12.5, color: C.sub, fontVariant: ["tabular-nums"] },
  spTrack: { height: 6, borderRadius: 3, backgroundColor: C.card2, overflow: "hidden" }, spNote: { fontSize: 12, color: C.faint },
});
