# Experiment 08 — Mobile AI Architecture

**Offline-First AI Assistant**: a React Native app that keeps working with no internet. It streams answers word by word, and it never puts the AI key on the phone.

```
Phone (client)                         AI gateway (our server)                  AI model
┌──────────────────────────┐   SSE    ┌──────────────────────────────┐        ┌──────────┐
│ Zustand  (state)         │ ───────► │ entry pass (auth token)      │ ─────► │ OpenAI   │
│ SQLite   (diary + queue) │ ◄─────── │ rate limit · daily budget    │ ◄───── │ Responses│
│ sync when online         │          │ context + summary · cache    │        └──────────┘
└──────────────────────────┘          │ idempotency · usage register │
                                      │ PostgreSQL · API key in .env │
                                      └──────────────────────────────┘
```

## What it shows

| Topic | Where in the code |
|---|---|
| Client · server · AI gateway | `server/src/app.ts` (the only door), `server/src/llm.ts` (the only file that talks to OpenAI) |
| Streaming (SSE) + Stop that also stops the AI | `server/src/app.ts` `openStream`, `server/src/chat.ts` `stopRun`, `mobile/src/api/client.ts` `stream` |
| Connection lost mid-answer → answer finishes on the server, phone joins again with backoff | `server/src/chat.ts` `runs` / `follow`, `mobile/src/store/chat.ts` `deliver` |
| AI forgets → app sends history, summary when the chat grows (context window) | `server/src/chat.ts` `context` |
| State shared by every screen | `mobile/src/store/chat.ts` (Zustand) |
| Offline-first: SQLite diary, queue, auto-sync on reconnect and on app start | `mobile/src/db/local.ts`, `mobile/src/store/chat.ts` `flush` |
| Idempotency key: same message twice = one answer, one bill | `server/src/db.ts` `one_message_once`, `server/src/chat.ts` |
| Cache: same stand-alone question = saved answer, 0 tokens | `server/src/chat.ts`, table `answer_cache` |
| Entry pass that runs out, rate limit, daily budget | `server/src/guard.ts` |
| Usage register + Profile screen | `server/src/usage.ts`, `mobile/app/(tabs)/profile.tsx` |

## Run it

You need Node 22+ and Xcode (iOS simulator) or Android Studio.

```bash
# 1. the server (AI gateway)
cd server
npm install
cp .env.example .env          # put your OpenAI key in .env, or use practice mode below
npm run dev                   # real AI, needs OPENAI_API_KEY + CHAT_MODEL in .env
npm run demo                  # practice mode: scripted Hinglish answers, no key, no cost
npm test                      # 14 tests

# 2. the app
cd ../mobile
npm install
npx expo run:ios              # or: npx expo run:android
```

The app finds the server on the computer that runs Expo, using port 3008. To use another server, set `EXPO_PUBLIC_API_URL`.

`npm run fresh` (in `server/`) clears chats, saved answers and usage. Run it before recording.

## Try these

1. Turn the Mac's Wi-Fi off and send a message. It waits with a clock. Close the app, turn Wi-Fi on and open the app again. The message goes by itself.
2. Ask for a poem (`maa ke liye 4 line ki kavita`). Press **Stop** halfway. On another try, turn Wi-Fi off halfway: the half poem stays, and it finishes when Wi-Fi is back.
3. Send `Kal maa ka birthday hai`, then `Unko meetha pasand nahi, cake ki jagah kya laoon?`. The chip shows how many earlier messages were sent.
4. Start a new chat and ask the same first question again. You get a **Saved answer · 0 tokens**.
5. Send messages very fast. The app says **Thoda ruk jaiye**.
6. **Profile** shows today's budget, AI answers, saved answers and the total cost.
