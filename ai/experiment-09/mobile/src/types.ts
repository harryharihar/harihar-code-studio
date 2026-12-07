export type Usage = { input: number; cached: number; output: number; usd?: number | null; inr?: number | null };
export type Meta = {
  usage?: Usage; ms?: number; firstMs?: number | null; model?: string;
  context?: number; summary?: boolean; stopped?: boolean; estimated?: boolean; cached?: boolean; reconnecting?: boolean;
  // Experiment 09 · production layer
  traceId?: string; promptVersion?: string; provider?: string; fallback?: boolean; blocked?: "injection" | "feature_off";
  spans?: Span[]; redacted?: number; guarded?: boolean; rating?: 1 | -1;
};
export type Span = { name: string; start: number; ms: number; status: "ok" | "fail" | "skip" | "hit"; note?: string };
export type RemoteConfig = { features: { studyPlan: boolean; travel: boolean; explain: boolean }; banner: string | null };
export type Status = "queued" | "sending" | "streaming" | "done" | "stopped" | "failed";
export type Msg = { id: string; conversationId: string; role: "user" | "assistant"; text: string; status: Status; error?: string | null; meta: Meta; createdAt: number };
export type Conversation = { id: string; title: string; updatedAt: number };
