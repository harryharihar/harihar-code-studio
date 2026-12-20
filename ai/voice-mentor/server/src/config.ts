import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 3010),
  livekitUrl: process.env.LIVEKIT_URL ?? "ws://localhost:7880",
  livekitKey: process.env.LIVEKIT_API_KEY ?? "devkey",
  livekitSecret: process.env.LIVEKIT_API_SECRET ?? "secret",
  openaiKey: process.env.OPENAI_API_KEY ?? "",
  openaiBaseUrl: process.env.OPENAI_REALTIME_URL, // only set in practice mode
  model: process.env.REALTIME_MODEL ?? "gpt-realtime-2.1",
  voice: process.env.REALTIME_VOICE ?? "marin",
  maxCallMinutes: Number(process.env.MAX_CALL_MINUTES ?? 10),
  recordingsDir: process.env.RECORDINGS_DIR, // set it only to save the voices of each call on this laptop
};

// The token and the agent must use the same name, or nobody picks up the call.
export const AGENT_NAME = "voice-mentor";
