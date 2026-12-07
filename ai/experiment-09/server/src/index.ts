import "dotenv/config";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDB } from "./db";
import { fakeProviders } from "./fake";
import { openaiProviders } from "./llm";
import { purgeOld } from "./privacy";

async function main() {
  const fake = process.env.AI_FAKE === "1";
  // Secrets come from the environment (server settings), never from the code.
  if (!fake) for (const k of ["OPENAI_API_KEY", "CHAT_MODEL", "JWT_SECRET", "ADMIN_KEY"]) if (!process.env[k]) throw new Error(`${k} is missing from .env`);
  if (fake) process.env.ADMIN_KEY ||= "practice";
  const db = await openDB();
  await loadConfig(db);
  await purgeOld(db);                                          // retention: old chats and logs go by themselves
  setInterval(() => purgeOld(db).catch(() => {}), 60 * 60_000).unref();
  const providers = fake ? fakeProviders() : openaiProviders();
  const port = Number(process.env.PORT || 3008);
  createApp(db, providers).listen(port, "0.0.0.0", () => {
    console.log(`AI gateway on http://localhost:${port} · ${process.env.APP_ENV || "production"} · ${fake ? "PRACTICE MODE, scripted answers" : providers.primary.model}`);
    console.log(`Control Room: http://localhost:${port}/console${fake ? "  (admin key: practice)" : ""}`);
  });
}
main().catch((e) => { console.error(e.message); process.exit(1); });
