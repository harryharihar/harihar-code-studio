import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTrackVolume } from "@livekit/react-native";
import type { LocalAudioTrack, RemoteAudioTrack } from "livekit-client";
import { F, type Mood } from "../theme";

const HEIGHT = 170;
const MID = HEIGHT / 2;
const POINTS = 44;

type Props = { mood: Mood; ink: string; cut: boolean; mine?: LocalAudioTrack; mentor?: RemoteAudioTrack };

/** The open phone line. My voice travels left to right, the mentor's right to left, and "ruko" snaps it. */
export function Line({ mood, ink, cut, mine, mentor }: Props) {
  const { width } = useWindowDimensions();
  const myVolume = useTrackVolume(mine);
  const mentorVolume = useTrackVolume(mentor);
  const still = useReducedMotion();

  const target = useRef(0);
  target.current =
    mood === "speaking" ? 0.15 + Math.min(mentorVolume * 1.6, 1) * 0.85
    : mood === "listening" ? 0.05 + Math.min(myVolume * 1.6, 1) * 0.75
    : mood === "thinking" ? 0.14
    : 0.28;
  const direction = mood === "speaking" ? 1 : -1;

  const [wave, setWave] = useState({ phase: 0, size: 0.1 });
  useEffect(() => {
    if (still || cut) return;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 30) return; // about 30 times a second is smooth enough
      const step = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      setWave((w) => ({
        phase: w.phase + step * 7 * direction,
        size: w.size + (target.current - w.size) * 0.35,
      }));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [direction, still, cut]);

  const size = still ? 0.2 : wave.size;
  const paths = cut ? snapped(width) : [openLine(width, wave.phase, size)];

  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={HEIGHT}>
        {paths.map((d, i) => (
          <Path key={i} d={d} stroke={ink} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ))}
      </Svg>
      <View style={styles.ends}>
        <Text style={[styles.end, { color: ink }]}>TUM</Text>
        <Text style={[styles.end, { color: ink }]}>AI</Text>
      </View>
    </View>
  );
}

function openLine(width: number, phase: number, size: number) {
  let d = "";
  for (let i = 0; i <= POINTS; i++) {
    const t = i / POINTS;
    const calmEnds = Math.sin(Math.PI * t);
    const y = MID + calmEnds * size * (MID - 12) * (0.7 * Math.sin(t * 15 + phase) + 0.3 * Math.sin(t * 27 + phase * 1.7));
    d += `${i ? "L" : "M"}${(t * width).toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

const snapped = (w: number) => [
  `M0 ${MID} C${w * 0.2} ${MID} ${w * 0.33} ${MID - 8} ${w * 0.38} ${MID + 62}`,
  `M${w} ${MID} C${w * 0.8} ${MID} ${w * 0.67} ${MID - 8} ${w * 0.62} ${MID + 62}`,
];

function useReducedMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setOn);
    return () => sub.remove();
  }, []);
  return on;
}

const styles = StyleSheet.create({
  ends: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 22, marginTop: -18 },
  end: { fontFamily: F.heavy, fontSize: 17 },
});
