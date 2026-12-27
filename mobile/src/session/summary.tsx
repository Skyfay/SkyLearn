import { useRouter } from "expo-router"
import { ScrollView, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { clock } from "@/components/learn/labels"
import { m } from "@/paraglide/messages.js"
import { history } from "~/lib/history"
import { play } from "~/lib/round"
import { useStore } from "~/lib/store"
import { runOf, today, useSummaries, type Run } from "~/lib/summaries"
import { Button, styles, Txt } from "~/ui"
import { GUTTER, useColors } from "~/ui/theme"
import type { Answered } from "./round"

/** What a round of the same kind would ask now. */
function useNext(runs: Run[]): Run[] {
  const { packs } = useSummaries()
  const sessions = useStore(history)
  const [only] = runs
  if (runs.length > 1 || !only.newLimit) return today(packs, sessions).runs
  const summary = packs.find(({ pack }) => pack.id === only.packId)
  const run = summary && runOf(summary, only.exerciseId, only.mode)
  if (!summary || !run) return []
  const exercise = summary.exercises.find(({ id }) => id === only.exerciseId)!
  return only.mode === "practice" || exercise.due > 0 || exercise.levels.new > 0 ? [run] : []
}

export function Summary({ runs, answers }: { runs: Run[]; answers: Answered[] }) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const next = useNext(runs)
  const right = answers.filter(({ correct }) => correct).length
  const missed = [...new Set(answers.filter(({ correct }) => !correct).map(({ name }) => name))]
  const percent = answers.length ? Math.round((right / answers.length) * 100) : 0
  const facts = [
    { title: m.summary_correct(), value: `${right}/${answers.length}` },
    { title: m.summary_time(), value: clock(answers.reduce((sum, { durationMs }) => sum + durationMs, 0)) },
  ]
  return (
    <View style={{ flex: 1, paddingTop: Math.max(insets.top, 16), paddingBottom: insets.bottom + 12 }}>
      <ScrollView contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 24 }}>
        <View style={[styles.column, { gap: 14 }]}>
          <Txt kind="large" heading>
            {m.summary_title()}
          </Txt>
          <View style={[styles.card, local.hero, { backgroundColor: colors.accent }]}>
            <Txt color="onAccent" style={local.percent}>
              {percent} %
            </Txt>
            <Txt kind="label" color="onAccentMuted">
              {m.summary_accuracy()}
            </Txt>
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            {facts.map(({ title, value }) => (
              <View key={title} style={[styles.card, local.fact, { backgroundColor: colors.card }]}>
                <Txt kind="label" color="muted">
                  {title}
                </Txt>
                <Txt kind="question" style={{ fontVariant: ["tabular-nums"] }}>
                  {value}
                </Txt>
              </View>
            ))}
          </View>
          {missed.length > 0 && (
            <View style={[styles.card, local.missed, { backgroundColor: colors.card }]}>
              <Txt kind="label" color="muted">
                {m.app_missed()}
              </Txt>
              {missed.map((name) => (
                <Txt key={name} kind="headline">
                  {name}
                </Txt>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: GUTTER }}>
        <View style={[styles.column, { gap: 10 }]}>
          {next.length > 0 && (
            <Button
              title={m.summary_learn_more()}
              onPress={() => {
                router.back()
                play(router, next)
              }}
            />
          )}
          <Button title={m.app_done()} plain={next.length > 0} onPress={() => router.back()} />
        </View>
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  hero: { padding: 20, gap: 4 },
  percent: { fontSize: 60, lineHeight: 68, fontWeight: "700", letterSpacing: -2, fontVariant: ["tabular-nums"] },
  fact: { flex: 1, padding: 16, gap: 4 },
  missed: { padding: 16, gap: 10 },
})
