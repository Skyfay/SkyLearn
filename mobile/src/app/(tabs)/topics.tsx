import { useRouter } from "expo-router"
import { useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { collectionIds, collectionSummary, collectionTitle } from "@/components/learn/labels"
import { distinctDue, type PackSummary } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"
import { settings } from "~/lib/settings"
import { useStore } from "~/lib/store"
import { useSummaries } from "~/lib/summaries"
import { Segments, styles, Txt } from "~/ui"
import { Grid, PackCard } from "~/ui/cards"
import { CollectionMotif } from "~/ui/motif"
import { Page } from "~/ui/page"
import { useColors } from "~/ui/theme"

type Filter = "all" | "started" | "pinned"

export default function Topics() {
  const { packs } = useSummaries()
  const { pinned } = useStore(settings)
  const [filter, setFilter] = useState<Filter>("all")
  const listed = filter === "started" ? packs.filter(({ levels, cards }) => levels.new < cards) : packs.filter(({ pack }) => pinned.includes(pack.id))
  const [first, ...others] = collectionIds(packs.map(({ pack }) => pack))
  return (
    <Page tab title={m.nav_topics()}>
      <Segments
        value={filter}
        onChange={setFilter}
        options={[
          { id: "all", title: m.topics_filter_all() },
          { id: "started", title: m.topics_filter_started() },
          { id: "pinned", title: m.topics_filter_pinned() },
        ]}
      />
      {filter !== "all" ? (
        listed.length ? (
          <Grid>
            {listed.map((summary) => (
              <PackCard key={summary.pack.id} summary={summary} />
            ))}
          </Grid>
        ) : (
          <Txt color="muted" style={{ textAlign: "center", paddingVertical: 48, paddingHorizontal: 24 }}>
            {filter === "started" ? m.app_none_started() : m.app_none_pinned()}
          </Txt>
        )
      ) : (
        <>
          <Tile id={first} packs={packs} wide />
          <Grid>
            {others.map((id) => (
              <Tile key={id} id={id} packs={packs} />
            ))}
          </Grid>
        </>
      )}
    </Page>
  )
}

function Tile({ id, packs, wide = false }: { id: string; packs: PackSummary[]; wide?: boolean }) {
  const colors = useColors()
  const router = useRouter()
  const own = packs.filter(({ pack }) => pack.collection === id)
  const due = distinctDue(own)
  const line = wide ? collectionSummary(id, new Set(own.map(({ pack }) => pack.group)).size, own.length) : m.collection_summary_packs({ packs: own.length })
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/collection/[id]", params: { id } })}
      accessibilityRole="button"
      accessibilityLabel={`${collectionTitle(id)}, ${line}`}
      style={({ pressed }) => [styles.card, local.tile, { backgroundColor: colors.card }, wide && { height: 140 }, pressed && styles.pressed]}
    >
      <View style={wide ? local.beside : local.corner}>
        <CollectionMotif id={id} />
      </View>
      {due > 0 && (
        <View style={[local.due, { backgroundColor: colors.accentSoft }]}>
          <Txt kind="small" color="accentText" style={{ fontWeight: "600" }}>
            {m.learn_due({ count: due })}
          </Txt>
        </View>
      )}
      <Txt kind="headline" lines={1}>
        {collectionTitle(id)}
      </Txt>
      <Txt kind="label" color="muted" lines={1}>
        {line}
      </Txt>
    </Pressable>
  )
}

const local = StyleSheet.create({
  tile: { height: 134, padding: 14, justifyContent: "flex-end" },
  corner: { position: "absolute", right: 10, top: 10, width: 92, height: 62 },
  beside: { position: "absolute", right: 8, top: 6, bottom: 6, width: 190 },
  due: { position: "absolute", left: 14, top: 14, height: 26, borderRadius: 13, paddingHorizontal: 10, justifyContent: "center" },
})
