import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { fetch as streamFetch } from "expo/fetch";

// The phone only knows our own server (the AI gateway). It never holds the OpenAI key.
// In development the server runs on the same computer as Expo; a release build on the simulator uses localhost.
const host = Constants.expoConfig?.hostUri?.split(":")[0];
export const API = process.env.EXPO_PUBLIC_API_URL ?? `http://${host ?? "localhost"}:3008`;

export class ApiError extends Error {
  constructor(public code: string, message: string, public status = 0, public retryAfter?: number) { super(message); }
}

// Silent sign-in: a random device id stays on the phone; the server gives a short-lived entry pass for it.
let pass: string | null = null;
async function deviceId() {
  let d = await SecureStore.getItemAsync("device").catch(() => null);
  if (!d) { d = randomUUID(); await SecureStore.setItemAsync("device", d).catch(() => {}); }
  return d;
}
async function getPass(fresh = false): Promise<string> {
  if (pass && !fresh) return pass;
  const r = await fetch(`${API}/auth/device`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: await deviceId() }) });
  if (!r.ok) throw new ApiError("server", "Couldn't sign in.", r.status);
  pass = (await r.json()).token as string;
  return pass;
}

async function send(path: string, init: any, retry = true): Promise<any> {
  let res: any;
  try {
    const token = await getPass();
    res = await streamFetch(`${API}${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  } catch (e: any) {
    if (init.signal?.aborted) throw e;
    if (e instanceof ApiError) throw e;
    throw new ApiError("offline", "No connection.");
  }
  if (res.status === 401 && retry) { await getPass(true); return send(path, init, false); } // pass ran out: get a new one
  if (!res.ok) {
    const d = await res.json().catch(() => null);
    throw new ApiError(d?.code ?? "server", d?.error ?? "Something went wrong.", res.status, d?.retryAfter);
  }
  return res;
}

export const post = async (path: string, body: object) => (await send(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
export const get = async (path: string) => (await send(path, { method: "GET" })).json();
export const del = async (path: string) => (await send(path, { method: "DELETE" })).json();
// Public reads (no sign-in): remote config and the status card.
export async function open(path: string) {
  const r = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(4000) as any });
  if (!r.ok) throw new ApiError("server", "Server not reachable.", r.status);
  return r.json();
}

export async function reachable() {
  try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) as any })).ok; } catch { return false; }
}

// Streaming (SSE): read the answer piece by piece while it is still being written.
export async function stream(path: string, body: object, onEvent: (e: any) => void, signal?: AbortSignal) {
  const res = await send(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "", ended = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const line = buffer.slice(0, cut); buffer = buffer.slice(cut + 2);
      if (!line.startsWith("data: ")) continue;
      const e = JSON.parse(line.slice(6));
      if (e.t === "done" || e.t === "error") ended = true;
      onEvent(e);
    }
  }
  if (!ended && !signal?.aborted) throw new ApiError("offline", "The connection broke.");
}
