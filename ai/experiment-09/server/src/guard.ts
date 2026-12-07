import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { DB } from "./db";
import { tokensToday } from "./usage";

// The phone never sees the OpenAI key. It gets an entry pass (auth token) that only works on this server
// and runs out after a short time. The app quietly asks for a new one when it does.
const secret = () => process.env.JWT_SECRET || "dev-only-secret";
export const perMinute = () => Number(process.env.MESSAGES_PER_MINUTE || 10);
export const perDay = () => Number(process.env.TOKENS_PER_DAY || 200_000);
export const passMinutes = () => Number(process.env.PASS_MINUTES || 60);

// Silent device sign-in: the phone keeps a random device id, the server turns it into a short-lived pass.
export async function newPass(db: DB, deviceId: string) {
  await db.q("INSERT INTO users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING", [deviceId]);
  return jwt.sign({ sub: deviceId }, secret(), { expiresIn: Math.max(1, Math.round(passMinutes() * 60)), algorithm: "HS256" });
}

export function needPass(req: Request, res: Response, next: NextFunction) {
  try {
    const raw = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const p = jwt.verify(raw, secret(), { algorithms: ["HS256"] }) as jwt.JwtPayload;
    res.locals.userId = p.sub as string;
    next();
  } catch {
    res.status(401).json({ code: "no_pass", error: "Please sign in again." });
  }
}

// Rate limit: a few messages per minute for each person. A retry of the SAME message (same client id) is free.
const hits = new Map<string, { at: number; id: string }[]>();
export function resetLimits() { hits.clear(); }

export function limit(db: DB) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = res.locals.userId as string, now = Date.now(), cid = String(req.body?.clientId ?? "");
      const recent = (hits.get(user) ?? []).filter((h) => now - h.at < 60_000);
      if (cid && recent.some((h) => h.id === cid)) { next(); return; }
      if (recent.length >= perMinute()) {
        const wait = Math.ceil((60_000 - (now - recent[0].at)) / 1000);
        res.status(429).json({ code: "slow_down", error: `Thoda ruk jaiye. ${wait} second baad bhejiye.`, retryAfter: wait });
        return;
      }
      // Daily budget: once today's tokens are used up, nothing more goes to the AI.
      if ((await tokensToday(db, user)) >= perDay()) {
        res.status(429).json({ code: "daily_limit", error: "Aaj ka budget khatam ho gaya. Kal phir se try kijiye." });
        return;
      }
      recent.push({ at: now, id: cid });
      hits.set(user, recent);
      next();
    } catch (e) { next(e); }
  };
}
