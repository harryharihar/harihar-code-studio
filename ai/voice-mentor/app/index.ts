import { registerGlobals, setLogLevel } from "@livekit/react-native";
import { registerRootComponent } from "expo";
import { LogBox } from "react-native";

// Must run before anything uses LiveKit. It also sets up the iPhone's speaker, mic and echo cancellation.
registerGlobals();
setLogLevel("warn");
// WebRTC prints this after every hang up. It is harmless.
LogBox.ignoreLogs([/LKRTCRtp(Sender|Receiver) .* not found/]);

// Loaded after registerGlobals on purpose.
registerRootComponent(require("./src/App").default);
