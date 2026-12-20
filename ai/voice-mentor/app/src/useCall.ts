import { useCallback, useEffect, useRef, useState } from "react";
import { ParticipantKind, Room, RoomEvent, Track, type LocalAudioTrack, type RemoteAudioTrack } from "livekit-client";
import { getToken } from "./api";
import { buzz } from "./haptics";

export type CallStatus = "idle" | "connecting" | "live";
export type MentorState = "initializing" | "idle" | "listening" | "thinking" | "speaking";
export type Sensitivity = "low" | "medium" | "high";
export type Line = { id: string; who: "me" | "mentor"; text: string };
export type CallSummary = { seconds: number; cuts: number; photos: number; lastAnswer?: string };

const newCall = () => ({ startedAt: 0, cuts: 0, photos: 0, lastAnswer: undefined as string | undefined });

const MENTOR_JOIN_TIMEOUT_MS = 20_000;

export function useCall() {
  const roomRef = useRef<Room | null>(null);
  const attempt = useRef(0); // goes up on every start and hang up, so a late result is ignored
  const [status, setStatus] = useState<CallStatus>("idle");
  const [mentor, setMentor] = useState<MentorState>("initializing");
  const [cutAt, setCutAt] = useState(0); // changes every time I stop the mentor
  const [startedAt, setStartedAt] = useState(0);
  const [photo, setPhoto] = useState<string | null>(null);
  const [summary, setSummary] = useState<CallSummary | null>(null);
  const tally = useRef(newCall());
  const [lines, setLines] = useState<Line[]>([]);
  const [muted, setMuted] = useState(false);
  const [sensitivity, setLevel] = useState<Sensitivity>("medium");
  const [voice, setVoice] = useState<RemoteAudioTrack>();
  const [mic, setMic] = useState<LocalAudioTrack>();
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    attempt.current += 1;
    const room = roomRef.current;
    roomRef.current = null;
    setStatus("idle");
    setMentor("initializing");
    const { startedAt: from, ...counts } = tally.current;
    if (from) setSummary({ ...counts, seconds: Math.round((Date.now() - from) / 1000) });
    tally.current = newCall();
    setStartedAt(0);
    setCutAt(0);
    setPhoto(null);
    setMic(undefined);
    setMuted(false);
    setLevel("medium");
    setVoice(undefined);
    return room?.disconnect();
  }, []);

  useEffect(() => () => void reset(), [reset]);

  const start = useCallback(async () => {
    if (roomRef.current) return;
    const mine = ++attempt.current;
    const room = new Room();
    roomRef.current = room;
    setError(null);
    setLines([]);
    setSummary(null);
    setStatus("connecting");

    const fail = (message: string) => {
      if (attempt.current !== mine) return;
      setError(message);
      void reset();
    };

    // The mentor tells us what it is doing through an attribute on its participant.
    let last: string | undefined;
    room.on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) => {
      const state = participant.attributes["lk.agent.state"] as MentorState | undefined;
      if (!participant.isAgent || !state || state === last) return;
      if (!last) {
        tally.current.startedAt = Date.now();
        setStartedAt(Date.now());
      }
      last = state;
      setMentor(state);
      setStatus("live");
    });
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) setVoice(track as RemoteAudioTrack);
    });
    room.on(RoomEvent.Disconnected, () => {
      if (attempt.current === mine) void reset();
    });

    // The server knows for sure when my voice stopped the mentor.
    room.on(RoomEvent.DataReceived, (_data, _from, _kind, topic) => {
      if (topic !== "cut" || attempt.current !== mine) return;
      buzz();
      tally.current.cuts += 1;
      setCutAt(Date.now());
    });

    // Live captions. Chunks of one sentence share a segment id.
    room.registerTextStreamHandler("lk.transcription", async (reader, { identity }) => {
      const id = reader.info.attributes?.["lk.segment_id"] ?? reader.info.id;
      const who = identity === room.localParticipant.identity ? "me" : "mentor";
      let text = "";
      try {
        for await (const chunk of reader) {
          text += chunk;
          if (attempt.current !== mine) return;
          if (who === "mentor") tally.current.lastAnswer = text;
          const line = { id, who, text } as const;
          setLines((old) =>
            old.some((l) => l.id === id) ? old.map((l) => (l.id === id ? line : l)) : [...old, line].slice(-30),
          );
        }
      } catch {
        // The sentence was cut off by an interruption. Keep what we already have.
      }
    });

    try {
      const { url, token } = await getToken();
      if (attempt.current !== mine) return;
      await room.connect(url, token);
      if (attempt.current !== mine) return;
      try {
        const published = await room.localParticipant.setMicrophoneEnabled(true);
        if (attempt.current !== mine) return;
        setMic(published?.audioTrack as LocalAudioTrack | undefined);
      } catch {
        return fail("Mic ki permission chahiye. Settings > Voice Mentor > Microphone on karo.");
      }
      setTimeout(() => {
        if (attempt.current === mine && !last) fail("Mentor ne call nahi uthaya. Laptop pe agent chalu hai?");
      }, MENTOR_JOIN_TIMEOUT_MS);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Call connect nahi hua.");
    }
  }, [reset]);

  const toggleMute = useCallback(async () => {
    const me = roomRef.current?.localParticipant;
    if (!me) return;
    await me.setMicrophoneEnabled(!me.isMicrophoneEnabled);
    setMuted(!me.isMicrophoneEnabled);
  }, []);

  const setSensitivity = useCallback(async (level: Sensitivity) => {
    const room = roomRef.current;
    const agent = room && findMentor(room);
    if (!agent) return;
    try {
      const payload = await room.localParticipant.performRpc({
        destinationIdentity: agent.identity,
        method: "set_sensitivity",
        payload: level,
      });
      setLevel(payload as Sensitivity);
    } catch {
      setError("Setting change nahi hui. Dobara try karo.");
    }
  }, []);

  const sendPhoto = useCallback(async (jpeg: Uint8Array, uri: string) => {
    const room = roomRef.current;
    const agent = room && findMentor(room);
    if (!agent) throw new Error("Call chalu nahi hai.");
    const writer = await room.localParticipant.streamBytes({
      topic: "code-photo",
      name: "code.jpg",
      mimeType: "image/jpeg",
      totalSize: jpeg.length,
      destinationIdentities: [agent.identity],
    });
    await writer.write(jpeg);
    await writer.close();
    tally.current.photos += 1;
    setPhoto(uri);
  }, []);

  return {
    status, mentor, cutAt, startedAt, lines, muted, sensitivity, voice, mic, photo, summary, error,
    start, hangUp: reset, toggleMute, setSensitivity, sendPhoto,
    hidePhoto: () => setPhoto(null), closeSummary: () => setSummary(null),
  };
}

const findMentor = (room: Room) =>
  [...room.remoteParticipants.values()].find((p) => p.kind === ParticipantKind.AGENT);
