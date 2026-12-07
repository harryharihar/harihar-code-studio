import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useChat } from "@/store/chat";

// DEVELOPMENT ONLY: a remote control for recording the demo video.
// e.g. xcrun simctl openurl booted "com.hariharcodestudio.assistant.production://demo?send=hi&new=1"
// In a release build this screen does nothing and goes home.
export default function Demo() {
  const p = useLocalSearchParams<{ send?: string; new?: string; tab?: string; info?: string; rate?: string; wipe?: string; scroll?: string }>();
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (!__DEV__) { setTo("/home"); return; }
    const s = useChat.getState();
    const lastAI = () => [...useChat.getState().messages].reverse().find((m) => m.role === "assistant" && m.status !== "streaming");
    if (p.new) s.newChat();
    if (p.send) s.send(String(p.send));
    if (p.rate) { const m = lastAI(); if (m) s.rate(m.id, Number(p.rate) > 0 ? 1 : -1); }
    if (p.info) { const m = p.info === "close" ? null : lastAI(); useChat.setState({ demoInfo: m ? m.id : "close" }); }
    if (p.wipe) s.wipe();
    if (p.scroll) setTimeout(() => useChat.setState({ demoScroll: true }), 1500); // after the screen has loaded
    if (p.tab === "home") s.loadConfig();
    setTo(p.tab === "home" ? "/home" : p.tab === "profile" ? "/profile" : "/");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return to ? <Redirect href={to as any} /> : null;
}
