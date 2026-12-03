import NetInfo from "@react-native-community/netinfo";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { LogBox } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useChat } from "@/store/chat";
import { C } from "@/theme";
import { NetBanner, Toast } from "@/ui/bits";

// Hide dev-only warning toasts so screen recordings stay clean.
LogBox.ignoreAllLogs();

// Transparent navigator background so our own backdrop shows everywhere (no black band behind the tab bar).
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: "transparent", card: "transparent" } };

const isOnline = (n: { isConnected: boolean | null; isInternetReachable?: boolean | null }) => Boolean(n.isConnected) && n.isInternetReachable !== false;

export default function Root() {
  const boot = useChat((s) => s.boot), setOnline = useChat((s) => s.setOnline);
  useEffect(() => {
    NetInfo.fetch().then((n) => boot(isOnline(n)));
    return NetInfo.addEventListener((n) => setOnline(isOnline(n)));
  }, [boot, setOnline]);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.bg }}>
      <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }} />
      <NetBanner />
      <Toast />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
