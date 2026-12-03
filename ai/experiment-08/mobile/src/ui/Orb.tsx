import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { C, G } from "@/theme";

// The living orb: the colours spin, it breathes, and rings ripple out from it.
export function Orb({ size = 104 }: { size?: number }) {
  const spin = useSharedValue(0), beat = useSharedValue(0), ripple = useSharedValue(0);
  useEffect(() => {
    spin.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.linear }), -1, false);
    beat.value = withRepeat(withTiming(1, { duration: 750, easing: Easing.inOut(Easing.sin) }), -1, true);
    ripple.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.out(Easing.quad) }), -1, false);
  }, [spin, beat, ripple]);
  const ball = useAnimatedStyle(() => ({ transform: [{ scale: 1 + beat.value * 0.06 }, { rotate: `${spin.value * 360}deg` }] }));
  const glow = useAnimatedStyle(() => ({ shadowOpacity: 0.55 + beat.value * 0.4, transform: [{ scale: 0.9 + beat.value * 0.08 }] }));
  const ring = useAnimatedStyle(() => ({ opacity: 0.7 * (1 - ripple.value), transform: [{ scale: 1 + ripple.value * 0.75 }] }));
  const r = size / 2;
  return (
    <View style={{ width: size * 2, height: size * 2, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[s.ring, { width: size, height: size, borderRadius: r }, ring]} />
      <Animated.View style={[s.glow, { width: size, height: size, borderRadius: r, shadowRadius: size * 0.45 }, glow]} />
      <Animated.View style={[{ width: size, height: size, borderRadius: r, overflow: "hidden" }, ball]}>
        <LinearGradient colors={G.orb} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={["rgba(255,255,255,0.55)", "rgba(255,255,255,0)"]} start={{ x: 0.2, y: 0 }} end={{ x: 0.6, y: 0.6 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}
const s = StyleSheet.create({
  ring: { position: "absolute", borderWidth: 1.5, borderColor: C.brandLight },
  glow: { position: "absolute", backgroundColor: C.brand, shadowColor: C.brand, shadowOffset: { width: 0, height: 0 } },
});
