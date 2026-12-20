import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ServerOptions, cli, defineAgent, voice, type JobContext } from "@livekit/agents";
import * as openai from "@livekit/agents-plugin-openai";
import type { ByteStreamReader } from "@livekit/rtc-node";
import { AGENT_NAME, config } from "./config.ts";
import { CAPTION_HINT, GREETING, MENTOR_PROMPT, PHOTO_QUESTION, PHOTO_REQUEST } from "./prompt.ts";
import { saveRecording } from "./recording.ts";
import { isSensitivity, turnDetection, type Sensitivity } from "./sensitivity.ts";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

/** The OpenAI model, plus a way to change the VAD setting in the middle of a call. */
class TunableModel extends openai.realtime.RealtimeModel {
  private live?: openai.realtime.RealtimeSession;

  override session(...args: Parameters<openai.realtime.RealtimeModel["session"]>) {
    this.live = super.session(...args);
    return this.live;
  }

  setSensitivity(level: Sensitivity) {
    const turn_detection = turnDetection(level);
    this._options.turnDetection = turn_detection;
    this.live?.sendEvent({
      type: "session.update",
      session: { type: "realtime", audio: { input: { turn_detection } } },
    } as Parameters<openai.realtime.RealtimeSession["sendEvent"]>[0]);
  }

  /** Adds the photo as the newest message. Through the chat context it can land before my last question. */
  addPhoto(jpeg: Buffer) {
    this.live?.sendEvent({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [
          { type: "input_text", text: PHOTO_QUESTION },
          { type: "input_image", image_url: `data:image/jpeg;base64,${jpeg.toString("base64")}`, detail: "high" },
        ],
      },
    } as unknown as Parameters<openai.realtime.RealtimeSession["sendEvent"]>[0]);
  }
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    await ctx.connect();

    const model = new TunableModel({
      apiKey: config.openaiKey,
      ...(config.openaiBaseUrl ? { baseURL: config.openaiBaseUrl } : {}),
      model: config.model,
      voice: config.voice,
      turnDetection: turnDetection("medium"),
      inputAudioNoiseReduction: { type: "far_field" },
      inputAudioTranscription: { model: "gpt-4o-transcribe", prompt: CAPTION_HINT }, // only for my captions
    });
    const mentor = new voice.Agent({ instructions: MENTOR_PROMPT });
    const session = new voice.AgentSession({
      llm: model,
      turnHandling: { turnDetection: "realtime_llm" }, // OpenAI decides when somebody starts and stops talking
    });
    const phone = await ctx.waitForParticipant();

    session.on(voice.AgentSessionEventTypes.Error, ({ error }) => {
      console.error("Call error:", error);
    });

    // Tell the phone the moment my voice stops the mentor, for the "Ruk gaya" screen.
    session.on(voice.AgentSessionEventTypes.AgentStateChanged, ({ oldState, newState }) => {
      if (oldState !== "speaking" || newState !== "listening" || session.userState !== "speaking") return;
      ctx.room.localParticipant
        ?.publishData(new Uint8Array([1]), { reliable: true, topic: "cut" })
        .catch((error) => console.error("Could not send the cut:", error));
    });

    // Low / Medium / High in the app.
    ctx.room.localParticipant?.registerRpcMethod("set_sensitivity", async ({ payload }) => {
      if (!isSensitivity(payload)) throw new Error("Unknown sensitivity");
      model.setSensitivity(payload);
      return payload;
    });

    // The Dekho button. One photo per press, never a video stream, so it stays fast and cheap.
    ctx.room.registerByteStreamHandler("code-photo", (reader) => {
      explainPhoto(reader).catch((error) => console.error("Photo failed:", error));
    });

    async function explainPhoto(reader: ByteStreamReader) {
      const photo = await readPhoto(reader);
      await session.interrupt().await;
      model.addPhoto(photo);
      session.generateReply({ instructions: PHOTO_REQUEST });
    }

    const hangUp = setTimeout(() => {
      ctx.deleteRoom().catch((error) => console.error("Could not end the call:", error));
    }, config.maxCallMinutes * 60_000);
    ctx.addShutdownCallback(async () => clearTimeout(hangUp));

    const { recordingsDir } = config;
    if (recordingsDir) {
      const startedAt = new Date();
      ctx.addShutdownCallback(async () => {
        const file = await saveRecording(join(ctx.sessionDirectory, "audio.ogg"), recordingsDir, startedAt);
        console.log("Voices saved:", file);
      });
    }

    await session.start({
      agent: mentor,
      room: ctx.room,
      inputOptions: { participantIdentity: phone.identity },
      record: { audio: Boolean(recordingsDir), traces: false, logs: false, transcript: false },
    });
    session.generateReply({ instructions: GREETING });
  },
});

async function readPhoto(reader: ByteStreamReader) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of reader) {
    size += chunk.length;
    if (size > MAX_PHOTO_BYTES) throw new Error("Photo is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// The framework starts each call in its own process that imports this file again.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!config.openaiKey) {
    console.error("OPENAI_API_KEY is missing. Add it to server/.env, or try: npm run practice");
    process.exit(1);
  }
  cli.runApp(
    new ServerOptions({
      agent: fileURLToPath(import.meta.url),
      agentName: AGENT_NAME,
      wsURL: config.livekitUrl,
      apiKey: config.livekitKey,
      apiSecret: config.livekitSecret,
      numIdleProcesses: 1,
    }),
  );
}
