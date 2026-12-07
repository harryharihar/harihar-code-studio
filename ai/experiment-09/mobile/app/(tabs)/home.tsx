import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useChat } from "@/store/chat";
import { C, G } from "@/theme";


const logo = require("../../assets/images/hcs-logo.png");
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "Now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
// Each quick action belongs to a feature. The team can switch a feature off on the server (kill switch).
const QUICK: [any, string, string, "studyPlan" | "explain" | "travel"][] = [
  ["school", "Study plan", "3 din mein Python basics seekhne ka plan do", "studyPlan"],
  ["bulb", "Explain simply", "Python list ek line mein samjhao", "explain"],
  ["airplane", "Travel help", "Weekend trip ke liye packing list banao", "travel"],
];

export default function Home() {
  const router = useRouter(), top = useSafeAreaInsets().top;
  const { conversations, newChat, open, removeChat, send, busy, online, cfg } = useChat();
  const go = (id?: string) => { if (id) open(id); else newChat(); router.navigate("/"); };
  const ask = (t: string) => { newChat(); send(t); router.navigate("/"); };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ padding: 18, paddingTop: top + 12, paddingBottom: 30, gap: 22 }} showsVerticalScrollIndicator={false}>
        <View style={s.top}>
          <View style={s.logoRing}><Image source={logo} style={s.logo} /></View>
          <View style={{ flex: 1 }}><Text style={s.brand}>HCS Assistant</Text><Text style={s.by}>by Harihar Code Studio</Text></View>
          <View style={s.pill}><View style={[s.dot, { backgroundColor: online ? C.green : C.orange }]} /><Text style={s.pillT}>{online ? "Online" : "Offline"}</Text></View>
        </View>

        {cfg.banner ? (
          <Animated.View entering={FadeInDown} style={s.banner}><Ionicons name="megaphone" size={17} color={C.orange} /><Text style={s.bannerT}>{cfg.banner}</Text></Animated.View>
        ) : null}

        <Animated.View entering={FadeInDown.duration(350)}>
          <Text style={s.hello}>{hello()}</Text>
          <Text style={s.big}>What shall we{"\n"}<Text style={{ color: C.brandLight }}>work on</Text> today?</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(350)}>
          <Pressable accessibilityRole="button" accessibilityLabel="New chat" onPress={() => go()} style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
            <BlurView intensity={30} tint="dark" style={s.ask}>
              <Ionicons name="sparkles" size={18} color={C.brandLight} />
              <Text style={s.askT}>Ask anything…</Text>
              <View style={s.askGo}><LinearGradient colors={G.brand} style={StyleSheet.absoluteFill} /><Ionicons name="arrow-up" size={19} color="#fff" /></View>
            </BlurView>
          </Pressable>
        </Animated.View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 10 }}>
          {QUICK.map(([icon, title, prompt, feature], i) => {
            const on = cfg.features[feature];
            return (
              <Animated.View key={title} entering={FadeInDown.delay(140 + i * 60).duration(350)}>
                <Pressable accessibilityRole="button" disabled={!on} onPress={() => ask(prompt)} style={({ pressed }) => [s.quick, pressed && { opacity: 0.75 }, !on && { opacity: 0.45 }]}>
                  <View style={s.quickI}><Ionicons name={on ? icon : "pause"} size={18} color={on ? C.brandLight : C.orange} /></View>
                  <Text style={s.quickT}>{title}</Text>
                  <Text numberOfLines={2} style={s.quickS}>{on ? prompt : "Paused for a moment. Everything else works."}</Text>
                </Pressable>
              </Animated.View>
            );
          })}
        </ScrollView>

        <LinearGradient colors={G.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.promise}>
          {([["cloud-offline", "Works offline", "Messages wait, then send"], ["flash", "Answers live", "Word by word, stop anytime"], ["lock-closed", "Private key", "Never stored in the app"]] as const).map(([icon, t, d], i) => (
            <View key={t} style={[s.pRow, i > 0 && s.pSep]}>
              <Ionicons name={icon} size={18} color={i === 0 ? C.orange : i === 1 ? C.green : C.brandLight} />
              <Text style={s.pT}>{t}</Text><Text style={s.pD}>{d}</Text>
            </View>
          ))}
        </LinearGradient>

        <View style={{ gap: 12 }}>
          <View style={s.hRow}><Text style={s.h}>Recent</Text>{conversations.length ? <Pressable onPress={() => go()}><Text style={s.link}>+ New chat</Text></Pressable> : null}</View>
          {conversations.length ? <View style={s.list}>{conversations.map((c, i) => (
            <Pressable key={c.id} accessibilityRole="button" onPress={() => go(c.id)} onLongPress={() => Alert.alert("Delete this chat?", c.title, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => removeChat(c.id) }])} style={({ pressed }) => [s.row, i > 0 && s.sep, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={s.rowI}><Ionicons name={busy === c.id ? "ellipsis-horizontal" : "chatbubble-ellipses-outline"} size={16} color={C.brandLight} /></View>
              <Text numberOfLines={1} style={s.rt}>{c.title}</Text>
              <Text style={s.ra}>{busy === c.id ? "Writing…" : ago(c.updatedAt)}</Text>
              <Ionicons name="chevron-forward" size={16} color={C.faint} />
            </Pressable>))}</View>
            : <View style={s.none}><Ionicons name="chatbubbles-outline" size={26} color={C.faint} /><Text style={s.noneT}>Your chats will appear here.</Text></View>}
        </View>
      </ScrollView>
      <LinearGradient pointerEvents="none" colors={["#0B0E19", "rgba(11,14,25,0.85)", "rgba(11,14,25,0)"]} locations={[0, 0.6, 1]} style={[s.statusBlur, { height: top + 22 }]} />
    </View>
  );
}
const s = StyleSheet.create({
  statusBlur: { position: "absolute", top: 0, left: 0, right: 0 },
  banner: { flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: C.orangeSoft, borderRadius: 16, padding: 13, borderWidth: 1, borderColor: "rgba(255,178,63,0.35)" }, bannerT: { flex: 1, color: C.ink, fontSize: 14.5, fontWeight: "600" },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoRing: { width: 46, height: 46, borderRadius: 23, padding: 2, backgroundColor: C.brandSoft, borderWidth: 1, borderColor: "rgba(255,122,61,0.45)" }, logo: { flex: 1, borderRadius: 21 },
  brand: { fontSize: 17, fontWeight: "800", color: C.ink, letterSpacing: -0.2 }, by: { fontSize: 12.5, color: C.sub, marginTop: 1 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.card, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6, borderWidth: 1, borderColor: C.line }, dot: { width: 7, height: 7, borderRadius: 4 }, pillT: { color: C.ink, fontSize: 12.5, fontWeight: "700" },
  hello: { fontSize: 15, color: C.sub, fontWeight: "600" }, big: { fontSize: 34, fontWeight: "800", color: C.ink, letterSpacing: -1, lineHeight: 40, marginTop: 4 },
  ask: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 28, paddingLeft: 18, padding: 7, backgroundColor: C.card, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", overflow: "hidden" },
  askT: { flex: 1, color: C.faint, fontSize: 16.5 }, askGo: { width: 42, height: 42, borderRadius: 21, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  quick: { width: 150, backgroundColor: C.card, borderRadius: 22, padding: 14, gap: 5, borderWidth: 1, borderColor: C.line },
  quickI: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.brandSoft, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  quickT: { color: C.ink, fontWeight: "800", fontSize: 15 }, quickS: { color: C.sub, fontSize: 12.5, lineHeight: 17 },
  promise: { borderRadius: 24, paddingHorizontal: 16, borderWidth: 1, borderColor: C.line },
  pRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 }, pSep: { borderTopWidth: 1, borderColor: C.line },
  pT: { color: C.ink, fontWeight: "700", fontSize: 15 }, pD: { flex: 1, color: C.sub, fontSize: 12.5, textAlign: "right" },
  hRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, h: { fontSize: 19, fontWeight: "800", color: C.ink, letterSpacing: -0.3 }, link: { color: C.brandLight, fontWeight: "700", fontSize: 14 },
  list: { backgroundColor: C.card, borderRadius: 22, paddingHorizontal: 14, borderWidth: 1, borderColor: C.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58 }, sep: { borderTopWidth: 1, borderColor: C.line },
  rowI: { width: 32, height: 32, borderRadius: 11, backgroundColor: C.brandSoft, alignItems: "center", justifyContent: "center" },
  rt: { flex: 1, fontSize: 15.5, color: C.ink }, ra: { fontSize: 12.5, color: C.faint },
  none: { alignItems: "center", gap: 8, paddingVertical: 26, backgroundColor: C.card, borderRadius: 22, borderWidth: 1, borderColor: C.line }, noneT: { fontSize: 14.5, color: C.sub },
});
