import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { CallSummary } from "../useCall";
import { F, INK, PAPER, RED, YELLOW } from "../theme";

export function Summary({ call, onAgain, onDone }: { call: CallSummary; onAgain: () => void; onDone: () => void }) {
  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>Call khatam</Text>
        <Text style={styles.time}>{clock(call.seconds)}</Text>
        <View style={styles.row}>
          <Count value={call.cuts} label="baar roka" color={RED} ink={PAPER} />
          <Count value={call.photos} label="photo dikhayi" color={YELLOW} ink={INK} />
        </View>
        {call.lastAnswer ? (
          <>
            <Text style={styles.heading}>Mentor ki aakhri baat</Text>
            <Text style={styles.answer}>{call.lastAnswer}</Text>
          </>
        ) : null}
      </ScrollView>
      <Pressable style={styles.again} onPress={onAgain} accessibilityRole="button">
        <Text style={styles.againText}>Phir se call karo</Text>
      </Pressable>
      <Pressable style={styles.done} onPress={onDone} accessibilityRole="button">
        <Text style={styles.doneText}>Home</Text>
      </Pressable>
    </View>
  );
}

function Count({ value, label, color, ink }: { value: number; label: string; color: string; ink: string }) {
  return (
    <View style={[styles.count, { backgroundColor: color }]} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={[styles.number, { color: ink }]}>{value}</Text>
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
    </View>
  );
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 22, paddingBottom: 8 },
  body: { paddingTop: 28, paddingBottom: 24 },
  title: { fontFamily: F.bold, fontSize: 24, lineHeight: 34, color: INK },
  time: { fontFamily: F.heavy, fontSize: 112, lineHeight: 124, color: INK, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", gap: 12, marginTop: 8 },
  count: { flex: 1, borderRadius: 24, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12 },
  number: { fontFamily: F.heavy, fontSize: 56, lineHeight: 64 },
  label: { fontFamily: F.bold, fontSize: 18, lineHeight: 26 },
  heading: { fontFamily: F.bold, fontSize: 18, lineHeight: 26, color: INK, marginTop: 30 },
  answer: { fontFamily: F.medium, fontSize: 22, lineHeight: 33, color: INK, marginTop: 4 },
  again: { backgroundColor: INK, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center" },
  againText: { fontFamily: F.bold, fontSize: 22, lineHeight: 32, color: PAPER },
  done: { height: 52, alignItems: "center", justifyContent: "center" },
  doneText: { fontFamily: F.bold, fontSize: 18, lineHeight: 26, color: INK },
});
