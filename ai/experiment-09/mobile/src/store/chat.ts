import { randomUUID } from "expo-crypto";
import { create } from "zustand";
import { ApiError, del, open as openPublic, post, reachable, stream } from "@/api/client";
import { local } from "@/db/local";
import type { Conversation, Meta, Msg, RemoteConfig, Status } from "@/types";

// State: one notebook for the whole app. Every screen reads and writes here,
// so switching screens never stops or loses an answer.
type S = {
  conversations: Conversation[]; current: string | null; messages: Msg[]; online: boolean; toast: string | null; busy: string | null; startedAt: number;
  boot: (online: boolean) => void; open: (id: string) => void; newChat: () => void; removeChat: (id: string) => void;
  send: (text: string) => void; stop: () => void; retry: (id: string) => void;
  flush: () => Promise<void>; setOnline: (v: boolean) => void; say: (t: string | null) => void;
  // Experiment 09
  cfg: RemoteConfig; demoInfo: string | null; demoScroll: boolean; loadConfig: () => Promise<void>; rate: (id: string, rating: 1 | -1) => void; wipe: () => Promise<boolean>;
};
const DEFAULT_CFG: RemoteConfig = { features: { studyPlan: true, travel: true, explain: true }, banner: null };

let stopper: AbortController | null = null; // the Stop button
let conn: AbortController | null = null;    // the current connection (cut when the internet goes)
let flushing = false;
let poll: ReturnType<typeof setInterval> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((ok, fail) => {
  const t = setTimeout(ok, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); fail(new Error("stopped")); }, { once: true });
});

export const useChat = create<S>((set, get) => {
  const put = (m: Msg, save = true) => {
    if (save) local.save(m);
    if (m.conversationId !== get().current) return;
    set((s) => ({ messages: s.messages.some((x) => x.id === m.id) ? s.messages.map((x) => (x.id === m.id ? m : x)) : [...s.messages, m] }));
  };
  const status = (m: Msg, st: Status, error: string | null = null) => { const n = { ...m, status: st, error }; put(n); return n; };
  const drop = (m: Msg) => { local.remove(m.id); set((s) => ({ messages: s.messages.filter((x) => x.id !== m.id) })); };

  // Turns the server's events into what you see on screen.
  function handle(a: { m: Msg }, e: any) {
    const up = (patch: Partial<Msg>, meta: Partial<Meta> = {}, save = false) => { a.m = { ...a.m, ...patch, meta: { ...a.m.meta, reconnecting: false, ...meta } }; put(a.m, save); };
    switch (e.t) {
      case "context": up({}, { context: e.messages, summary: e.summary }); break;
      case "resume": up({ text: e.text }); break; // joined again after a broken connection: here is everything so far
      case "delta": up({ text: a.m.text + e.text }); break;
      case "done": up({ text: e.text, status: e.stopped ? "stopped" : "done" }, {
        usage: e.usage, ms: e.ms, firstMs: e.firstMs, model: e.model, cached: e.cached, stopped: e.stopped, estimated: e.estimated, context: e.context ?? a.m.meta.context, summary: e.summary ?? a.m.meta.summary,
        traceId: e.traceId, promptVersion: e.promptVersion, provider: e.provider, fallback: e.fallback, blocked: e.blocked, spans: e.spans, redacted: e.redacted, guarded: e.guarded,
      }, true); break;
      case "error": throw new ApiError(e.code, e.error);
    }
  }

  async function deliver(q: Msg): Promise<"ok" | "offline" | "failed"> {
    const user = status(q, "sending");
    const a = { m: { id: randomUUID(), conversationId: q.conversationId, role: "assistant", text: "", status: "streaming", meta: {}, createdAt: Date.now() } as Msg };
    stopper = new AbortController();
    set({ busy: q.conversationId, startedAt: Date.now() });
    put(a.m, false);
    let reached = false; // the server has the message
    const onEvent = (e: any) => { if (!reached) { reached = true; status(user, "done"); } handle(a, e); };
    try {
      for (let attempt = 0; ; attempt++) {
        conn = new AbortController();
        const stopNow = () => conn?.abort();
        stopper.signal.addEventListener("abort", stopNow, { once: true });
        try {
          await stream("/chat", { clientId: q.id, conversationId: q.conversationId, text: q.text }, onEvent, conn.signal);
          return "ok";
        } catch (err: any) {
          if (stopper.signal.aborted) throw err;
          const lost = conn.signal.aborted || err?.code === "offline";
          if (!lost || !reached) throw lost ? new ApiError("offline", "No connection.") : err;
          // The connection broke in the middle of the answer. Keep what we have and join again with the same id.
          a.m = { ...a.m, meta: { ...a.m.meta, reconnecting: true } }; put(a.m, false);
          while (!get().online) await sleep(500, stopper.signal);           // wait for the internet
          await sleep(Math.min(8000, 1000 * 2 ** attempt), stopper.signal);  // retry with backoff: 1 s, 2 s, 4 s, 8 s
        } finally { stopper.signal.removeEventListener("abort", stopNow); }
      }
    } catch (err) {
      if (stopper.signal.aborted) {
        post("/chat/stop", { clientId: q.id }).catch(() => {}); // tell the kitchen to stop too, so the bill stops
        status(user, "done");
        a.m = { ...a.m, status: "stopped", meta: { ...a.m.meta, stopped: true, reconnecting: false } };
        if (a.m.text) put(a.m); else drop(a.m);
        return "ok";
      }
      const e = err as ApiError;
      drop(a.m);
      if (e.code === "offline") { status(user, "queued"); return "offline"; }
      if (e.code === "slow_down" || e.code === "daily_limit" || e.code === "ai_down") get().say(e.message);
      status(user, "failed", e.message);
      return "failed";
    } finally { stopper = null; conn = null; set({ busy: null }); }
  }

  // While something waits in the queue and the phone says it is online, keep checking the server.
  function watch() {
    poll ??= setInterval(async () => {
      if (!local.waiting().length) { clearInterval(poll!); poll = null; return; }
      if (get().online && !flushing && (await reachable())) get().flush();
    }, 3000);
  }

  return {
    conversations: [], current: null, messages: [], online: true, toast: null, busy: null, startedAt: 0, cfg: DEFAULT_CFG, demoInfo: null, demoScroll: false,
    // Remote config: switches that live on the server. Read at start and again before each message.
    loadConfig: async () => { try { set({ cfg: { ...DEFAULT_CFG, ...(await openPublic("/config")) } }); } catch {} },
    // 👍 / 👎 goes to the team with the trace id, so they know which prompt version and model made this answer.
    rate: (id, rating) => {
      const m = get().messages.find((x) => x.id === id);
      if (!m?.meta.traceId) return;
      put({ ...m, meta: { ...m.meta, rating } });
      post("/feedback", { traceId: m.meta.traceId, rating }).catch(() => {});
    },
    // "Delete my data": the server forgets this user, and so does the phone.
    wipe: async () => {
      try { await del("/me"); } catch { return false; }
      for (const c of local.conversations()) local.removeConversation(c.id);
      set({ conversations: [], current: null, messages: [] });
      return true;
    },
    boot: (online) => {
      get().loadConfig();
      local.recover();
      const conversations = local.conversations();
      const current = conversations[0]?.id ?? null;
      set({ online, conversations, current, messages: current ? local.messages(current) : [] });
      if (local.waiting().length) { watch(); get().flush(); } // sync: anything left in the queue goes now
    },
    open: (id) => set({ current: id, messages: local.messages(id) }),
    newChat: () => set({ current: null, messages: [] }),
    removeChat: (id) => {
      local.removeConversation(id);
      set((s) => ({ conversations: local.conversations(), ...(s.current === id ? { current: null, messages: [] } : {}) }));
    },
    send: (raw) => {
      const text = raw.trim();
      if (!text) return;
      let id = get().current;
      if (!id) { id = randomUUID(); set({ current: id, messages: [] }); }
      const m: Msg = { id: randomUUID(), conversationId: id, role: "user", text, status: "queued", meta: {}, createdAt: Date.now() };
      const known = local.conversations().find((c) => c.id === id);
      local.saveConversation({ id, title: known?.title ?? text.slice(0, 48), updatedAt: Date.now() });
      put(m);                                   // 1. written in the phone's diary
      set({ conversations: local.conversations() });
      get().flush();                            // 2. then the network, if there is one
      get().loadConfig();
    },
    flush: async () => {
      if (flushing || !get().online) { if (local.waiting().length) watch(); return; }
      flushing = true;
      try {
        for (let q = local.waiting()[0]; q && get().online; q = local.waiting()[0]) {
          const r = await deliver(q);
          if (r === "offline") { watch(); break; }
        }
      } finally { flushing = false; }
    },
    stop: () => stopper?.abort(),
    retry: (id) => { const m = get().messages.find((x) => x.id === id); if (m) { status(m, "queued"); get().flush(); } },
    setOnline: (v) => {
      if (v === get().online) return;
      set({ online: v });
      if (v) get().flush();
      else { conn?.abort(); if (local.waiting().length) watch(); } // internet gone: cut the line now
    },
    say: (t) => { set({ toast: t }); if (toastTimer) clearTimeout(toastTimer); if (t) toastTimer = setTimeout(() => set({ toast: null }), 4500); },
  };
});
