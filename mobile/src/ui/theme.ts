import { Platform, useColorScheme } from "react-native"

const dark = {
  page: "#0b0b0d",
  card: "#17171b",
  control: "#26262b",
  text: "#f4f4f5",
  muted: "#a1a1aa",
  /** The ground of a bar or a quiet button, visible on a card and on what floats. */
  sunken: "rgba(255,255,255,0.11)",
  line: "rgba(255,255,255,0.09)",
  accent: "#5b5ef0",
  onAccent: "#ffffff",
  onAccentMuted: "#dcdefe",
  accentText: "#a5b0ff",
  accentSoft: "rgba(99,102,241,0.2)",
  ok: "#34d399",
  okSoft: "#122e26",
  okLine: "rgba(52,211,153,0.55)",
  bad: "#f87171",
  badSoft: "#371f22",
  badLine: "rgba(248,113,113,0.55)",
  warn: "#fbbf24",
  /** What floats over a map where the system has no glass. */
  floating: "rgba(38,38,43,0.96)",
  segment: "#55555e",
  sea: "#0b0b0d",
  land: "#2c2c33",
  landOff: "#17171b",
  border: "rgba(255,255,255,0.2)",
  found: "#14533d",
  late: "#6b4d10",
  failed: "#5c2327",
}

export type Colors = typeof dark

const light: Colors = {
  page: "#f3f3f5",
  card: "#ffffff",
  control: "#e6e6ea",
  text: "#0a0a0c",
  muted: "#5a5a64",
  sunken: "rgba(20,20,40,0.1)",
  line: "#e6e6ea",
  accent: "#4f46e5",
  onAccent: "#ffffff",
  onAccentMuted: "#e4e6ff",
  accentText: "#4338ca",
  accentSoft: "#e6e9ff",
  ok: "#047857",
  okSoft: "#dcf6ea",
  okLine: "#6fd3ae",
  bad: "#b91c1c",
  badSoft: "#fde8e8",
  badLine: "#f0a0a0",
  warn: "#b45309",
  floating: "rgba(255,255,255,0.96)",
  segment: "#ffffff",
  sea: "#dfe0e8",
  land: "#ffffff",
  landOff: "#eeeef2",
  border: "#b4b4c0",
  found: "#a5e5cb",
  late: "#f8e08a",
  failed: "#f5b5b5",
}

export function useColors(): Colors {
  return useColorScheme() === "light" ? light : dark
}

export const isIOS = Platform.OS === "ios"

/** Whether the tab bar of the system has a place above it. */
export const hasAccessory = isIOS && Number.parseInt(String(Platform.Version), 10) >= 26

/** Space at the sides of every screen. */
export const GUTTER = 16
