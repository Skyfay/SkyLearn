/**
 * The grounds a screen stands on: a tab and a page. Each draws its own head. The scroll views of
 * the system header rest at a negative offset, which makes the content jump in React Native.
 */
import { useRouter } from "expo-router"
import { useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { m } from "@/paraglide/messages.js"
import { icons, RoundButton, styles, Txt } from "./index"
import { GUTTER, isIOS, useColors } from "./theme"

/** The tab bar of iOS floats above the content, the one of Android ends it. */
const TAB_BAR = isIOS ? 72 : 0
/** What "Learn today" covers above it. */
const TILE = 76

export function Page({ title, tab = false, right, children }: { title: string; tab?: boolean; right?: ReactNode; children: ReactNode }) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [scrolled, setScrolled] = useState(false)
  const top = Math.max(insets.top, 16)
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {/* Stays the first view, so the tab bar finds it and gets small while it scrolls. */}
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          const now = nativeEvent.contentOffset.y > 8
          if (now !== scrolled) setScrolled(now)
        }}
        contentContainerStyle={{
          paddingTop: top + (tab ? 12 : 60),
          paddingBottom: tab ? (isIOS ? insets.bottom : 0) + TAB_BAR + TILE + 16 : insets.bottom + 24,
          paddingLeft: insets.left + GUTTER,
          paddingRight: insets.right + GUTTER,
        }}
      >
        <View style={[styles.column, { gap: 14 }]}>
          <Txt kind="large" heading>
            {title}
          </Txt>
          {children}
        </View>
      </ScrollView>
      {/* What scrolls by does not mix with the clock. */}
      {scrolled && <View style={[local.status, { height: insets.top, backgroundColor: colors.page }]} />}
      {!tab && (
        <View pointerEvents="box-none" style={[local.head, { top: top + 4, left: insets.left + GUTTER, right: insets.right + GUTTER }]}>
          <RoundButton icon={icons.back} label={m.common_back()} onPress={() => router.back()} />
          {right}
        </View>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  status: { position: "absolute", top: 0, left: 0, right: 0 },
  head: { position: "absolute", flexDirection: "row", justifyContent: "space-between" },
})
