/** The tappable cards of the overview and the topics. */
import { useRouter } from "expo-router"
import type { ReactNode } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { localized } from "@/lib/content"
import type { PackSummary } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"
import { styles, Txt } from "./index"
import { PackMotif } from "./motif"
import { useColors } from "./theme"

export function PackCard({ summary, short = false }: { summary: PackSummary; /** Below the name of its group. */ short?: boolean }) {
  const colors = useColors()
  const router = useRouter()
  const { pack, due, percent } = summary
  const title = localized(pack.title)
  const shown = short && pack.shortTitle ? localized(pack.shortTitle) : title
  const started = summary.cards > summary.levels.new
  const line = due ? m.learn_due({ count: due }) : started ? m.app_known({ percent }) : m.pack_items({ count: pack.itemCount })
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/pack/[id]", params: { id: pack.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${line}`}
      style={({ pressed }) => [styles.card, local.pack, { backgroundColor: colors.card }, pressed && styles.pressed]}
    >
      <View style={local.picture}>
        <PackMotif summary={summary} />
      </View>
      <View style={local.words}>
        <Txt lines={2} style={{ fontSize: 16, lineHeight: 20, fontWeight: "600" }}>
          {shown}
        </Txt>
        <Txt kind="label" color={due ? "accentText" : "muted"} lines={1}>
          {line}
        </Txt>
      </View>
    </Pressable>
  )
}

/** Two cards side by side, four on a wide screen. */
export function Grid({ children }: { children: ReactNode[] }) {
  return (
    <View style={local.grid}>
      {children.map((child, i) => (
        <View key={i} style={local.cell}>
          {child}
        </View>
      ))}
      {children.length % 2 === 1 && <View style={local.cell} />}
    </View>
  )
}

const local = StyleSheet.create({
  pack: { flexGrow: 1, minHeight: 160 },
  picture: { height: 96, marginTop: 10, marginHorizontal: 14 },
  words: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 14, gap: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  cell: { flexGrow: 1, flexBasis: "45%" },
})
