export const INK = "#0B0B12";
export const PAPER = "#FFFFFF";
export const RED = "#FF2D3D";
export const YELLOW = "#FFD60A";
export const BLUE = "#1F35FF";

/** Baloo 2 has both Hindi and English letters, so Hinglish captions look like one language. */
export const F = { medium: "Baloo2_500Medium", bold: "Baloo2_700Bold", heavy: "Baloo2_800ExtraBold" };

export type Mood = "idle" | "listening" | "thinking" | "speaking";

/** The whole screen tells you whose turn it is. */
export const SCENE: Record<Mood, { bg: string; ink: string }> = {
  idle: { bg: BLUE, ink: PAPER },
  listening: { bg: BLUE, ink: PAPER },
  thinking: { bg: "#FF8AD8", ink: INK },
  speaking: { bg: YELLOW, ink: INK },
};

export const tint = (ink: string, strength: number) =>
  ink === INK ? `rgba(11,11,18,${strength})` : `rgba(255,255,255,${strength})`;
