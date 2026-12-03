import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { C, G } from "@/theme";

const logo = require("../../assets/images/hcs-logo.png");

// The page behind every tab (one copy, in the tab layout): night gradient and two soft colour glows, blurred.
export function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={G.sky} style={StyleSheet.absoluteFill} />
      <View style={[s.glow, { top: -150, right: -130, backgroundColor: C.brand, opacity: 0.3 }]} />
      <View style={[s.glow, { bottom: 60, left: -180, backgroundColor: C.violet, opacity: 0.2 }]} />
      <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} />
    </View>
  );
}

// The channel logo, big and blurred, behind the chat.
export function LogoMark({ top = "24%" }: { top?: `${number}%` }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={logo} blurRadius={10} contentFit="contain" style={[s.mark, { top }]} />
    </View>
  );
}
const s = StyleSheet.create({
  glow: { position: "absolute", width: 360, height: 360, borderRadius: 180 },
  mark: { position: "absolute", alignSelf: "center", width: 280, height: 280, opacity: 0.09 },
});
