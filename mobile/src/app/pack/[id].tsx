import { useLocalSearchParams, useRouter } from "expo-router"
import type { ReactNode } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { DIFFICULTIES } from "@shared/exercises/registry"
import { NEW_CARD_CHOICES } from "@shared/learning/plan"
import { answerText, answerTitle, difficultyTitle, exerciseText, exerciseTitle } from "@/components/learn/labels"
import { localized } from "@/lib/content"
import { knownPercent, type PackSummary } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"
import { play } from "~/lib/round"
import { change, changePack, settings, togglePin } from "~/lib/settings"
import { useStore } from "~/lib/store"
import { isPlayable, playableModules, runOf, useSummaries } from "~/lib/summaries"
import { Icon, icons, Progress, RoundButton, Segments, styles, tap, Txt } from "~/ui"
import { PackMotif } from "~/ui/motif"
import { Page } from "~/ui/page"
import { useColors } from "~/ui/theme"

/** The ways to answer to choose from, in this order. */
const ANSWERS = ["auto", "multiple-choice", "type-in"] as const

export default function Pack() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useColors()
  const { packs } = useSummaries()
  const { pinned, packs: chosen, newCards } = useStore(settings)
  const summary = packs.find(({ pack }) => pack.id === id)
  if (!summary) return <Page title={m.session_not_found()}>{null}</Page>
  const { pack, percent } = summary
  const isPinned = pinned.includes(id)
  const exercises = pack.exercises.filter(isPlayable)
  const { answer: wanted, difficulty = "normal" } = chosen[id] ?? {}
  const boards = exercises.some(({ modules }) => modules.some(({ type }) => type === "map-tap" || type === "table-tap"))
  // Only where an exercise leaves the choice.
  const both = exercises.some((exercise) => playableModules(exercise).length > 1)
  const answer = ANSWERS.find((option) => option === wanted) ?? "auto"
  return (
    <Page
      title={localized(pack.title)}
      right={
        <RoundButton
          icon={isPinned ? icons.pinned : icons.pin}
          label={isPinned ? m.app_unpin() : m.app_pin()}
          onPress={() => {
            tap()
            togglePin(id)
          }}
        />
      }
    >
      <View style={[styles.card, local.hero, { backgroundColor: colors.card }]}>
        <View style={{ height: 140 }}>
          <PackMotif summary={summary} large />
        </View>
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { justifyContent: "space-between" }]}>
            <Txt kind="label" style={{ fontWeight: "600" }}>
              {m.app_known({ percent })}
            </Txt>
            <Txt kind="label" color="muted">
              {m.pack_items({ count: pack.itemCount })}
            </Txt>
          </View>
          <Progress part={percent / 100} height={8} />
        </View>
      </View>
      <Txt kind="section" heading style={{ marginTop: 6 }}>
        {m.pack_learn_section()}
      </Txt>
      {exercises.map((exercise) => (
        <Exercise key={exercise.id} summary={summary} id={exercise.id} table={exercise.modules.some(({ type }) => type === "table-tap")} />
      ))}
      {both && (
        <Setting title={m.pack_settings_answer()} hint={`${answerText(answer)} ${m.pack_settings_hint()}`}>
          <Segments value={answer} onChange={(value) => changePack(id, { answer: value })} options={ANSWERS.map((option) => ({ id: option, title: answerTitle(option) }))} />
        </Setting>
      )}
      {boards && (
        <Setting title={m.difficulty_heading()} hint={m.pack_settings_hint()}>
          <Segments value={difficulty} onChange={(value) => changePack(id, { difficulty: value })} options={DIFFICULTIES.map((level) => ({ id: level, title: difficultyTitle(level) }))} />
        </Setting>
      )}
      <Setting title={m.pack_settings_new()}>
        <Segments
          value={String(newCards)}
          onChange={(value) => change({ newCards: NEW_CARD_CHOICES.find((choice) => String(choice) === value)! })}
          options={NEW_CARD_CHOICES.map((choice) => ({ id: String(choice), title: choice === "all" ? m.mode_new_all() : String(choice) }))}
        />
      </Setting>
    </Page>
  )
}

function Setting({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10, marginTop: 6 }}>
      <Txt kind="section" heading>
        {title}
      </Txt>
      {children}
      {hint && (
        <Txt kind="small" color="muted">
          {hint}
        </Txt>
      )}
    </View>
  )
}

/** One exercise: a tap learns what is due and new, the second button practises everything. */
function Exercise({ summary, id, table }: { summary: PackSummary; id: string; table: boolean }) {
  const colors = useColors()
  const router = useRouter()
  const { due, levels } = summary.exercises.find((exercise) => exercise.id === id)!
  const learns = due > 0 || levels.new > 0
  const percent = knownPercent(levels, summary.keys.length)
  const line = [due > 0 && m.learn_due({ count: due }), levels.new > 0 && m.learn_new({ count: levels.new }), percent > 0 && m.app_known({ percent })].filter(Boolean).join(", ")
  const start = (mode: "learn" | "practice") => {
    const run = runOf(summary, id, mode)
    if (run) play(router, [run])
  }
  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <Pressable
        onPress={() => start(learns ? "learn" : "practice")}
        accessibilityRole="button"
        accessibilityLabel={`${exerciseTitle(id)}, ${line}`}
        style={({ pressed }) => [styles.row, local.exercise, pressed && styles.pressed]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Txt kind="headline">{exerciseTitle(id)}</Txt>
          <Txt kind="label" color="muted">
            {exerciseText(id)}
          </Txt>
          <Txt kind="label" color={due ? "accentText" : "muted"} style={due ? { fontWeight: "600" } : undefined}>
            {line || m.pack_exercise_done()}
          </Txt>
          {table && (
            <Txt kind="small" color="muted">
              {m.app_table_turn()}
            </Txt>
          )}
        </View>
        <View style={[styles.center, local.play, { backgroundColor: colors.accent }]}>
          <Icon name={icons.play} size={18} color={colors.onAccent} />
        </View>
      </Pressable>
      {learns && (
        <Pressable
          onPress={() => start("practice")}
          accessibilityRole="button"
          style={({ pressed }) => [local.practice, { borderTopColor: colors.line }, pressed && styles.pressed]}
        >
          <Txt kind="label" color="accentText" style={{ fontWeight: "600" }}>
            {m.pack_all_through({ count: summary.keys.length })}
          </Txt>
        </Pressable>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  hero: { padding: 16, gap: 14 },
  exercise: { padding: 16, gap: 12 },
  play: { width: 44, height: 44, borderRadius: 22 },
  practice: { height: 46, marginHorizontal: 16, justifyContent: "center", borderTopWidth: 1 },
})
