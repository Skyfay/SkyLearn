import type { SymbolViewProps } from "expo-symbols"

export type IconName = Exclude<SymbolViewProps["name"], string>

/** SF Symbols on iOS, Material Symbols on Android. */
export const icons = {
  back: { ios: "chevron.left", android: "arrow_back" },
  close: { ios: "xmark", android: "close" },
  next: { ios: "chevron.right", android: "chevron_right" },
  play: { ios: "play.fill", android: "play_arrow" },
  bolt: { ios: "bolt.fill", android: "bolt" },
  flame: { ios: "flame.fill", android: "local_fire_department" },
  search: { ios: "magnifyingglass", android: "search" },
  clear: { ios: "xmark.circle.fill", android: "cancel" },
  pin: { ios: "pin", android: "keep" },
  pinned: { ios: "pin.fill", android: "keep_off" },
  whole: { ios: "arrow.up.left.and.arrow.down.right", android: "open_in_full" },
  check: { ios: "checkmark", android: "check" },
} satisfies Record<string, IconName>
