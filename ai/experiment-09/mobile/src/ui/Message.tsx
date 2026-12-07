import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useChat } from "@/store/chat";
import { C, G, money, num } from "@/theme";

const logo = require("../../assets/images/hcs-logo.png");
import type { Msg } from "@/types";

export const Message = memo(function Message({ m, onInfo }: { m: Msg; onInfo: (m: Msg) => void }) {
  const retry = useChat((x) => x.retry), rate = useChat((x) => x.rate);
  if (m.role === "user") {
    return (
      <View style={s.userWrap}>
        <View style={s.user}><LinearGradient colors={G.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /><Text selectable style={s.userT}>{m.text}</Text></View>
        {m.status === "queued" ? <View style={s.state}><Ionicons name="time-outline" size={14} color={C.orange} /><Text style={[s.stateT, { color: C.orange }]}>Waiting for internet</Text></View> : null}
        {m.status === "failed" ? <Pressable accessibilityRole="button" onPress={() => retry(m.id)} style={s.state}><Ionicons name="refresh" size={14} color={C.red} /><Text style={[s.stateT, { color: C.red }]}>{m.error ?? "Not sent."} Tap to retry</Text></Pressable> : null}
      </View>
    );
  }
  const u = m.meta.usage, finished = m.status !== "streaming";
  return (
    <View style={s.ai}>
      <View style={s.who}><Image source={logo} style={s.av} /><Text style={s.whoT}>Assistant</Text></View>
      {m.meta.context ? (
        <View style={s.ctx}><Ionicons name="git-branch-outline" size={13} color={C.sub} /><Text style={s.ctxT}>Remembered {m.meta.context} earlier message{m.meta.context > 1 ? "s" : ""}{m.meta.summary ? " + a summary" : ""}</Text></View>
      ) : null}
      {m.text ? <Text selectable style={s.aiT}>{m.text}{m.status === "streaming" ? "▍" : ""}</Text> : null}
      {m.meta.reconnecting ? (
        <Animated.View entering={FadeIn} style={s.retry}><ActivityIndicator size="small" color={C.orange} /><Text style={s.retryT}>Connection lost · trying again…</Text></Animated.View>
      ) : null}
      {finished && (m.meta.blocked || m.meta.fallback || m.meta.redacted || m.meta.guarded) ? (
        <View style={s.badges}>
          {m.meta.blocked === "injection" ? <Badge icon="shield-checkmark" color={C.violet} text="Blocked by guardrails · AI not called" /> : null}
          {m.meta.blocked === "feature_off" ? <Badge icon="pause-circle" color={C.orange} text="Feature paused by the team" /> : null}
          {m.meta.guarded ? <Badge icon="shield-checkmark" color={C.violet} text="Answer stopped by guardrails" /> : null}
          {m.meta.fallback ? <Badge icon="swap-horizontal" color={C.orange} text="Main AI busy · backup model answered" /> : null}
          {m.meta.redacted ? <Badge icon="lock-closed" color={C.green} text={`${m.meta.redacted} personal detail${m.meta.redacted > 1 ? "s" : ""} hidden from the AI`} /> : null}
        </View>
      ) : null}
      {finished ? (
        <View style={s.footRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Answer details" onPress={() => onInfo(m)} style={s.foot}>
          {m.meta.cached ? <View style={[s.tok, { backgroundColor: C.greenSoft }]}><Ionicons name="flash" size={13} color={C.green} /><Text style={[s.tokT, { color: C.green }]}>Saved answer · 0 tokens</Text></View>
            : u && u.input + u.output > 0 ? <View style={s.tok}><Text style={s.tokT}>↑ {num(u.input)}</Text><Text style={s.tokT}>↓ {num(u.output)}</Text><Text style={[s.tokT, { color: C.sub, fontWeight: "500" }]}>tokens{money(u) ? ` · ${money(u)}` : ""}</Text></View> : null}
          {m.status === "stopped" ? <View style={[s.tok, { backgroundColor: C.card2 }]}><Ionicons name="stop-circle" size={13} color={C.sub} /><Text style={[s.tokT, { color: C.sub }]}>Stopped</Text></View> : null}
          {m.meta.blocked ? <View style={[s.tok, { backgroundColor: C.greenSoft }]}><Text style={[s.tokT, { color: C.green }]}>0 tokens · ₹0</Text></View> : null}
        </Pressable>
        {m.meta.traceId && !m.meta.blocked ? (
          <View style={s.votes}>
            {([[1, "thumbs-up"], [-1, "thumbs-down"]] as const).map(([r, icon]) => {
              const on = m.meta.rating === r;
              return (
                <Pressable key={r} accessibilityRole="button" accessibilityLabel={r > 0 ? "Good answer" : "Bad answer"} hitSlop={6} onPress={() => rate(m.id, r)} style={[s.vote, on && { backgroundColor: r > 0 ? C.greenSoft : C.redSoft }]}>
                  <Ionicons name={(on ? icon : `${icon}-outline`) as any} size={15} color={on ? (r > 0 ? C.green : C.red) : C.faint} />
                </Pressable>
              );
            })}
          </View>
        ) : null}
        </View>
      ) : null}
    </View>
  );
});

function Badge({ icon, color, text }: { icon: any; color: string; text: string }) {
  return <View style={[s.badge, { backgroundColor: color + "22", borderColor: color + "55" }]}><Ionicons name={icon} size={13} color={color} /><Text style={[s.badgeT, { color }]}>{text}</Text></View>;
}

const s = StyleSheet.create({
  badges: { gap: 6, alignItems: "flex-start" }, badge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 10, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 5 }, badgeT: { fontSize: 12.5, fontWeight: "700" },
  footRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, votes: { flexDirection: "row", gap: 4 }, vote: { width: 32, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  userWrap: { alignItems: "flex-end", marginBottom: 18 }, user: { overflow: "hidden", borderRadius: 22, borderBottomRightRadius: 6, borderWidth: 0, paddingHorizontal: 15, paddingVertical: 11, maxWidth: "84%" },
  userT: { color: "#fff", fontSize: 16.5, lineHeight: 23 },
  state: { flexDirection: "row", gap: 5, alignItems: "center", marginTop: 5, minHeight: 22 }, stateT: { fontSize: 12.5, color: C.sub },
  ai: { marginBottom: 24, gap: 10 }, who: { flexDirection: "row", alignItems: "center", gap: 8 }, av: { width: 24, height: 24, borderRadius: 12 }, whoT: { fontSize: 13, fontWeight: "700", color: C.sub }, aiT: { fontSize: 16.5, lineHeight: 25, color: C.ink },
  ctx: { flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "flex-start", backgroundColor: C.card2, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 }, ctxT: { fontSize: 12.5, color: C.sub, fontWeight: "600" },
  retry: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: C.orangeSoft, alignSelf: "flex-start", borderRadius: 12, paddingHorizontal: 11, paddingVertical: 7 }, retryT: { fontSize: 13.5, color: C.orange, fontWeight: "600" },
  foot: { flexDirection: "row", alignItems: "center", gap: 6 }, tok: { flexDirection: "row", gap: 7, backgroundColor: C.brandSoft, borderRadius: 10, paddingHorizontal: 10, minHeight: 30, alignItems: "center" }, tokT: { fontSize: 13, fontWeight: "700", color: C.brandLight, fontVariant: ["tabular-nums"] },
});
