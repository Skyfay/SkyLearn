import { useLocalSearchParams } from "expo-router"
import { Fragment } from "react"
import { collectionTitle, groupOrder, groupTitle, kindOrder, packKind } from "@/components/learn/labels"
import { useSummaries } from "~/lib/summaries"
import { Txt } from "~/ui"
import { Grid, PackCard } from "~/ui/cards"
import { Page } from "~/ui/page"

export default function Collection() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { packs } = useSummaries()
  const own = packs.filter(({ pack }) => pack.collection === id).sort((a, b) => kindOrder(packKind(a.pack)) - kindOrder(packKind(b.pack)))
  const groups = [...new Set(own.map(({ pack }) => pack.group))].sort((a, b) => groupOrder(a) - groupOrder(b))
  // One pack for each category, so a heading for each would only repeat the card.
  const flat = groups.length === own.length || groups.length === 1
  if (flat)
    return (
      <Page title={collectionTitle(id)}>
        <Grid>
          {groups.flatMap((group) => own.filter(({ pack }) => pack.group === group)).map((summary) => (
            <PackCard key={summary.pack.id} summary={summary} />
          ))}
        </Grid>
      </Page>
    )
  return (
    <Page title={collectionTitle(id)}>
      {groups.map((group) => (
        <Fragment key={group}>
          <Txt kind="section" heading style={{ marginTop: 6 }}>
            {groupTitle(group)}
          </Txt>
          <Grid>
            {own
              .filter(({ pack }) => pack.group === group)
              .map((summary) => (
                <PackCard key={summary.pack.id} summary={summary} short />
              ))}
          </Grid>
        </Fragment>
      ))}
    </Page>
  )
}
