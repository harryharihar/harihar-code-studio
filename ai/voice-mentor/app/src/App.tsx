import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, Image, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance,
} from "react-native";
import { Baloo2_500Medium, Baloo2_700Bold, Baloo2_800ExtraBold, useFonts } from "@expo-google-fonts/baloo-2";
import { Ionicons } from "@expo/vector-icons";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { F, INK, PAPER, RED, SCENE, YELLOW, tint, type Mood } from "./theme";
import { useCall } from "./useCall";
import { CodeCamera } from "./ui/CodeCamera";
import { Cut } from "./ui/Cut";
import { Line } from "./ui/Line";
import { Sensitivity } from "./ui/Sensitivity";
import { Summary, clock } from "./ui/Summary";

export default function App() {
  const [fontsReady, fontError] = useFonts({ Baloo2_500Medium, Baloo2_700Bold, Baloo2_800ExtraBold });
  if (!fontsReady && !fontError) return <View style={{ flex: 1, backgroundColor: SCENE.idle.bg }} />;
  return (
    <SafeAreaProvider>
      <Mentor />
    </SafeAreaProvider>
  );
}

function Mentor() {
  const call = useCall();
  const [camera, setCamera] = useState(false);
  const live = call.status === "live";

  useEffect(() => {
    if (call.status === "idle") {
      setCamera(false);
      return;
    }
    void activateKeepAwakeAsync("call");
    return () => void deactivateKeepAwake("call");
  }, [call.status]);

  if (call.summary && call.status === "idle") {
    return (
      <SafeAreaView style={[styles.page, { backgroundColor: PAPER }]}>
        <StatusBar style="dark" />
        <Summary call={call.summary} onAgain={call.start} onDone={call.closeSummary} />
      </SafeAreaView>
    );
  }

  const mood: Mood = !live || call.mentor === "initializing" ? "idle" : call.mentor;
  const { bg, ink } = SCENE[mood];
  const label = {
    idle: live ? "Ek second…" : "Call lag raha hai…",
    listening: call.muted ? "Mic band hai" : "Sun raha hu",
    thinking: "Soch raha hu",
    speaking: "Bol raha hu",
  }[mood];

  return (
    <Wash color={bg}>
      <StatusBar style={ink === INK ? "dark" : "light"} />
      <SafeAreaView style={styles.page}>
        {call.status === "idle" ? (
          <Home error={call.error} onCall={call.start} />
        ) : (
          <>
            <View style={styles.header}>
              <Text style={[styles.mood, { color: ink }]} accessibilityLiveRegion="polite">{label}</Text>
              {live && <Timer from={call.startedAt} ink={ink} />}
            </View>
            <Line mood={mood} ink={ink} cut={false} mine={call.muted ? undefined : call.mic} mentor={call.voice} />
            {call.photo && <Photo uri={call.photo} ink={ink} onClose={call.hidePhoto} />}
            <Captions lines={call.lines} ink={ink} small={!!call.photo} />
            {call.error && <Text style={[styles.error, { color: ink }]}>{call.error}</Text>}
            {live && <Sensitivity value={call.sensitivity} ink={ink} bg={bg} onChange={call.setSensitivity} />}
            <View style={styles.controls}>
              <Round icon={call.muted ? "mic-off" : "mic"} label={call.muted ? "Unmute" : "Mute"} ink={ink} bg={bg} filled={call.muted} disabled={!live} onPress={call.toggleMute} />
              <Pressable
                style={[styles.dekho, { backgroundColor: ink }, !live && styles.off]}
                disabled={!live}
                onPress={() => setCamera(true)}
                accessibilityRole="button"
                accessibilityLabel="Dekho. Send a photo of your code"
              >
                <Ionicons name="eye" size={28} color={bg} />
                <Text style={[styles.dekhoText, { color: bg }]}>Dekho</Text>
              </Pressable>
              <Round icon="call" label="End" ink={ink} bg={bg} end loading={!live} onPress={call.hangUp} />
            </View>
          </>
        )}
      </SafeAreaView>
      <Cut at={call.cutAt} />
      <CodeCamera visible={camera} onClose={() => setCamera(false)} onPhoto={call.sendPhoto} />
    </Wash>
  );
}

function Home({ error, onCall }: { error: string | null; onCall: () => void }) {
  return (
    <View style={styles.home}>
      <View style={styles.brand}>
        <Image source={require("../assets/images/hcs-logo.png")} style={styles.logo} />
        <Text style={styles.brandText}>Voice Mentor</Text>
      </View>
      <View style={styles.hero}>
        <Text style={styles.heroText} adjustsFontSizeToFit numberOfLines={3}>{"Beech\nme bhi\nroko."}</Text>
        <View style={{ marginHorizontal: -22 }}>
          <Line mood="idle" ink={YELLOW} cut={false} />
        </View>
        <Text style={styles.heroSub}>Code ka doubt poocho. Samajh aa gaya? Bolo “ruko”.</Text>
      </View>
      {error && <Text style={[styles.error, { color: PAPER, paddingHorizontal: 0 }]}>{error}</Text>}
      <Pressable style={styles.start} onPress={onCall} accessibilityRole="button">
        <Ionicons name="call" size={26} color={INK} />
        <Text style={styles.startText}>Call karo</Text>
      </Pressable>
    </View>
  );
}

/** Only the current question and answer, large enough to read in a video. */
function Captions({ lines, ink, small }: { lines: ReturnType<typeof useCall>["lines"]; ink: string; small: boolean }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const answer = lines.findLast((l) => l.who === "mentor")?.text ?? "";
  const question = lines.findLast((l) => l.who === "me")?.text;
  const size = small || answer.length > 130 ? 24 : answer.length > 60 ? 30 : 38;
  return (
    <ScrollView
      ref={scroll}
      style={styles.captions}
      contentContainerStyle={styles.captionsBody}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
    >
      {question ? <Text style={[styles.question, { color: ink }]}>{question}</Text> : null}
      <Text style={{ color: ink, fontFamily: F.bold, fontSize: size, lineHeight: size * 1.35 }}>{answer}</Text>
    </ScrollView>
  );
}

function Photo({ uri, ink, onClose }: { uri: string; ink: string; onClose: () => void }) {
  return (
    <View style={[styles.photo, { borderColor: ink }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="The code photo you sent" />
      <Pressable style={styles.photoClose} onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Hide photo">
        <Ionicons name="close" size={22} color={PAPER} />
      </Pressable>
    </View>
  );
}

function Timer({ from, ink }: { from: number; ink: string }) {
  const [now, setNow] = useState(from);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <Text style={[styles.timer, { color: ink }]}>{clock(Math.max(0, Math.floor((now - from) / 1000)))}</Text>;
}

/** Fades the whole screen from one colour to the next. */
function Wash({ color, children }: { color: string; children: React.ReactNode }) {
  const [from, setFrom] = useState(color);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    fade.setValue(0);
    const anim = Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true });
    anim.start(({ finished }) => finished && setFrom(color));
    return () => anim.stop();
  }, [color, fade]);
  return (
    <View style={[styles.page, { backgroundColor: from }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: fade }]} />
      {children}
    </View>
  );
}

type RoundProps = {
  icon: "mic" | "mic-off" | "call"; label: string; ink: string; bg: string; onPress: () => void;
  filled?: boolean; end?: boolean; loading?: boolean; disabled?: boolean;
};

function Round({ icon, label, ink, bg, onPress, filled, end, loading, disabled }: RoundProps) {
  const back = end ? RED : filled ? ink : tint(ink, 0.14);
  return (
    <Pressable
      style={[styles.round, { backgroundColor: back }, disabled && styles.off]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={28} color={end ? PAPER : filled ? bg : ink} style={end && { transform: [{ rotate: "135deg" }] }} />
      {loading && <ActivityIndicator color={PAPER} size={66} style={StyleSheet.absoluteFill} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  off: { opacity: 0.4 },
  home: { flex: 1, paddingHorizontal: 22, paddingBottom: 14 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 8 },
  logo: { width: 38, height: 38, borderRadius: 19 },
  brandText: { color: PAPER, fontFamily: F.bold, fontSize: 20, lineHeight: 30 },
  hero: { flex: 1, justifyContent: "center" },
  heroText: { color: PAPER, fontFamily: F.heavy, fontSize: 92, lineHeight: 92, paddingTop: 12 },
  heroSub: { color: PAPER, fontFamily: F.medium, fontSize: 21, lineHeight: 31, marginTop: 22 },
  start: { flexDirection: "row", gap: 12, height: 72, borderRadius: 36, backgroundColor: YELLOW, alignItems: "center", justifyContent: "center" },
  startText: { color: INK, fontFamily: F.heavy, fontSize: 26, lineHeight: 38 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingTop: 8 },
  mood: { fontFamily: F.heavy, fontSize: 30, lineHeight: 44 },
  timer: { fontFamily: F.bold, fontSize: 22, lineHeight: 32, fontVariant: ["tabular-nums"] },
  captions: { flex: 1, marginTop: 10 },
  captionsBody: { paddingHorizontal: 22, paddingVertical: 8, gap: 8 },
  question: { fontFamily: F.medium, fontSize: 19, lineHeight: 28, opacity: 0.8 },
  photo: { height: 190, marginHorizontal: 22, marginTop: 12, borderRadius: 22, borderWidth: 4, overflow: "hidden" },
  photoClose: { position: "absolute", top: 8, right: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: INK, alignItems: "center", justifyContent: "center" },
  error: { fontFamily: F.bold, fontSize: 17, lineHeight: 25, paddingHorizontal: 22, paddingBottom: 10 },
  controls: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 10 },
  round: { width: 66, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center" },
  dekho: { flex: 1, height: 66, borderRadius: 33, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center" },
  dekhoText: { fontFamily: F.heavy, fontSize: 24, lineHeight: 35 },
});
