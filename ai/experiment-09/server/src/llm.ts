import OpenAI from "openai";

// The only file that talks to OpenAI. The API key is read from .env here and never leaves the server.
export type Item = { role: "user" | "assistant"; content: string };
export type Usage = { input: number; cached: number; output: number };
export const ZERO: Usage = { input: 0, cached: 0, output: 0 };
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, cached: a.cached + b.cached, output: a.output + b.output });

export type StreamArgs = { instructions: string; input: Item[]; signal?: AbortSignal; onText?: (t: string) => void; maxTokens?: number };
export interface LLM {
  fake: boolean;
  model: string;
  name: string; // "primary" · "backup" · "small"
  stream(o: StreamArgs): Promise<{ text: string; usage: Usage }>;
}

const toUsage = (u: any): Usage => ({
  input: u?.input_tokens ?? 0,
  cached: u?.input_tokens_details?.cached_tokens ?? 0,
  output: u?.output_tokens ?? 0,
});

// The SDK's own retries are off: our reliability ladder decides when to retry and when to switch provider.
export function openaiLLM(model: string, name: string): LLM {
  const client = new OpenAI({ timeout: 60_000, maxRetries: 0 });
  return {
    fake: false,
    model,
    name,
    async stream({ instructions, input, signal, onText, maxTokens }) {
      const events = await client.responses.create({ model, instructions, input, stream: true, ...(maxTokens ? { max_output_tokens: maxTokens } : {}) }, { signal });
      let text = "", usage = ZERO, finished = false;
      for await (const ev of events as any) {
        if (ev.type === "response.output_text.delta") { text += ev.delta; onText?.(ev.delta); }
        else if (ev.type === "response.completed" || ev.type === "response.incomplete") { usage = toUsage(ev.response.usage); finished = true; }
        else if (ev.type === "response.failed") throw new Error(ev.response?.error?.message ?? "The AI failed to answer.");
        else if (ev.type === "error") throw new Error(ev.message ?? "The AI stream broke.");
      }
      if (!finished) throw Object.assign(new Error("The answer stopped early."), { name: signal?.aborted ? "AbortError" : "Error" });
      return { text, usage };
    },
  };
}

// Three model slots. In production these can even be two different companies.
export type Providers = { primary: LLM; backup: LLM; small: LLM };
export function openaiProviders(): Providers {
  const main = process.env.CHAT_MODEL!;
  return {
    primary: openaiLLM(main, "primary"),
    backup: openaiLLM(process.env.BACKUP_MODEL || main, "backup"),
    small: openaiLLM(process.env.SMALL_MODEL || main, "small"),
  };
}
