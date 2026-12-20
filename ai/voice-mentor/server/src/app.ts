import cors from "cors";
import express from "express";
import { config } from "./config.ts";
import { createCall, urlForPhone } from "./token.ts";

export const app = express();
app.use(cors());

app.get("/health", (_req, res) => {
  res.json({ ok: true, practice: Boolean(config.openaiBaseUrl) });
});

// The app never sees an API key. It only gets a token that expires in ten minutes.
app.post("/token", async (req, res) => {
  const { room, token } = await createCall();
  res.json({ url: urlForPhone(config.livekitUrl, req.hostname), room, token });
});
