import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text } from "react-native";
import { F, PAPER, RED } from "../theme";
import { Line } from "./Line";

/** The "Ruk gaya" moment. It shows at once and leaves by itself, so you can keep talking. */
export function Cut({ at }: { at: number }) {
  const show = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!at) {
      show.setValue(0);
      return;
    }
    show.setValue(1);
    const leave = Animated.timing(show, {
      toValue: 0, delay: 1100, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true,
    });
    leave.start();
    return () => leave.stop();
  }, [at, show]);

  return (
    <Animated.View pointerEvents="none" style={[styles.page, { opacity: show }]}>
      <Text style={styles.hand}>✋</Text>
      <Text style={styles.word} adjustsFontSizeToFit numberOfLines={2}>{"Ruk\ngaya"}</Text>
      <Line mood="idle" ink={PAPER} cut />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFill, backgroundColor: RED, justifyContent: "center" },
  hand: { fontSize: 92, paddingHorizontal: 22 },
  word: { color: PAPER, fontFamily: F.heavy, fontSize: 136, lineHeight: 136, paddingHorizontal: 22, paddingTop: 16 },
});
