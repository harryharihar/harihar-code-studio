import { Platform, Vibration } from "react-native";
import { requireOptionalNativeModule } from "expo";

const native = requireOptionalNativeModule<{ stopped(): void }>("CallHaptics");

/** A short buzz when the mentor stops. The iPhone part is in modules/call-haptics. */
export function buzz() {
  if (Platform.OS === "ios") native?.stopped();
  else Vibration.vibrate(60);
}
