export type Usage = { input: number; cached: number; output: number; usd?: number | null; inr?: number | null };
export type Meta = {
  usage?: Usage; ms?: number; firstMs?: number | null; model?: string;
  context?: number; summary?: boolean; stopped?: boolean; estimated?: boolean; cached?: boolean; reconnecting?: boolean;
};
export type Status = "queued" | "sending" | "streaming" | "done" | "stopped" | "failed";
export type Msg = { id: string; conversationId: string; role: "user" | "assistant"; text: string; status: Status; error?: string | null; meta: Meta; createdAt: number };
export type Conversation = { id: string; title: string; updatedAt: number };
