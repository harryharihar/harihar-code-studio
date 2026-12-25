import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Pressable, type StyleProp, type ViewStyle } from "react-native";

/** Fades and slides in after `delay` ms. */
export function FadeUp({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 520, delay, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start();
  }, [v, delay]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [28, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** Moves up and down for ever. */
export function Float({ children, distance = 8, duration = 2600, delay = 0, style }: { children: ReactNode; distance?: number; duration?: number; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v, duration, delay]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [0, -distance] });
  return <Animated.View style={[style, { transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** A Pressable that springs smaller when pressed. */
export function Squish({ children, onPress, style, outer, disabled }: { children: ReactNode; onPress: () => void; style?: StyleProp<ViewStyle>; outer?: StyleProp<ViewStyle>; disabled?: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (n: number) => Animated.spring(scale, { toValue: n, friction: 5, tension: 300, useNativeDriver: true }).start();
  return (
    <Pressable onPress={onPress} disabled={disabled} onPressIn={() => to(0.96)} onPressOut={() => to(1)} style={outer}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Bounces whenever `trigger` changes. */
export function Bounce({ trigger, children, style }: { trigger: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!trigger) return;
    scale.setValue(0.4);
    Animated.spring(scale, { toValue: 1, friction: 3, tension: 200, useNativeDriver: true }).start();
  }, [trigger, scale]);
  return <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}

/** Slides in from the bottom, waits, slides out. */
export function useSlide(visible: boolean) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: visible ? 1 : 0, friction: 7, tension: 80, useNativeDriver: true }).start();
  }, [visible, v]);
  return { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }] };
}
