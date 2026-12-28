import { useRouter } from "expo-router"
import { ScrollView, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { clock } from "@/components/learn/labels"
import { m } from "@/paraglide/messages.js"
import { history } from "~/lib/history"
import { play } from "~/lib/round"
import { useStore } from "~/lib/store"
import { runOf, today, useSummaries, type Run } from "~/lib/summaries"
import { Button, Progress, styles, Txt } from "~/ui"
import { GUTTER, useColors } from "~/ui/theme"
import type { Answered } from "./round"

/** What a round of the same kind would ask now. */
function useNext(runs: Run[]): Run[] {
  const { packs } = useSummaries()
  const sessions = useStore(history)
  const [only] = runs
  if (only.dueKeys) return today(packs, sessions).runs
  const summary = packs.find(({ pack }) => pack.id === only.packId)
  const run = summary && runOf(summary, only.exerciseId, only.mode)
  if (!summary || !run) return []
  const exercise = summary.exercises.find(({ id }) => id === only.exerciseId)!
  return only.mode === "practice" || exercise.due > 0 || exercise.levels.new > 0 ? [run] : []
}

export function Summary({ runs, answers, complete }: { runs: Run[]; answers: Answered[]; /** Not ended early. */ complete: boolean }) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const next = useNext(runs)
  const { packs } = useSummaries()
  // A "Learn now" round counts cards, known when the first answer was right, and tells what is left.
  const isRound = !!runs[0]?.dueKeys
  const left = today(packs, useStore(history)).due
  const first = new Map<string, boolean>()
  for (const { card, correct } of answers) if (!first.has(card)) first.set(card, correct)
  const known = [...first.values()].filter(Boolean).length
  const nextCards = next.reduce((sum, { dueKeys = [] }) => sum + dueKeys.length, 0)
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
            {isRound ? (complete ? m.round_done() : m.round_ended()) : m.summary_title()}
          </Txt>
          <View style={[styles.card, local.hero, { backgroundColor: colors.accent }]}>
            <Txt color="onAccent" style={local.percent}>
              {percent} %
            </Txt>
            <Txt kind="label" color="onAccentMuted">
              {m.summary_accuracy()}
            </Txt>
          </View>
          {isRound && (
            <View style={[styles.card, local.left, { backgroundColor: colors.card }]}>
              <View style={[styles.row, { justifyContent: "space-between", gap: 12 }]}>
                <Txt kind="headline">{m.round_today()}</Txt>
                <Txt kind="label" color="muted">
                  {left ? m.round_left({ count: left }) : m.round_left_none()}
                </Txt>
              </View>
              <Progress part={first.size / (first.size + left)} height={8} />
              <Txt kind="label" color="muted">
                {m.round_known({ known, count: first.size })}
              </Txt>
            </View>
          )}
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
              title={isRound ? m.round_next({ count: nextCards }) : m.summary_learn_more()}
              onPress={() => {
                router.back()
                play(router, next)
              }}
            />
          )}
          <Button title={isRound && next.length > 0 ? m.round_enough() : m.app_done()} plain={next.length > 0} onPress={() => router.back()} />
        </View>
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  hero: { padding: 20, gap: 4 },
  percent: { fontSize: 60, lineHeight: 68, fontWeight: "700", letterSpacing: -2, fontVariant: ["tabular-nums"] },
  left: { padding: 16, gap: 10 },
  fact: { flex: 1, padding: 16, gap: 4 },
  missed: { padding: 16, gap: 10 },
})
