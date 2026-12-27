import { useState } from "react"
import { Pressable, StyleSheet, TextInput, View } from "react-native"
import { collectionTitle, groupTitle } from "@/components/learn/labels"
import { localized } from "@/lib/content"
import { m } from "@/paraglide/messages.js"
import { useSummaries } from "~/lib/summaries"
import { Icon, icons, Txt } from "~/ui"
import { Grid, PackCard } from "~/ui/cards"
import { Page } from "~/ui/page"
import { useColors } from "~/ui/theme"

/** "Österreich" is found as "osterreich" as well. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

export default function Search() {
  const colors = useColors()
  const { packs } = useSummaries()
  const [text, setText] = useState("")
  const words = plain(text).split(/\s+/).filter(Boolean)
  const found = packs.filter(({ pack }) => {
    const own = plain([localized(pack.title), collectionTitle(pack.collection), groupTitle(pack.group)].join(" "))
    return words.every((word) => own.includes(word))
  })
  return (
    <Page tab title={m.nav_search()}>
      <View style={[local.field, { backgroundColor: colors.control }]}>
        <Icon name={icons.search} size={18} color={colors.muted} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={m.topics_search()}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accentText}
          accessibilityLabel={m.topics_search()}
          autoCorrect={false}
          returnKeyType="search"
          style={[local.input, { color: colors.text }]}
        />
        {!!text && (
          <Pressable onPress={() => setText("")} accessibilityRole="button" accessibilityLabel={m.common_close()} hitSlop={12}>
            <Icon name={icons.clear} size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>
      {found.length ? (
        <Grid>
          {found.map((summary) => (
            <PackCard key={summary.pack.id} summary={summary} />
          ))}
        </Grid>
      ) : (
        <Txt color="muted" style={{ textAlign: "center", paddingVertical: 48 }}>
          {m.topics_no_match()}
        </Txt>
      )}
    </Page>
  )
}

const local = StyleSheet.create({
  field: { height: 48, borderRadius: 24, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, height: 48, fontSize: 17, padding: 0 },
})
