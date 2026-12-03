import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useChat } from "@/store/chat";
import { C } from "@/theme";

export function IconBtn({ name, onPress, label, color = C.ink, size = 22, style, disabled }: { name: any; onPress: () => void; label: string; color?: string; size?: number; style?: ViewStyle; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.icon, style, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Ionicons name={name} size={size} color={color} />
    </Pressable>
  );
}
export function Header({ title, sub, right, live }: { title: string; sub?: string; right?: ReactNode; live?: boolean }) {
  const top = useSafeAreaInsets().top;
  return (
    <View style={[s.head, { paddingTop: top + 8 }]}>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={s.title}>{title}</Text>
        {sub ? <View style={s.subRow}>{live !== undefined ? <View style={[s.live, { backgroundColor: live ? C.green : C.orange }]} /> : null}<Text style={s.sub}>{sub}</Text></View> : null}
      </View>
      {right}
    </View>
  );
}
export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>;

export function Toast() {
  const t = useChat((x) => x.toast), top = useSafeAreaInsets().top;
  if (!t) return null;
  return <Animated.View entering={FadeInUp} exiting={FadeOutUp} style={[s.toast, { top: top + 60 }]}><Ionicons name="hand-left" size={18} color="#fff" /><Text style={s.toastT}>{t}</Text></Animated.View>;
}

// The strip at the top when the phone has no internet.
export function NetBanner() {
  const online = useChat((x) => x.online), top = useSafeAreaInsets().top;
  if (online) return null;
  return (
    <Animated.View entering={FadeInUp} exiting={FadeOutUp} pointerEvents="none" style={[s.net, { top: top + 4 }]}>
      <Ionicons name="cloud-offline" size={15} color={C.orange} /><Text style={s.netT}>No internet · messages will wait</Text>
    </Animated.View>
  );
}
const s = StyleSheet.create({
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingBottom: 12 },
  title: { fontSize: 19, fontWeight: "800", color: C.ink, letterSpacing: -0.3 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }, live: { width: 7, height: 7, borderRadius: 4 },
  sub: { fontSize: 12.5, color: C.sub },
  card: { backgroundColor: C.card, borderRadius: 24, padding: 18, borderWidth: 1, borderColor: C.line },
  toast: { position: "absolute", left: 16, right: 16, backgroundColor: C.red, borderRadius: 16, padding: 14, flexDirection: "row", gap: 10, alignItems: "center", shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  toastT: { color: "#fff", fontWeight: "700", fontSize: 15, flex: 1 },
  net: { position: "absolute", alignSelf: "center", flexDirection: "row", gap: 7, alignItems: "center", backgroundColor: C.orangeSoft, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 6, borderWidth: 1, borderColor: "rgba(255,178,63,0.35)" },
  netT: { fontSize: 13, fontWeight: "700", color: C.orange },
});
