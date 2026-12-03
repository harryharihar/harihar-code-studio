import OpenAI from "openai";

// The only file that talks to OpenAI. The API key is read from .env here and never leaves the server.
export type Item = { role: "user" | "assistant"; content: string };
export type Usage = { input: number; cached: number; output: number };
export const ZERO: Usage = { input: 0, cached: 0, output: 0 };
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, cached: a.cached + b.cached, output: a.output + b.output });

export interface LLM {
  fake: boolean;
  model: string;
  stream(o: { instructions: string; input: Item[]; signal?: AbortSignal; onText?: (t: string) => void }): Promise<{ text: string; usage: Usage }>;
}

const toUsage = (u: any): Usage => ({
  input: u?.input_tokens ?? 0,
  cached: u?.input_tokens_details?.cached_tokens ?? 0,
  output: u?.output_tokens ?? 0,
});

export function openaiLLM(): LLM {
  const client = new OpenAI({ timeout: 60_000, maxRetries: 1 });
  const model = process.env.CHAT_MODEL!;
  return {
    fake: false,
    model,
    async stream({ instructions, input, signal, onText }) {
      const events = await client.responses.create({ model, instructions, input, stream: true }, { signal });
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
