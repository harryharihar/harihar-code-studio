import { NativeModules } from "react-native";

const PORT = 3010;

/** In development the app's code is loaded from the laptop, so the token server is at the same address. */
function serverUrl() {
  if (process.env.EXPO_PUBLIC_SERVER_URL) return process.env.EXPO_PUBLIC_SERVER_URL;
  const loadedFrom: string | undefined = NativeModules.SourceCode?.getConstants?.().scriptURL;
  const laptop = loadedFrom?.match(/^https?:\/\/([^:/]+)/)?.[1] ?? "localhost";
  return `http://${laptop}:${PORT}`;
}

export async function getToken(): Promise<{ url: string; token: string }> {
  const url = serverUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${url}/token`, { method: "POST", signal: controller.signal });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return await res.json();
  } catch {
    throw new Error(`Server nahi mila (${url}). Laptop pe server chalu hai? Dono same Wi-Fi pe hain?`);
  } finally {
    clearTimeout(timer);
  }
}
