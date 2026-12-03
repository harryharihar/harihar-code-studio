import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, G } from "@/theme";
import { Backdrop } from "@/ui/Backdrop";

const ICON: Record<string, [string, string]> = { home: ["home-outline", "home"], index: ["chatbubble-ellipses-outline", "chatbubble-ellipses"], profile: ["person-outline", "person"] };
const LABEL: Record<string, string> = { home: "Home", index: "Chat", profile: "Profile" };
const PATH: Record<string, string> = { home: "/home", index: "/", profile: "/profile" };

// The pill tab bar: Home · Chat · Profile. Chat is the "/" route, so the app opens on Chat like most AI apps.
function Bar({ state }: any) {
  const router = useRouter(), bottom = useSafeAreaInsets().bottom;
  return (
    <View style={[s.wrap, { paddingBottom: Math.max(bottom, 10) }]}>
      <View style={s.bar}>
        {state.routes.map((r: any, i: number) => {
          const on = state.index === i;
          return (
            <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => router.navigate(PATH[r.name] as any)} style={[s.tab, on && s.on]}>
              {on ? <LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
              <Ionicons name={ICON[r.name][on ? 1 : 0] as any} size={20} color={on ? "#fff" : C.sub} />
              {on ? <Text style={s.label}>{LABEL[r.name]}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
export default function TabsLayout() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop />
      <Tabs tabBar={(p) => <Bar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: "transparent" } }}>
        <Tabs.Screen name="home" /><Tabs.Screen name="index" /><Tabs.Screen name="profile" />
      </Tabs>
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { backgroundColor: "transparent", paddingTop: 4, alignItems: "center" },
  bar: { flexDirection: "row", gap: 6, backgroundColor: "#12141E", borderRadius: 30, padding: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  tab: { flexDirection: "row", alignItems: "center", gap: 7, height: 46, minWidth: 58, paddingHorizontal: 18, borderRadius: 23, justifyContent: "center", overflow: "hidden" },
  on: {}, label: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
