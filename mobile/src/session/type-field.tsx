import { useEffect, useMemo, useState } from "react"
import { Pressable, StyleSheet, TextInput, View } from "react-native"
import { suggestAnswers } from "@shared/learning/answer"
import { CHOICE_COUNT, type TypeInHelp } from "@shared/learning/plan"
import type { ContentExercise, LoadedPack } from "@/lib/content"
import { candidate, type Feedback } from "@/lib/learning/use-learning-session"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { answered, Button, Txt } from "~/ui"
import { useColors } from "~/ui/theme"

/** As many as fit above the keyboard. */
const SUGGESTIONS = 3

/** The answer as text, with suggestions while the card is not known well. */
export function TypeField({
  pack,
  exercise,
  help,
  feedback,
  onType,
  onShowChoices,
}: {
  pack: LoadedPack
  exercise: ContentExercise
  help: TypeInHelp
  feedback: Feedback | null
  onType: (text: string) => void
  onShowChoices?: () => void
}) {
  const colors = useColors()
  const [text, setText] = useState("")
  const candidates = useMemo(() => (help === "suggest" ? pack.keys.map((key) => candidate(pack, key, exercise.answer)) : null), [help, pack, exercise])
  const suggestions = candidates && !feedback ? suggestAnswers(text, candidates, getLocale(), SUGGESTIONS) : []
  const numeric = exercise.modules.find(({ type }) => type === "type-in")?.config?.keyboard === "numeric"
  const answer = (given: string) => {
    if (feedback || !given.trim()) return
    setText(given)
    onType(given)
  }
  // Only the session knows whether a typed answer is right.
  const correct = feedback?.correct
  useEffect(() => {
    if (correct !== undefined) answered(correct)
  }, [correct])

  return (
    <View style={{ gap: 10 }}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={() => answer(text)}
        editable={!feedback}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        returnKeyType="done"
        keyboardType={numeric ? "number-pad" : "default"}
        accessibilityLabel={m.typein_label()}
        placeholder={m.typein_placeholder()}
        placeholderTextColor={colors.muted}
        selectionColor={colors.accentText}
        style={[
          local.input,
          { color: colors.text, backgroundColor: feedback ? (correct ? colors.okSoft : colors.badSoft) : colors.card, borderColor: feedback ? (correct ? colors.okLine : colors.badLine) : colors.border },
        ]}
      />
      {suggestions.length > 0 && (
        <View accessibilityLabel={m.typein_suggestions()} style={[local.list, { backgroundColor: colors.card }]}>
          {suggestions.map((suggestion, i) => (
            <Pressable
              key={suggestion.key}
              accessibilityRole="button"
              onPress={() => answer(suggestion.text)}
              style={({ pressed }) => [local.suggestion, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }, pressed && { backgroundColor: colors.accentSoft }]}
            >
              <Txt lines={1}>{suggestion.text}</Txt>
            </Pressable>
          ))}
        </View>
      )}
      {!feedback && (
        <>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button plain title={m.typein_skip()} onPress={() => onType("")} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={m.typein_check()} disabled={!text.trim()} onPress={() => answer(text)} />
            </View>
          </View>
          {onShowChoices && <Button plain title={m.typein_show_choices({ count: CHOICE_COUNT })} onPress={onShowChoices} />}
        </>
      )}
    </View>
  )
}

const local = StyleSheet.create({
  input: { height: 56, borderRadius: 20, borderWidth: 2, paddingHorizontal: 18, fontSize: 18 },
  list: { borderRadius: 20, overflow: "hidden" },
  suggestion: { minHeight: 46, paddingHorizontal: 18, justifyContent: "center" },
})
