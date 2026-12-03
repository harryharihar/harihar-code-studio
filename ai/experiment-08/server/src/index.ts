import "dotenv/config";
import { createApp } from "./app";
import { openDB } from "./db";
import { fakeLLM } from "./fake";
import { openaiLLM } from "./llm";

async function main() {
  const fake = process.env.AI_FAKE === "1";
  if (!fake) for (const k of ["OPENAI_API_KEY", "CHAT_MODEL", "JWT_SECRET"]) if (!process.env[k]) throw new Error(`${k} is missing from .env`);
  const db = await openDB();
  const port = Number(process.env.PORT || 3008);
  createApp(db, fake ? fakeLLM() : openaiLLM()).listen(port, "0.0.0.0", () =>
    console.log(`AI gateway on http://localhost:${port} (${fake ? "PRACTICE MODE, scripted answers" : process.env.CHAT_MODEL})`));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
