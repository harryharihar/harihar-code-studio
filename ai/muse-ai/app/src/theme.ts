// The channel logo's colours
export const C = {
  ink: "#0E1316", slate: "#1F2A30", cream: "#F7F6F2", paper: "#EFEDE7", white: "#FFFFFF",
  teal: "#1FA57E", tealDark: "#0E7457", tealSoft: "#D5EFE4", orange: "#F58A1F", red: "#EE5A1C", yellow: "#F7C21B",
  muted: "#5E6A70", amberSoft: "#FDF1DA", redSoft: "#FDE4DA", line: "#E4E1D9",
};
// The "sticker" look: thick outline and a hard shadow
// Soft, premium cards: hairline border and a gentle shadow
export const card = { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, shadowColor: C.ink, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.07, shadowRadius: 14, elevation: 2 } as const;
