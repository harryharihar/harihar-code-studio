import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Sensitivity as Level } from "../useCall";
import { F, tint } from "../theme";

const LEVELS: { level: Level; name: string; meaning: string }[] = [
  { level: "low", name: "Low", meaning: "Zor se bolo, tab rukega" },
  { level: "medium", name: "Medium", meaning: "Normal awaaz pe rukega" },
  { level: "high", name: "High", meaning: "Halki awaaz pe bhi rukega" },
];

export function Sensitivity({ value, ink, bg, onChange }: { value: Level; ink: string; bg: string; onChange: (l: Level) => void }) {
  return (
    <View style={styles.box}>
      <View style={[styles.track, { backgroundColor: tint(ink, 0.14) }]}>
        {LEVELS.map(({ level, name, meaning }) => {
          const on = level === value;
          return (
            <Pressable
              key={level}
              style={[styles.level, on && { backgroundColor: ink }]}
              onPress={() => onChange(level)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${name}. ${meaning}`}
            >
              <Text style={[styles.name, { color: on ? bg : ink }]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.meaning, { color: ink }]}>{LEVELS.find((l) => l.level === value)!.meaning}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: 22, gap: 4 },
  track: { flexDirection: "row", borderRadius: 26, padding: 4 },
  level: { flex: 1, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: F.bold, fontSize: 18, lineHeight: 26 },
  meaning: { fontFamily: F.medium, fontSize: 15, lineHeight: 23, textAlign: "center" },
});
