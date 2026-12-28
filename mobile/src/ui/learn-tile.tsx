/** "Learn now" above the tab bar: one tap from everywhere into a round of what is due. */
import { useRouter } from "expo-router"
import { NativeTabs } from "expo-router/native-tabs"
import { Pressable, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { m } from "@/paraglide/messages.js"
import { history } from "~/lib/history"
import { play } from "~/lib/round"
import { useStore } from "~/lib/store"
import { minutesFor, today, useSummaries } from "~/lib/summaries"
import { Icon, icons, styles, Txt } from "./index"
import { GUTTER, useColors } from "./theme"

function LearnTile({ small = false }: { small?: boolean }) {
  const colors = useColors()
  const router = useRouter()
  const { packs } = useSummaries()
  const sessions = useStore(history)
  const { runs } = today(packs, sessions)
  const cards = runs.reduce((sum, { dueKeys = [] }) => sum + dueKeys.length, 0)
  const line = cards ? m.app_cards_minutes({ count: cards, minutes: minutesFor(cards) }) : sessions.length ? m.app_due_none() : m.app_learn_first()
  return (
    <Pressable
      onPress={() => (runs.length ? play(router, runs) : router.navigate("/topics"))}
      accessibilityRole="button"
      accessibilityLabel={`${m.nav_learn_today()}, ${line}`}
      style={({ pressed }) => [local.tile, small && { paddingRight: 12 }, pressed && styles.pressed]}
    >
      {!small && (
        <View style={[styles.center, local.sign, { backgroundColor: colors.accentSoft }]}>
          <Icon name={icons.bolt} size={19} color={colors.accentText} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Txt kind="label" lines={1} style={{ fontWeight: "600" }}>
          {m.nav_learn_today()}
        </Txt>
        {!small && (
          <Txt kind="small" color="muted" lines={1}>
            {line}
          </Txt>
        )}
      </View>
      <View style={[styles.center, small ? local.playSmall : local.play, { backgroundColor: colors.accent }]}>
        <Icon name={icons.play} size={small ? 13 : 17} color={colors.onAccent} />
      </View>
    </Pressable>
  )
}

/** In the place the tab bar of iOS 26 has for it. It gets narrow when the bar does. */
export function AccessoryTile() {
  return <LearnTile small={NativeTabs.BottomAccessory.usePlacement() === "inline"} />
}

/** The height of the tab bar without the space for gestures below it. */
const TAB_BAR = 80

/** Where the tab bar has no such place: Android, and iOS before 26. */
export function FloatingTile() {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View pointerEvents="box-none" style={[local.place, { bottom: insets.bottom + TAB_BAR + 10, left: insets.left + GUTTER, right: insets.right + GUTTER }]}>
      <View style={[styles.column, styles.shadow, local.floating, { backgroundColor: colors.control }]}>
        <LearnTile />
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  tile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 10, paddingRight: 6 },
  sign: { width: 36, height: 36, borderRadius: 12 },
  play: { width: 40, height: 40, borderRadius: 20 },
  playSmall: { width: 30, height: 30, borderRadius: 15 },
  place: { position: "absolute" },
  floating: { height: 56, borderRadius: 28 },
})
