import { useEffect, useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import { CHOICE_COUNT } from "@shared/learning/plan"
import type { ContentExercise, LoadedPack } from "@/lib/content"
import type { Feedback } from "@/lib/learning/use-learning-session"
import { m } from "@/paraglide/messages.js"
import { answered, Button, Txt } from "~/ui"
import { useColors } from "~/ui/theme"

/** The answer as text. The spelling hardly matters, see checkTypedAnswer(). */
export function TypeField({
  pack,
  exercise,
  feedback,
  onType,
  onShowChoices,
}: {
  pack: LoadedPack
  exercise: ContentExercise
  feedback: Feedback | null
  onType: (text: string) => void
  onShowChoices?: () => void
}) {
  const colors = useColors()
  const [text, setText] = useState("")
  const config = exercise.modules.find(({ type }) => type === "type-in")?.config
  const lenient = pack.dataset.properties[exercise.answer]?.type === "text" && !config?.exact
  const answer = () => {
    if (!feedback && text.trim()) onType(text)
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
        onSubmitEditing={answer}
        editable={!feedback}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        returnKeyType="done"
        keyboardType={config?.keyboard === "numeric" ? "number-pad" : "default"}
        accessibilityLabel={m.typein_label()}
        placeholder={m.typein_placeholder()}
        placeholderTextColor={colors.muted}
        selectionColor={colors.accentText}
        style={[
          local.input,
          { color: colors.text, backgroundColor: feedback ? (correct ? colors.okSoft : colors.badSoft) : colors.card, borderColor: feedback ? (correct ? colors.okLine : colors.badLine) : colors.border },
        ]}
      />
      {lenient && !feedback && (
        <Txt kind="small" color="muted">
          {m.typein_hint()}
        </Txt>
      )}
      {!feedback && (
        <>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button plain title={m.typein_skip()} onPress={() => onType("")} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={m.typein_check()} disabled={!text.trim()} onPress={answer} />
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
})
