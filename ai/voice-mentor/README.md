# 🎙 Voice Mentor

### Live Voice AI with LiveKit: an AI you can interrupt

![React Native](https://img.shields.io/badge/React_Native-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Expo](https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white)
![LiveKit](https://img.shields.io/badge/LiveKit-1F35FF?style=for-the-badge&logo=livekit&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=for-the-badge&logo=openai&logoColor=white)

Most voice bots work like a walkie talkie: you speak, you wait, it speaks, and you cannot stop it. Voice Mentor works like a **phone call**.

You call an AI coding mentor from a React Native app and talk in Hinglish. Say *"ruko"* in the middle of its answer and it **stops and listens**. Tap **Dekho**, send a photo of your code, and it tells you the mistake. LiveKit carries the voices, OpenAI Realtime does the thinking and speaking, and your API key never leaves the server.

```text
YOU       Bhai, useState kya hota hai?
MENTOR    Dekho, useState component ki memory hai. Jab bhi value badalti hai, React...
YOU       Ruko ruko, sirf ek example do.          → the voice stops, the screen says "Ruk gaya"
MENTOR    Ek counter socho...
YOU       (taps Dekho and sends a photo of the code)
MENTOR    useEffect me dependency array missing hai...
```

---

## 📑 Table of Contents

- [Core Concept](#-core-concept)
- [Architecture](#-architecture)
- [How We Used LiveKit](#-how-we-used-livekit)
- [How It Works, Step by Step](#-how-it-works-step-by-step)
- [The Code](#-the-code)
- [Project Structure](#-project-structure)
- [Setup](#-setup)
- [Run on a Real iPhone](#-run-on-a-real-iphone)
- [Practice Mode](#-practice-mode-no-key-no-cost)
- [Commands](#-commands)
- [Find Errors in VS Code](#-find-errors-in-vs-code)
- [Troubleshooting](#-troubleshooting)
- [Cost and Security](#-cost-and-security)
- [What We Learned](#-what-we-learned)
- [About Harihar Code Studio](#-about-harihar-code-studio)

---

## 💡 Core Concept

> **LiveKit is the phone line. OpenAI is the brain. LiveKit has no AI in it.**

| | Normal voice bot | Voice Mentor |
| --- | --- | --- |
| Works like | a walkie talkie | a phone call |
| Audio | record, upload, wait, play | flows both ways all the time |
| While the AI speaks | your mic is ignored | your mic stays open |
| You say "ruko" | it keeps talking | it stops and answers the new request |

---

## 🏗 Architecture

```text
📱 iPhone app (Expo)  ◀──  LiveKit room  ──▶  🖥 Node agent  ◀──▶  🤖 OpenAI Realtime
   your mic + speaker      audio both ways      joins the call       listens, thinks, speaks
   captions, Dekho                              passes the audio
        │
        └── POST /token ──▶  🔑 Node token server  (a pass that expires in ten minutes)
```

`npm run dev` starts three programs: the LiveKit server, the token server and the agent.

---

## 📞 How We Used LiveKit

The words you need first:

| LiveKit word | Simple meaning | In this app |
| --- | --- | --- |
| **Room** | the call itself | a new one for every call, named `call-<random id>` |
| **Participant** | someone in the call | your phone and the AI agent |
| **Track** | one stream of audio | your mic, and the mentor's voice |
| **Token** | the pass to enter one room | made by our server with the LiveKit secret |
| **Agent** | a program that joins the room like a person | `server/src/agent.ts` |

Every LiveKit feature we used, and why:

| Feature | What we use it for | Where |
| --- | --- | --- |
| `AccessToken` | lets one phone into one room | `server/src/token.ts` |
| `RoomAgentDispatch` | the token also asks our agent to join that room | `server/src/token.ts` |
| `registerGlobals()` | sets up WebRTC and the iPhone's audio before anything else | `app/index.ts` |
| `room.connect()`, `setMicrophoneEnabled()` | join the call, open the mic, mute | `app/src/useCall.ts` |
| `voice.AgentSession` | connects the room's audio to OpenAI Realtime | `server/src/agent.ts` |
| Agent state attribute | shows *listening*, *thinking* or *speaking* on screen | `app/src/useCall.ts` |
| Text stream | live captions | `app/src/useCall.ts` |
| Data message (`cut`) | tells the app that your voice stopped the mentor | `agent.ts` → `useCall.ts` |
| RPC (`set_sensitivity`) | changes Low / Medium / High during the call | `useCall.ts` → `agent.ts` |
| Byte stream (`code-photo`) | sends the Dekho photo to the agent | `useCall.ts` → `agent.ts` |

The packages:

| Folder | Package | Job |
| --- | --- | --- |
| `app` | `livekit-client` | rooms, tracks, RPC and streams |
| `app` | `@livekit/react-native` | makes the client work in React Native |
| `app` | `@livekit/react-native-webrtc` | the native WebRTC audio |
| `app` | `@livekit/react-native-expo-plugin` | sets up the native project for Expo |
| `server` | `livekit-server-sdk` | creates tokens |
| `server` | `@livekit/agents` | runs the agent and the voice session |
| `server` | `@livekit/agents-plugin-openai` | connects the agent to OpenAI Realtime |
| `server` | `@livekit/rtc-node` | WebRTC for Node |

> [!NOTE]
> LiveKit is open source. Here it runs on your own laptop, so you need no LiveKit account.

---

## 🔄 How It Works, Step by Step

```mermaid
sequenceDiagram
    participant App as 📱 App
    participant Srv as 🔑 Token server
    participant LK as 📞 LiveKit room
    participant Ag as 🖥 Agent
    participant AI as 🤖 OpenAI Realtime

    App->>Srv: POST /token
    Srv-->>App: url, room, token
    App->>LK: connect and open the mic
    LK->>Ag: a phone is waiting, join this room
    Ag->>AI: open a realtime session with the mentor prompt
    AI-->>App: greeting (audio through the agent and LiveKit)
    App->>AI: your voice (the same way back)
    AI-->>App: answer and captions
    Note over App,AI: You say "ruko" while the mentor is speaking
    AI-->>Ag: speech started
    Ag->>Ag: stop playing the old answer
    Ag-->>App: "cut" message, red screen and vibration
    AI-->>App: a new, short answer
```

1. **Tap "Call karo".** The app asks our server for a token. The token opens one room and expires in ten minutes.
2. **Join the room.** The app connects to LiveKit and opens the mic. The same token calls the agent into the room.
3. **The mentor answers.** The agent opens an OpenAI Realtime session with the prompt in `prompt.ts` and greets you.
4. **You talk.** Audio goes in and comes out as a stream. There is no record button.
5. **You interrupt.** OpenAI's voice activity detection (VAD) hears you. The agent stops the old answer and sends the `cut` message.
6. **Choose the sensitivity.** Low, Medium or High changes how sure the VAD must be before it stops the mentor.
7. **Tap Dekho.** The app takes one photo, makes it smaller and sends it. The agent adds it as the newest message and asks for the mistake. It never sends live video.
8. **Hang up.** The app shows the call time, how often you interrupted, the photos sent and the mentor's last answer.

---

## 🧩 The Code

**1. The token calls the agent into the room** (`server/src/token.ts`)

```ts
token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
token.roomConfig = new RoomConfiguration({
  maxParticipants: 2,
  emptyTimeout: 30,
  agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
});
```

**2. The app joins the call** (`app/src/useCall.ts`, shortened)

```ts
const { url, token } = await getToken();
await room.connect(url, token);
await room.localParticipant.setMicrophoneEnabled(true);
```

**3. The agent connects the room to OpenAI** (`server/src/agent.ts`, shortened)

```ts
const session = new voice.AgentSession({
  llm: model, // OpenAI Realtime
  turnHandling: { turnDetection: "realtime_llm" }, // OpenAI decides when you start and stop talking
});
await session.start({ agent: mentor, room: ctx.room });
```

**4. The setting that makes interruption work** (`server/src/sensitivity.ts`)

```ts
const THRESHOLD: Record<Sensitivity, number> = { low: 0.95, medium: 0.6, high: 0.2 };
```

| Level | What interrupts the mentor |
| --- | --- |
| Low | only a loud, clear voice. "Ruko" is often missed |
| **Medium** (default) | a normal voice, but not a fan |
| High | almost any sound, even a fan |

---

## 🗂 Project Structure

```text
voice-mentor/
├── README.md                ← this file
├── .vscode/                 ← tasks and debug settings
├── server/
│   ├── .env.example         ← copy to .env and add your key
│   ├── src/
│   │   ├── app.ts           ← /token and /health
│   │   ├── token.ts         ← the pass for one call
│   │   ├── agent.ts         ← the AI that joins the call
│   │   ├── prompt.ts        ← how the mentor talks
│   │   ├── sensitivity.ts   ← Low / Medium / High
│   │   └── recording.ts     ← optional call recordings
│   ├── scripts/             ← local LiveKit, practice AI, automatic test call
│   └── test/
└── app/
    ├── index.ts             ← LiveKit starts here
    ├── src/
    │   ├── App.tsx          ← the screens
    │   ├── useCall.ts       ← the whole call: room, captions, mute, photo
    │   ├── api.ts           ← asks the server for a token
    │   └── ui/              ← line, camera, sensitivity, summary
    ├── modules/call-haptics ← vibration during a call (iOS)
    └── patches/             ← applied by npm install
```

---

## ⚙ Setup

### 1. What you need

| Tool | Version | For |
|---|---|---|
| Mac with Xcode | Xcode 26 (tested with 26.2) | Building the iPhone app |
| Node.js | 22 or newer | Server and app tools |
| Homebrew | any | Installing LiveKit |
| LiveKit server | latest | The phone line. Runs on your laptop, no account needed |
| iPhone and cable | tested on iOS 27 | The real test. The simulator is fine for a first look |
| OpenAI API key with credit | - | Real AI only. Practice mode needs no key |
| ffmpeg | any | Optional. Only for saving call recordings |

### 2. Get the code

```sh
git clone https://github.com/harryharihar/harihar-code-studio.git
cd harihar-code-studio/ai/voice-mentor
```

### 3. Install the server

```sh
brew install livekit

cd server
npm install
cp .env.example .env
```

Open `server/.env` and put your key after `OPENAI_API_KEY=`. Create one at https://platform.openai.com/api-keys. The other values already work.

| Variable | Default | What it does |
|---|---|---|
| `OPENAI_API_KEY` | empty | Your key. It stays on the server |
| `REALTIME_MODEL` | `gpt-realtime-2.1` | The OpenAI Realtime model |
| `REALTIME_VOICE` | `marin` | The mentor's voice |
| `LIVEKIT_URL` | `ws://localhost:7880` | Local LiveKit, or your LiveKit Cloud URL |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | `devkey`, `secret` | LiveKit's public development values. They only work with the local server |
| `PORT` | `3010` | Token server port |
| `MAX_CALL_MINUTES` | `10` | Every call hangs up after this |
| `RECORDINGS_DIR` | empty (off) | A folder for saving both voices of each call. Needs `ffmpeg` |

To use LiveKit Cloud, put its URL, key and secret in `server/.env`.

### 4. Install the app

```sh
cd ../app
npm install      # also applies the patch in patches/
```

The app finds your laptop by itself. Only if it cannot, copy `app/.env.example` to `app/.env` and set `EXPO_PUBLIC_SERVER_URL` to your laptop's address.

---

## 📱 Run on a Real iPhone

1. Connect the iPhone with a cable, unlock it and tap **Trust**. Turn on **Settings > Privacy & Security > Developer Mode**.
2. Put the iPhone and the laptop on the same Wi-Fi.
3. Start the server and leave it running:
   ```sh
   cd server && npm run dev
   ```
4. In a second terminal, install the app and choose your iPhone. The first build is slow.
   ```sh
   cd app && npm run ios:phone
   ```
5. If the iPhone says the developer is not trusted, open **Settings > General > VPN & Device Management** and trust your Apple account.
6. Allow **Local Network**, **Microphone** and **Camera** when the phone asks.

Next time, run only the server and `npm start` in `app`, then open the app on the phone. Build again only after changing `app.json` or a native package.

**Signing.** A free Apple account works, but the app stops opening after 7 days and has to be installed again. If Xcode says the bundle id is taken, change `ios.bundleIdentifier` in `app/app.json` to your own and delete the generated `app/ios` folder.

**Simulator.** `cd app && npm run ios`. The camera and echo cancellation need a real phone.

**Android.** The project has Android settings, but it has not been tested on Android yet.

Expo Go does not work, because LiveKit has native code.

---

## 🧪 Practice Mode (no key, no cost)

`cd server && npm run practice` replaces OpenAI with a small stand-in that speaks with your Mac's voice. It does not understand you, but the call, the interruption and the photo all work.

With the server running, `npm run test:call` makes an automatic call and checks the greeting, interruption, sensitivity and photo.

---

## ⌨ Commands

| Folder | Command | What it does |
|---|---|---|
| `server` | `npm run dev` | LiveKit, token server and agent with real AI |
| `server` | `npm run practice` | The same with the stand-in AI |
| `server` | `npm test` | Token tests |
| `server` | `npm run test:call` | An automatic call to the running server. Uses OpenAI credit when real AI is on |
| `app` | `npm run ios:phone` | Build and install on an iPhone |
| `app` | `npm start` | Metro only, when the app is already installed |
| both | `npm run typecheck` | Check types |

Check that the token server is up: `curl http://localhost:3010/health`

---

## 🐞 Find Errors in VS Code

Open this folder (`voice-mentor`) in VS Code and install the recommended **Expo Tools** extension.

- **Cmd+Shift+B** checks both folders and lists type errors in the Problems panel.
- **Terminal > Run Task** starts the server, Metro or the iPhone build.
- **Run and Debug** attaches to the app, or runs the agent or token server with breakpoints. Stop that part of `npm run dev` first.

---

## 🛠 Troubleshooting

| What you see | Fix |
|---|---|
| "Server nahi mila" | Check that the server is running, both devices are on the same Wi-Fi, and Local Network is on for Voice Mentor in iPhone Settings. If macOS asks about incoming connections for `node` or `livekit-server`, allow them. |
| "livekit-server is not installed" | Run `brew install livekit`. |
| "No script URL provided" when the app opens | Run `npm start` in `app`, allow Local Network, then close the app and open it again. |
| The iPhone is not in the list | Plug it straight into the Mac, not through a USB hub, and unlock it. |
| A native error after adding a package | Build again with `npm run ios:phone`. |
| "Mentor ne call nahi uthaya" | Read the `agent` lines in the server terminal. Usually the OpenAI key is wrong or has no credit. |
| It worked yesterday, and today the call does not connect | The laptop got a new Wi-Fi address. Restart the server. |
| The mentor interrupts itself | Use earphones or choose **Low**. Do not test echo on a simulator. |
| It stops for every small noise | Choose **Low** or **Medium**. |

---

## 🔐 Cost and Security

- **Cost.** OpenAI charges for realtime audio. Every call hangs up after 10 minutes (`MAX_CALL_MINUTES`), so a forgotten call cannot run all night. Check the [current price](https://openai.com/api/pricing) before a long test.
- **Keys.** `.env` files are ignored by git. Never put a key in the app, in `.env.example` or in a commit. If a key ever leaks, delete it on the OpenAI website and create a new one.
- **Login.** This server has none, so keep it on your own Wi-Fi. Add authentication to `/token` before you put it on the internet.

---

## 🎯 What We Learned

- Interruption needs audio flowing **both ways at the same time**. A record and play app cannot do it.
- LiveKit moves the audio and OpenAI understands it. Keep the two jobs separate in your head and in your code.
- One number, the VAD threshold, decides whether the app feels like a phone call or a walkie talkie.
- The app needs only a short-lived token. The OpenAI key and the LiveKit secret stay on the server.
- One photo when you ask is faster and cheaper than a live video stream.
- A prompt for voice must ask for **short** answers. Nobody wants to listen to a long paragraph.

---

## 🎓 About Harihar Code Studio

**[Harihar Code Studio](https://www.youtube.com/@hariharcodestudio)** focuses on practical software engineering tutorials covering:

`React Native` · `Mobile Engineering` · `Artificial Intelligence` · `LLM Integrations` · `AI Architecture` · `Developer Tools` · `Production Engineering`

The goal is to understand not only **how** to implement a feature, but also the **architecture and engineering decisions** behind it.
