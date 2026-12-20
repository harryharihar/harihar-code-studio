// Practice mode: a small stand-in for the OpenAI Realtime API, so you can test the phone line,
// interruptions and photos without spending money. It does not understand speech. It only reacts to sound.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";

const RATE = 24_000;
const PORT = Number(process.env.PRACTICE_PORT ?? 3011);
const LINES = {
  hello: "Hello! Ye practice mode hai. Kuch bhi bolo, main jawab dunga.",
  reply:
    "Ye ek practice jawab hai. Main jaan boojh kar lamba bol raha hoon, taaki tum mujhe beech mein rok sako. " +
    "Bas zor se ruko bolo. Agar main turant ruk gaya, to interruption sahi kaam kar raha hai. Ab try karke dekho.",
  photo: "Photo mil gayi. Practice mode mein main code nahi padh sakta, lekin photo sahi pahunchi hai.",
};

/** Speaks a line with the Mac's own voice and returns raw 24 kHz audio. */
function speak(text: string) {
  const dir = mkdtempSync(join(tmpdir(), "voice-mentor-"));
  const file = join(dir, "line.wav");
  try {
    execFileSync("say", ["-o", file, "--data-format=LEI16@24000", text]);
    const wav = readFileSync(file);
    return wav.subarray(wav.indexOf("data") + 8);
  } finally {
    rmSync(dir, { recursive: true });
  }
}
const audio = { hello: speak(LINES.hello), reply: speak(LINES.reply), photo: speak(LINES.photo) };

function handleCall(ws: WebSocket) {
  let threshold = 0.5;
  let speaking = false;
  let loudMs = 0;
  let quietMs = 0;
  let lastItem: string | null = null;
  let greeted = false;
  let photoWaiting = false;

  const send = (type: string, body: object = {}) =>
    ws.send(JSON.stringify({ type, event_id: `event_${randomUUID()}`, ...body }));

  const addItem = (item: Record<string, unknown>) => {
    send("conversation.item.added", { previous_item_id: lastItem, item });
    lastItem = item.id as string;
  };

  function respond(metadata?: object) {
    const kind = photoWaiting ? "photo" : greeted ? "reply" : "hello";
    greeted = true;
    photoWaiting = false;
    const response = { id: `resp_${randomUUID()}`, object: "realtime.response", metadata };
    const item = { id: `item_${randomUUID().slice(0, 20)}`, type: "message", role: "assistant", status: "in_progress", content: [] };
    const at = { response_id: response.id, item_id: item.id, output_index: 0, content_index: 0 };
    send("response.created", { response: { ...response, status: "in_progress", output: [] } });
    send("response.output_item.added", { response_id: response.id, output_index: 0, item });
    addItem(item);
    send("response.content_part.added", { ...at, part: { type: "audio", transcript: "" } });
    for (const word of LINES[kind].split(" ")) send("response.output_audio_transcript.delta", { ...at, delta: `${word} ` });
    // Like the real API, the whole answer arrives faster than it is spoken.
    for (let i = 0; i < audio[kind].length; i += RATE / 5) {
      send("response.output_audio.delta", { ...at, delta: audio[kind].subarray(i, i + RATE / 5).toString("base64") });
    }
    send("response.output_audio.done", at);
    send("response.output_audio_transcript.done", { ...at, transcript: LINES[kind] });
    const done = { ...item, status: "completed", content: [{ type: "output_audio", transcript: LINES[kind] }] };
    send("response.output_item.done", { response_id: response.id, output_index: 0, item: done });
    send("response.done", { response: { ...response, status: "completed", output: [done] } });
  }

  function hear(pcm: Buffer) {
    let sum = 0;
    for (let i = 0; i + 1 < pcm.length; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2;
    const loudness = Math.sqrt(sum / Math.max(1, pcm.length / 2));
    const ms = (pcm.length / 2 / RATE) * 1000;
    // A simple copy of the VAD threshold: 0.2 reacts to almost anything, 0.95 needs a loud voice.
    if (loudness > threshold * 0.06) {
      loudMs += ms;
      quietMs = 0;
    } else {
      quietMs += ms;
      if (quietMs > 200) loudMs = 0;
    }
    if (!speaking && loudMs > 120) {
      speaking = true;
      send("input_audio_buffer.speech_started", { audio_start_ms: 0, item_id: "" });
    } else if (speaking && quietMs > 500) {
      speaking = false;
      const id = `item_${randomUUID().slice(0, 20)}`;
      send("input_audio_buffer.speech_stopped", { audio_end_ms: 0, item_id: id });
      addItem({ id, type: "message", role: "user", status: "completed", content: [{ type: "input_audio", transcript: null }] });
      send("conversation.item.input_audio_transcription.completed", { item_id: id, content_index: 0, transcript: "(aapne kuch bola)" });
      respond();
    }
  }

  send("session.created", { session: { id: `sess_${randomUUID()}`, type: "realtime" } });
  ws.on("message", (raw) => {
    const event = JSON.parse(raw.toString());
    switch (event.type) {
      case "session.update": {
        const vad = event.session?.audio?.input?.turn_detection;
        if (vad?.threshold) {
          threshold = vad.threshold;
          console.log(`Interruption threshold is now ${threshold}`);
        }
        return send("session.updated", { session: event.session });
      }
      case "conversation.item.create": {
        const image = event.item.content?.find((c: { type: string }) => c.type === "input_image");
        if (image) {
          photoWaiting = true;
          console.log(`Photo received (${Math.round((image.image_url.length * 0.75) / 1024)} KB)`);
        }
        return addItem(event.item);
      }
      case "conversation.item.delete":
        return send("conversation.item.deleted", { item_id: event.item_id });
      case "conversation.item.truncate":
        return send("conversation.item.truncated", { ...event, type: "conversation.item.truncated" });
      case "response.create":
        return respond(event.response?.metadata);
      case "input_audio_buffer.append":
        return hear(Buffer.from(event.audio, "base64"));
    }
  });
}

new WebSocketServer({ port: PORT, host: "127.0.0.1" }).on("connection", handleCall);
console.log(`Practice AI ready on port ${PORT}`);
