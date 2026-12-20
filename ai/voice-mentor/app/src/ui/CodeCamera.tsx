import { useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Ionicons } from "@expo/vector-icons";
import { F, INK, PAPER, YELLOW } from "../theme";

const LONG_SIDE = 1536; // big enough to read code, small enough to send quickly

type Props = { visible: boolean; onClose: () => void; onPhoto: (jpeg: Uint8Array, uri: string) => Promise<void> };

export function CodeCamera({ visible, onClose, onPhoto }: Props) {
  const camera = useRef<CameraView>(null);
  const [permission, ask] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setReady(false);
    setError(null);
    onClose();
  };

  const snap = async () => {
    setSending(true);
    setError(null);
    try {
      const photo = await camera.current!.takePictureAsync({ quality: 0.8, shutterSound: false });
      const size = photo.width > photo.height ? { width: LONG_SIDE } : { height: LONG_SIDE };
      const image = await ImageManipulator.manipulate(photo.uri).resize(size).renderAsync();
      const { base64, uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
      await onPhoto(Uint8Array.from(atob(base64!), (c) => c.charCodeAt(0)), uri);
      close();
    } catch {
      setError("Photo nahi gayi. Dobara try karo.");
    } finally {
      setSending(false);
    }
  };

  const allow = () => (permission?.canAskAgain ? ask() : Linking.openSettings());

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={styles.page}>
        {permission?.granted ? (
          <>
            <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} />
            <Text style={styles.hint}>{error ?? "Code ko screen me fit karo"}</Text>
            <Pressable
              style={[styles.shutter, (!ready || sending) && { opacity: 0.5 }]}
              disabled={!ready || sending}
              onPress={snap}
              accessibilityRole="button"
              accessibilityLabel="Send photo of code"
            >
              {sending ? <ActivityIndicator color={INK} /> : <Ionicons name="eye" size={30} color={INK} />}
            </Pressable>
          </>
        ) : (
          <View style={styles.ask}>
            <Text style={styles.askText}>Code dekhne ke liye camera chahiye.</Text>
            <Pressable style={styles.allow} onPress={allow} accessibilityRole="button">
              <Text style={styles.allowText}>Camera on karo</Text>
            </Pressable>
          </View>
        )}
        <Pressable style={styles.close} onPress={close} accessibilityRole="button" accessibilityLabel="Close camera">
          <Ionicons name="close" size={26} color={PAPER} />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#000" },
  hint: {
    position: "absolute", bottom: 160, alignSelf: "center", color: PAPER, fontSize: 19, lineHeight: 28, fontFamily: F.bold, overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20,
  },
  shutter: {
    position: "absolute", bottom: 60, alignSelf: "center", width: 78, height: 78, borderRadius: 39,
    backgroundColor: YELLOW, alignItems: "center", justifyContent: "center",
  },
  close: {
    position: "absolute", top: 62, right: 22, width: 44, height: 44, borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center",
  },
  ask: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20 },
  askText: { color: PAPER, fontSize: 22, lineHeight: 32, fontFamily: F.bold },
  allow: { backgroundColor: YELLOW, paddingHorizontal: 26, paddingVertical: 14, borderRadius: 26 },
  allowText: { color: INK, fontSize: 20, lineHeight: 28, fontFamily: F.bold },
});
