import { useEffect, useState } from "react"
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { OWN_CHOICE_PREFIX, TYPE_AFTER_STREAK } from "@shared/learning/plan"
import { exerciseQuestion } from "@/components/learn/labels"
import { formatNumber, itemNumber, itemText, localized, type ContentExercise, type LoadedPack } from "@/lib/content"
import type { Feedback, Task } from "@/lib/learning/use-learning-session"
import { m } from "@/paraglide/messages.js"
import { answered, Button, Icon, icons, Picture, Progress, RoundButton, styles, Txt } from "~/ui"
import { GUTTER, isIOS, useColors } from "~/ui/theme"
import { TypeField } from "./type-field"

/** Everything a dataset draws is made for this frame. */
const ASPECT = 4 / 3

/** Long words get smaller letters, so none is broken in the middle of a tile. */
function letters(text: string, sizes: [large: number, middle: number, small: number]): number {
  const longest = Math.max(...text.split(/[\s-]+/).map((word) => word.length))
  if (longest > 15 || text.length > 60) return sizes[2]
  if (longest > 11 || text.length > 26) return sizes[1]
  return sizes[0]
}

/** One card, answered with four tiles or by typing. */
export function SingleTask({
  pack,
  exercise,
  taskId,
  task,
  streak,
  feedback,
  progress,
  onChoose,
  onType,
  onShowChoices,
  onNext,
  onQuit,
}: {
  pack: LoadedPack
  exercise: ContentExercise
  taskId: string
  task: Extract<Task, { kind: "single" }>
  /** Right answers in a row, where they decide between tiles and typing. */
  streak: number | null
  feedback: Feedback | null
  progress: { done: number; total: number }
  onChoose: (choice: string) => void
  onType: (text: string) => void
  onShowChoices?: () => void
  onNext: () => void
  onQuit: () => void
}) {
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const { key: target, choices } = task
  const typing = task.module === "type-in"
  const keyboard = useKeyboard()
  const { properties } = pack.dataset
  const typeOf = (property: string) => properties[property]?.type
  const textOf = (key: string, property: string) => {
    const item = pack.items.get(key)
    return typeOf(property) === "number" ? formatNumber(itemNumber(item, property), properties[property]?.unit) : itemText(item, property)
  }
  // "#wrong1" is a wrong answer the question itself brings.
  const answerOf = (choice: string) => (choice.startsWith(OWN_CHOICE_PREFIX) ? textOf(target, choice.slice(OWN_CHOICE_PREFIX.length)) : textOf(choice, exercise.answer))

  const drawn = typeOf(exercise.prompt) === "image"
  const drawnAnswers = typeOf(exercise.answer) === "image"
  const prompt = textOf(target, exercise.prompt)
  const { correct, givenKey, again } = feedback ?? {}
  const explained =
    feedback &&
    [
      correct ? (feedback.typo ? m.feedback_typo({ name: answerOf(target) }) : null) : drawnAnswers && givenKey ? m.map_that_is({ name: itemText(pack.items.get(givenKey), "name") }) : m.app_answer_is({ answer: answerOf(target) }),
      again ? m.feedback_again() : null,
    ]
      .filter(Boolean)
      .join(" ")

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.column, local.screen, { paddingTop: Math.max(insets.top, 16) + 6, paddingBottom: keyboard ? 8 : insets.bottom + 8 }]}>
      <View style={[styles.row, { gap: 14 }]}>
        <RoundButton icon={icons.close} label={m.session_quit_label()} onPress={onQuit} />
        <Progress part={progress.total ? progress.done / progress.total : 0} height={8} style={{ flex: 1 }} />
        <Txt kind="label" color="muted" style={local.count}>
          {progress.done}/{progress.total}
        </Txt>
      </View>

      {/* Scrolls where the keyboard or a small screen leaves too little room. */}
      <ScrollView key={taskId} style={{ flex: 1 }} alwaysBounceVertical={false} contentContainerStyle={{ gap: keyboard ? 12 : 20 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Prompt text={prompt} drawn={drawn} room={window.height * (keyboard ? 0.16 : 0.33)} />
        <View accessibilityLiveRegion="polite" style={{ minHeight: keyboard ? 0 : 60, gap: 4 }}>
          <Txt kind="question" heading fit lines={2} color={feedback ? (correct ? "ok" : "bad") : "text"}>
            {feedback ? (correct ? m.app_right() : m.app_wrong()) : exerciseQuestion(exercise.id)}
          </Txt>
          {(!keyboard || explained) && (
            <Txt kind="label" color="muted">
              {explained || localized(pack.pack.title)}
            </Txt>
          )}
        </View>
        {typing ? (
          <TypeField pack={pack} exercise={exercise} help={task.help} feedback={feedback} onType={onType} onShowChoices={onShowChoices} />
        ) : (
          <View style={local.tiles}>
            {choices.map((choice) => (
              <Tile
                key={choice}
                text={answerOf(choice)}
                drawn={drawnAnswers}
                result={!feedback ? null : choice === target ? "right" : choice === givenKey ? "wrong" : "other"}
                onPress={() => {
                  answered(choice === target)
                  onChoose(choice)
                }}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {feedback ? (
        <View style={local.foot}>
          <Button title={m.session_next()} onPress={onNext} />
        </View>
      ) : (
        !keyboard && (
          <View style={local.foot}>
            {streak !== null ? (
              <Streak right={streak} />
            ) : (
              !typing && (
                <Txt kind="label" color="muted" style={{ textAlign: "center" }}>
                  {m.session_tap_answer()}
                </Txt>
              )
            )}
          </View>
        )
      )}
    </KeyboardAvoidingView>
  )
}

/** Whether the keyboard covers the lower part of the screen. */
function useKeyboard(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible())
  useEffect(() => {
    const listeners = [
      Keyboard.addListener(isIOS ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true)),
      Keyboard.addListener(isIOS ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false)),
    ]
    return () => {
      for (const listener of listeners) listener.remove()
    }
  }, [])
  return open
}

/** Why the card is asked with tiles or by typing: a dot for every right answer in a row it takes. */
function Streak({ right }: { right: number }) {
  const colors = useColors()
  return (
    <View style={[styles.row, { justifyContent: "center", gap: 10 }]}>
      <View importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", gap: 5 }}>
        {Array.from({ length: TYPE_AFTER_STREAK }, (_, i) => (
          <View key={i} style={[local.dot, { backgroundColor: i < right ? colors.accent : colors.sunken }]} />
        ))}
      </View>
      <Txt kind="small" color="muted" style={{ flexShrink: 1 }}>
        {right >= TYPE_AFTER_STREAK ? m.session_streak_typed({ count: TYPE_AFTER_STREAK }) : m.session_streak_hint({ count: TYPE_AFTER_STREAK })}
      </Txt>
    </View>
  )
}

/** The flag, or a word on a card of the same place. */
function Prompt({ text, drawn, room }: { text: string; drawn: boolean; room: number }) {
  const colors = useColors()
  const [width, setWidth] = useState(0)
  const height = Math.min(room, width / ASPECT)
  return (
    <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={{ alignItems: "center" }}>
      {drawn ? (
        <Picture path={text} label={m.app_flag_shown()} style={{ width: height * ASPECT, height, borderRadius: 24 }} />
      ) : (
        <View style={[styles.card, styles.center, { width: "100%", height, padding: 24, backgroundColor: colors.card }]}>
          <Txt fit lines={7} style={{ textAlign: "center", fontWeight: "700", fontSize: letters(text, [40, 30, 22]), lineHeight: letters(text, [48, 37, 29]) }}>
            {text}
          </Txt>
        </View>
      )}
    </View>
  )
}

function Tile({ text, drawn, result, onPress }: { text: string; drawn: boolean; result: "right" | "wrong" | "other" | null; onPress: () => void }) {
  const colors = useColors()
  const right = result === "right"
  const marked = right || result === "wrong"
  const size = letters(text, [19, 16, 14])
  return (
    <Pressable
      onPress={onPress}
      disabled={result !== null}
      accessibilityRole="button"
      accessibilityLabel={drawn ? undefined : text}
      accessibilityState={{ selected: marked, disabled: result !== null }}
      style={({ pressed }) => [
        local.tile,
        { backgroundColor: right ? colors.okSoft : marked ? colors.badSoft : colors.card, borderColor: right ? colors.okLine : marked ? colors.badLine : "transparent" },
        pressed && styles.pressed,
      ]}
    >
      {drawn ? (
        <Picture path={text} style={[local.picture, { borderColor: colors.border }, result === "other" && { opacity: 0.4 }]} />
      ) : (
        <Txt lines={4} fit color={right ? "ok" : marked ? "bad" : result ? "muted" : "text"} style={{ fontSize: size, lineHeight: size * 1.25, fontWeight: "600", paddingRight: marked ? 26 : 0 }}>
          {text}
        </Txt>
      )}
      {marked && (
        <View style={[styles.center, local.mark, { backgroundColor: right ? colors.ok : colors.bad }]}>
          <Icon name={right ? icons.check : icons.close} size={14} color={colors.page} />
        </View>
      )}
    </Pressable>
  )
}

const local = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: GUTTER, gap: 16 },
  count: { fontWeight: "600", fontVariant: ["tabular-nums"] },
  foot: { height: 56, justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { flexGrow: 1, flexBasis: "45%", height: 104, borderRadius: 24, borderWidth: 2, paddingVertical: 12, paddingHorizontal: 14, justifyContent: "flex-end" },
  // The line keeps the edge of a white flag on a white tile.
  picture: { flex: 1, aspectRatio: ASPECT, alignSelf: "center", borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  mark: { position: "absolute", right: 12, top: 12, width: 24, height: 24, borderRadius: 8 },
})
