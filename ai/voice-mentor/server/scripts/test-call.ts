// Makes one automatic call: listens, interrupts, changes the sensitivity and sends a photo.
// Start the server first (npm run practice or npm run dev), then: npm run test:call -- photo.jpg
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AudioFrame, AudioSource, AudioStream, LocalAudioTrack, Room, RoomEvent, TrackKind, TrackPublishOptions, TrackSource,
  dispose, type RemoteParticipant,
} from "@livekit/rtc-node";
import { config } from "../src/config.ts";

const RATE = 24_000;
const FRAME = RATE / 100; // 10 ms
const LOGO = new URL("../../app/assets/images/hcs-logo.png", import.meta.url);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let state = "";
let agent: RemoteParticipant | undefined;
let lastSound = 0;
const captions = new Map<string, string>(); // one entry per sentence

async function until(what: string, check: () => boolean, ms = 20_000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error(`Timed out: ${what} (mentor is "${state}")`);
    await wait(10);
  }
  console.log(`ok  ${what} (${Date.now() - start} ms)`);
}

/** Uses the Mac's own tools to make a voice clip and a JPEG. */
function inTempDir<T>(work: (dir: string) => T) {
  const dir = mkdtempSync(join(tmpdir(), "voice-mentor-"));
  try {
    return work(dir);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

const voiceClip = (text: string) =>
  inTempDir((dir) => {
    const file = join(dir, "a.wav");
    execFileSync("say", ["-o", file, "--data-format=LEI16@24000", text]);
    const wav = readFileSync(file);
    const pcm = wav.subarray(wav.indexOf("data") + 8);
    const samples = new Int16Array(Math.floor(pcm.length / 2));
    for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2);
    return samples;
  });

const photo = process.argv[2]
  ? readFileSync(process.argv[2])
  : inTempDir((dir) => {
      const file = join(dir, "a.jpg");
      execFileSync("sips", ["-s", "format", "jpeg", LOGO.pathname, "--out", file], { stdio: "ignore" });
      return readFileSync(file);
    });

const res = await fetch(`http://127.0.0.1:${config.port}/token`, { method: "POST" });
const { url, token } = (await res.json()) as { url: string; token: string };
const room = new Room();

room.on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => {
  const next = p.attributes["lk.agent.state"];
  if (!next || next === state) return;
  agent = p as RemoteParticipant;
  state = next;
});
room.on(RoomEvent.TrackSubscribed, async (track) => {
  if (track.kind !== TrackKind.KIND_AUDIO) return;
  for await (const frame of new AudioStream(track, { sampleRate: RATE, numChannels: 1 })) {
    if (frame.data.some((s) => Math.abs(s) > 600)) lastSound = Date.now();
  }
});
room.registerTextStreamHandler("lk.transcription", async (reader, { identity }) => {
  const who = identity.startsWith("phone") ? "me" : "mentor";
  const id = reader.info.attributes?.["lk.segment_id"] ?? reader.info.streamId;
  let text = "";
  try {
    for await (const chunk of reader) captions.set(id, `${who}: ${(text += chunk)}`);
  } catch {
    // Cut off by an interruption. Keep what we have.
  }
});

let cuts = 0;
room.on(RoomEvent.DataReceived, (_data, _from, _kind, topic) => void (topic === "cut" && cuts++));

room.registerByteStreamHandler("lk.agent.session", () => {}); // framework messages we do not need

// The fake phone's microphone: silence, unless there is something to say.
const mic = new AudioSource(RATE, 1, 50); // a short queue, so speech is sent at once
let speech = new Int16Array(0);
let open = true;
async function runMic() {
  while (open) {
    const data = new Int16Array(FRAME);
    data.set(speech.subarray(0, FRAME));
    speech = speech.slice(FRAME);
    await mic.captureFrame(new AudioFrame(data, RATE, 1, FRAME));
  }
}

let failed = false;
try {
  const question = voiceClip("Bhai, use state ke baare mein detail mein samjha do");
  const stop = voiceClip("Ruko ruko, sirf ek example do");

  await room.connect(url, token, { autoSubscribe: true, dynacast: false });
  const options = new TrackPublishOptions();
  options.source = TrackSource.SOURCE_MICROPHONE;
  await room.localParticipant!.publishTrack(LocalAudioTrack.createAudioTrack("mic", mic), options);
  void runMic();

  await until("mentor greets", () => state === "speaking");
  await until("mentor finishes the greeting", () => state === "listening");
  speech = question;
  await until("mentor answers my question", () => state === "speaking");
  await until("I can hear the answer", () => Date.now() - lastSound < 100);
  await wait(1500);

  speech = stop;
  const spokeAt = Date.now();
  await until("mentor stops when I interrupt", () => state === "listening", 4000);
  await until("phone is told to show Ruk gaya", () => cuts === 1, 1000);
  await until("its sound is really gone", () => Date.now() - lastSound > 250, 4000);
  console.log(`    silent ${lastSound - spokeAt} ms after I started talking`);

  await until("mentor answers the new question", () => state === "speaking");
  for (const level of ["low", "high", "medium"]) {
    const reply = await room.localParticipant!.performRpc({
      destinationIdentity: agent!.identity, method: "set_sensitivity", payload: level,
    });
    if (reply !== level) throw new Error(`sensitivity is ${reply}, not ${level}`);
  }
  console.log("ok  sensitivity changes during the call");

  const before = new Set(captions.keys());
  const photoAnswer = () => [...captions].filter(([id, text]) => !before.has(id) && text.startsWith("mentor")).map(([, text]) => text).join(" ");
  await room.localParticipant!.sendBytes(photo, { topic: "code-photo", name: "code.jpg", mimeType: "image/jpeg" });
  await until("old answer is dropped for the photo", () => state !== "speaking", 5000);
  await until("mentor talks about the photo", () => state === "speaking");
  if (cuts !== 1) throw new Error(`The photo was counted as an interruption (${cuts})`);
  await until("mentor finishes", () => state === "listening" && photoAnswer() !== "", 40_000);
  console.log(`    about the photo: ${photoAnswer()}`);
} catch (error) {
  failed = true;
  console.error("FAILED:", error instanceof Error ? error.message : error);
}
open = false;
console.log(`\n${[...captions.values()].join("\n")}`);
await room.disconnect();
await dispose();
process.exit(failed ? 1 : 0);
