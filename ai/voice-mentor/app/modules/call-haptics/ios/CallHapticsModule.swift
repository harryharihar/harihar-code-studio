import AVFoundation
import ExpoModulesCore
import UIKit

/// iPhones mute vibration while the microphone is recording, unless the app asks for it.
public class CallHapticsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CallHaptics")

    Function("stopped") {
      DispatchQueue.main.async {
        try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
      }
    }
  }
}
