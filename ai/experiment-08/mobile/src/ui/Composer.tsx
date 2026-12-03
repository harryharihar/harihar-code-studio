import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useChat } from "@/store/chat";
import { C, G } from "@/theme";

export function Composer() {
  const { send, stop, busy, current } = useChat();
  const [text, setText] = useState("");
  const working = busy !== null && busy === current;
  const ready = Boolean(text.trim());
  const go = () => { if (!ready) return; send(text); setText(""); };
  return (
    <View style={s.wrap}>
      <BlurView intensity={40} tint="dark" style={s.box}>
        <TextInput value={text} onChangeText={setText} placeholder="Ask anything…" placeholderTextColor={C.faint} multiline maxLength={2000} style={s.input} accessibilityLabel="Message" keyboardAppearance="dark" selectionColor={C.brand} />
        {working && !ready
          ? <Pressable accessibilityRole="button" accessibilityLabel="Stop" onPress={stop} style={[s.send, { backgroundColor: C.cream }]}><Ionicons name="stop" size={16} color={C.bg} /></Pressable>
          : <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!ready} onPress={go} style={[s.send, !ready && { backgroundColor: C.card2 }]}>
              {ready ? <LinearGradient colors={G.brand} style={StyleSheet.absoluteFill} /> : null}
              <Ionicons name="arrow-up" size={21} color={ready ? "#fff" : C.faint} />
            </Pressable>}
      </BlurView>
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8 },
  box: { flexDirection: "row", alignItems: "flex-end", backgroundColor: C.card, borderRadius: 28, padding: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", overflow: "hidden" },
  input: { flex: 1, fontSize: 16.5, color: C.ink, minHeight: 42, maxHeight: 130, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 9 },
  send: { width: 42, height: 42, borderRadius: 21, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
