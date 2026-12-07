import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useChat } from "@/store/chat";
import { C } from "@/theme";
import type { Msg } from "@/types";
import { Header, IconBtn } from "@/ui/bits";
import { LogoMark } from "@/ui/Backdrop";
import { Composer } from "@/ui/Composer";
import { Message } from "@/ui/Message";
import { Orb } from "@/ui/Orb";
import { InfoSheet } from "@/ui/Sheet";

const IDEAS: [any, string][] = [
  ["code-slash-outline", "3 din mein Python basics seekhne ka plan do"],
  ["list-outline", "Python list ek line mein samjhao"],
  ["airplane-outline", "Weekend trip ke liye packing list banao"],
];

// The live line while the AI works: thinking or writing, and for how long.
function Working() {
  const messages = useChat((s) => s.messages), startedAt = useChat((s) => s.startedAt);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t); }, []);
  const m = messages.findLast((x) => x.role === "assistant" && x.status === "streaming");
  if (m?.meta.reconnecting) return null;
  return <View style={s.work}><View style={s.dot} /><Text style={s.workT}>{m?.text ? "Writing" : "Thinking"}… {(Math.max(0, now - startedAt) / 1000).toFixed(1)}s</Text></View>;
}

function Empty() {
  const send = useChat((s) => s.send);
  return (
    <View style={s.empty}>
      <Orb />
      <Text style={s.hi}>How can I help{"\n"}you today?</Text>
      <Text style={s.hiS}>Ask anything. It works even without internet.</Text>
      <View style={s.ideas}>
        {IDEAS.map(([icon, t], i) => (
          <Animated.View key={t} entering={FadeInDown.delay(150 + i * 90)}>
            <Pressable accessibilityRole="button" onPress={() => send(t)} style={({ pressed }) => [s.idea, pressed && { opacity: 0.7 }]}>
              <View style={s.ideaI}><Ionicons name={icon} size={16} color={C.brandLight} /></View><Text style={s.ideaT}>{t}</Text><Ionicons name="arrow-up-outline" size={16} color={C.faint} style={{ transform: [{ rotate: "45deg" }] }} />
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

export default function ChatScreen() {
  const { messages, busy, online, conversations, current, newChat } = useChat();
  const [info, setInfo] = useState<Msg | null>(null);
  const demoInfo = useChat((s) => s.demoInfo); // dev-only demo remote can open / close the answer details
  useEffect(() => {
    if (!demoInfo) return;
    setInfo(demoInfo === "close" ? null : messages.find((m) => m.id === demoInfo) ?? null);
    useChat.setState({ demoInfo: null });
  }, [demoInfo]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = conversations.find((c) => c.id === current)?.title ?? "New chat";
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <LogoMark />
      <Header title={title} sub={online ? "AI Assistant · online" : "Offline · messages are saved on this phone"} live={online} right={<IconBtn name="create-outline" label="New chat" onPress={newChat} color={C.ink} style={s.newBtn} />} />
      {messages.length ? (
        <FlatList data={[...messages].reverse()} inverted keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16, paddingTop: 12 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <Message m={item} onInfo={setInfo} />}
          ListHeaderComponent={busy && busy === current ? <Working /> : undefined} />
      ) : <Empty />}
      <Composer />
      <InfoSheet m={info} onClose={() => setInfo(null)} />
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  newBtn: { backgroundColor: C.card2, width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: C.line },
  work: { flexDirection: "row", alignItems: "center", gap: 9, paddingBottom: 6 }, dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.orange }, workT: { fontSize: 14, color: C.sub, fontVariant: ["tabular-nums"] },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22 },
  hi: { fontSize: 30, fontWeight: "800", color: C.ink, textAlign: "center", letterSpacing: -0.8, lineHeight: 36, marginTop: 0 }, hiS: { fontSize: 15, color: C.sub, marginTop: 8 },
  ideas: { gap: 10, marginTop: 28, alignSelf: "stretch" },
  idea: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.card, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 11, borderWidth: 1, borderColor: C.line },
  ideaI: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.brandSoft, alignItems: "center", justifyContent: "center" },
  ideaT: { color: C.ink, fontSize: 15, flex: 1 },
});
