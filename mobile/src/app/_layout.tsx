import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"
import { useColorScheme } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { followDevice } from "~/lib/language"
import { SummariesProvider, useSummaries } from "~/lib/summaries"
import { useColors } from "~/ui/theme"

// Before the first screen reads a text.
followDevice()
void SplashScreen.preventAutoHideAsync()

// Everything it asks for is in the app, so it neither waits for a network nor tries again.
const queryClient = new QueryClient({ defaultOptions: { queries: { networkMode: "always", retry: false, refetchOnWindowFocus: false } } })

export default function RootLayout() {
  const colors = useColors()
  const base = useColorScheme() === "light" ? DefaultTheme : DarkTheme
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: colors.accentText, background: colors.page, card: colors.card, text: colors.text, border: colors.line } }}>
      <GestureHandlerRootView>
        <QueryClientProvider client={queryClient}>
          <SummariesProvider>
            <Screens />
          </SummariesProvider>
        </QueryClientProvider>
      </GestureHandlerRootView>
      <StatusBar style="auto" />
    </ThemeProvider>
  )
}

function Screens() {
  const colors = useColors()
  const { ready } = useSummaries()
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])
  if (!ready) return null
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page }, orientation: "portrait_up" }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="pack/[id]" />
      <Stack.Screen name="collection/[id]" />
      {/* Panning a map from its edge must not go back. */}
      <Stack.Screen name="session" options={{ gestureEnabled: false, animation: "slide_from_bottom" }} />
    </Stack>
  )
}
