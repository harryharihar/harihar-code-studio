import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { get, open } from "@/api/client";
import { useChat } from "@/store/chat";
import { C, money, num } from "@/theme";

import { Card, Header } from "@/ui/bits";

type St = { env: string; promptVersion: string; primary: string; backup: string; retentionDays: number };
type U = { retentionDays?: number; answers: number; saved: number; stopped: number; input: number; output: number; usd: number | null; inr: number | null; first_ms: number | null; today: number; perDay: number; spentToday: { usd: number | null; inr: number | null }; model: string; practice: boolean };

// Profile: today's budget and the full picture of what the app used.
export default function Profile() {
  const online = useChat((s) => s.online), wipe = useChat((s) => s.wipe), say = useChat((s) => s.say);
  const [d, setD] = useState<U | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [st, setSt] = useState<St | null>(null);
  const load = useCallback(() => {
    setBusy(true);
    open("/status").then(setSt).catch(() => setSt(null));
    get("/usage").then((x) => { setD(x); setErr(""); }).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  }, []);
  const askWipe = () => Alert.alert("Delete my data?", "Your chats, usage and feedback are removed from our server and from this phone. This cannot be undone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => { const ok = await wipe(); say(ok ? null : "Couldn't delete right now. Please try again."); if (ok) load(); } },
  ]);
  const scroll = useRef<any>(null), demoScroll = useChat((s) => s.demoScroll); // dev-only demo remote
  useEffect(() => { if (demoScroll && d) { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 300); useChat.setState({ demoScroll: false }); } }, [demoScroll, d]);
  const dot = (state?: string) => (state === "closed" ? C.green : state === "open" ? C.red : C.orange);
  useFocusEffect(load);
  const pct = d ? Math.min(100, (d.today / Math.max(1, d.perDay)) * 100) : 0;
  const tile = (icon: any, color: string, n: string, l: string) => (
    <View style={s.tile}><Ionicons name={icon} size={18} color={color} /><Text style={s.tileN}>{n}</Text><Text style={s.tileL}>{l}</Text></View>
  );
  return (
    <View style={{ flex: 1 }}>
      <Header title="Profile" sub={d ? (d.practice ? "Practice mode" : d.model) : "AI Assistant"} />
      <ScrollView ref={scroll} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ padding: 18, gap: 16 }} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={C.brandLight} />}>
        {!d ? <Text style={s.sub}>{err || (online ? "Loading…" : "Connect to the internet to see your usage.")}</Text> : <>
          <Card style={{ gap: 10 }}>
            <View style={s.row}><Text style={s.h}>Today's budget</Text><Text style={s.sub}>resets at midnight</Text></View>
            <Text style={s.big}>{money(d.spentToday) ?? `${num(d.today)} tokens`}</Text>
            <View style={s.track}><View style={[s.fill, { width: `${Math.max(d.today ? 1.5 : 0, pct)}%` }, pct > 85 && { backgroundColor: C.red }]} /></View>
            <Text style={s.sub}>{num(d.today)} of {num(d.perDay)} tokens used · {num(Math.max(0, d.perDay - d.today))} left</Text>
          </Card>
          <View style={s.tiles}>
            {tile("chatbubble", C.brand, num(d.answers), "AI answers")}
            {tile("flash", C.green, num(d.saved), "Saved answers")}
            {tile("stop-circle", C.sub, num(d.stopped), "Stopped")}
          </View>
          <Card style={{ gap: 12 }}>
            <Text style={s.h}>All time</Text>
            <View style={s.row}><Text style={s.k}>Tokens sent ↑</Text><Text style={s.v}>{num(d.input)}</Text></View>
            <View style={s.row}><Text style={s.k}>Tokens written ↓</Text><Text style={s.v}>{num(d.output)}</Text></View>
            {money(d) ? <View style={s.row}><Text style={s.k}>Total cost</Text><Text style={s.v}>{money(d)}</Text></View> : null}
            {d.first_ms != null ? <View style={s.row}><Text style={s.k}>First word, on average</Text><Text style={s.v}>{(d.first_ms / 1000).toFixed(2)} s</Text></View> : null}
          </Card>
          {st ? (
            <Card style={{ gap: 10 }}>
              <View style={s.row}><Text style={s.h}>System status</Text><Text style={[s.sub, { textTransform: "uppercase", letterSpacing: 1 }]}>{st.env}</Text></View>
              <View style={s.row}><Text style={s.k}>Main AI</Text><View style={s.st}><View style={[s.sd, { backgroundColor: dot(st.primary) }]} /><Text style={s.v}>{st.primary === "closed" ? "Healthy" : st.primary === "open" ? "Resting · backup on" : "Recovering"}</Text></View></View>
              <View style={s.row}><Text style={s.k}>Backup AI</Text><View style={s.st}><View style={[s.sd, { backgroundColor: dot(st.backup) }]} /><Text style={s.v}>{st.backup === "closed" ? "Ready" : "Resting"}</Text></View></View>
              <View style={s.row}><Text style={s.k}>Prompt version</Text><Text style={s.v}>{st.promptVersion}</Text></View>
            </Card>
          ) : null}
          <Card style={{ gap: 10 }}>
            <Text style={s.h}>Your privacy</Text>
            <Text style={s.p}>• Phone numbers, emails and card numbers are hidden before anything reaches the AI.{"\n"}• Chats are deleted from our server after {d.retentionDays ?? 30} days.{"\n"}• Our logs never store what you write.</Text>
            <Pressable accessibilityRole="button" onPress={askWipe} style={({ pressed }) => [s.wipe, pressed && { opacity: 0.7 }]}><Ionicons name="trash-outline" size={17} color={C.red} /><Text style={s.wipeT}>Delete my data</Text></Pressable>
          </Card>
          <Text style={s.note}>Your messages are saved on this phone first. The AI key stays on our server, never in the app.</Text>
        </>}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  h: { fontSize: 17, fontWeight: "800", color: C.ink }, sub: { fontSize: 13.5, color: C.sub }, big: { fontSize: 36, fontWeight: "800", color: C.brandLight, fontVariant: ["tabular-nums"] },
  track: { height: 10, borderRadius: 5, backgroundColor: C.card2, overflow: "hidden" }, fill: { height: 10, borderRadius: 5, backgroundColor: C.brand, shadowColor: C.brand, shadowOpacity: 0.8, shadowRadius: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, k: { fontSize: 15, color: C.sub }, v: { fontSize: 15.5, fontWeight: "700", color: C.ink, fontVariant: ["tabular-nums"] },
  tiles: { flexDirection: "row", gap: 10 }, tile: { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 4, borderWidth: 1, borderColor: C.line }, tileN: { fontSize: 24, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"] }, tileL: { fontSize: 12.5, color: C.sub },
  st: { flexDirection: "row", alignItems: "center", gap: 7 }, sd: { width: 8, height: 8, borderRadius: 4 }, p: { fontSize: 14, lineHeight: 22, color: C.sub },
  wipe: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, paddingVertical: 12, backgroundColor: C.redSoft, borderWidth: 1, borderColor: "rgba(255,92,108,0.35)" }, wipeT: { color: C.red, fontWeight: "800", fontSize: 15 },
  note: { fontSize: 13, color: C.faint, textAlign: "center", lineHeight: 19, paddingHorizontal: 10 },
});
