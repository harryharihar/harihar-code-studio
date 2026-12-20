// Starts the local LiveKit server on this laptop's Wi-Fi address so a real phone can reach it.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { config } from "../src/config.ts";

const host = new URL(config.livekitUrl).hostname;
if (host !== "localhost" && host !== "127.0.0.1") {
  console.log(`Using LiveKit at ${host}, so no local server is needed.`);
  process.exit(0);
}

const nets = networkInterfaces();
const wifi = [...(nets.en0 ?? []), ...Object.values(nets).flat()].find(
  (net) => net && net.family === "IPv4" && !net.internal,
);
const ip = wifi?.address ?? "127.0.0.1";
console.log(`LiveKit on ws://${ip}:7880`);

const args = ["--dev", "--bind", "0.0.0.0", "--node-ip", ip, "--config-body", "logging: { level: warn }"];
const child = spawn("livekit-server", args, { stdio: "inherit" });
child.on("error", () => {
  console.error("livekit-server is not installed. Run: brew install livekit");
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
