# Voice Mentor

A live phone call with an AI coding mentor, inside a React Native app. It talks in Hinglish, stops the moment you interrupt it, and can look at a photo of your code.

```
iPhone app  <-- LiveKit room (audio both ways) -->  Node agent  <-->  OpenAI Realtime
    |                                                                (listens, thinks, speaks)
    '-- POST /token -->  Node token server
```

- **LiveKit** is the phone line. It has no AI in it.
- **OpenAI Realtime** is the brain and the voice.
- **The Node server** gives the app a token that expires in ten minutes, and connects the room to OpenAI. No API key is ever in the app.

## Where to look in the code

| Part | File |
|---|---|
| Token for the app | `server/src/token.ts` |
| Agent that joins the call | `server/src/agent.ts` |
| Mentor prompt | `server/src/prompt.ts` |
| Interruption setting (VAD low / medium / high) | `server/src/sensitivity.ts` |
| Joining the room, captions, mute | `app/src/useCall.ts` |
| Dekho button | `app/src/ui/CodeCamera.tsx` |

## Setup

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

### 5. Keep your keys safe

`.env` files are ignored by git. Never put a key in the app, in `.env.example` or in a commit. If a key ever leaks, delete it on the OpenAI website and create a new one.

## Run on a real iPhone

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

## Practice mode (no key, no cost)

`cd server && npm run practice` replaces OpenAI with a small stand-in that speaks with your Mac's voice. It does not understand you, but the call, the interruption and the photo all work.

With the server running, `npm run test:call` makes an automatic call and checks the greeting, interruption, sensitivity and photo.

## Commands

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

## Find errors in VS Code

Open this folder (`voice-mentor`) in VS Code and install the recommended **Expo Tools** extension.

- **Cmd+Shift+B** checks both folders and lists type errors in the Problems panel.
- **Terminal > Run Task** starts the server, Metro or the iPhone build.
- **Run and Debug** attaches to the app, or runs the agent or token server with breakpoints. Stop that part of `npm run dev` first.

## If something goes wrong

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

## Cost

OpenAI charges for realtime audio. Every call hangs up after 10 minutes (`MAX_CALL_MINUTES`), so a forgotten call cannot run all night. Check the current price at https://openai.com/api/pricing before a long test.

This server has no login, so keep it on your own Wi-Fi. Add authentication to `/token` before you put it on the internet.
