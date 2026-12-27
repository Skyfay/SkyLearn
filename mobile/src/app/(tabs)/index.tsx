import { StyleSheet, View } from "react-native"
import { daysBefore, streak } from "@shared/learning/streak"
import { today as dateToday, type PackSummary } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { history } from "~/lib/history"
import { useStore } from "~/lib/store"
import { activeDays, today, useSummaries } from "~/lib/summaries"
import { Icon, icons, styles, Txt } from "~/ui"
import { Grid, PackCard } from "~/ui/cards"
import { Page } from "~/ui/page"
import { useColors } from "~/ui/theme"

/** Shown until something is started: one of each kind the app can play. */
const SUGGESTED = ["flags-europe", "countries-europe", "elements-first-20", "greek-major-gods"]
const SHOWN = 6

function greeting() {
  const hour = new Date().getHours()
  return hour < 11 ? m.app_greeting_morning() : hour < 18 ? m.app_greeting_day() : m.app_greeting_evening()
}

export default function Overview() {
  const { packs } = useSummaries()
  const sessions = useStore(history)
  const latest = [...new Set(sessions.map(({ packId }) => packId).reverse())]
  const find = (ids: string[]) => ids.map((id) => packs.find(({ pack }) => pack.id === id)).filter((pack) => pack !== undefined)
  const own = find(latest).slice(0, SHOWN)
  const suggested = own.length < 3 ? find(SUGGESTED.filter((id) => !latest.includes(id))) : []
  return (
    <Page tab title={greeting()}>
      <Hero />
      {own.length > 0 && <Cards title={m.dashboard_topics()} packs={own} />}
      {suggested.length > 0 && <Cards title={m.app_suggestions()} packs={suggested} />}
    </Page>
  )
}

function Cards({ title, packs }: { title: string; packs: PackSummary[] }) {
  return (
    <>
      <Txt kind="section" heading style={{ marginTop: 6 }}>
        {title}
      </Txt>
      <Grid>
        {packs.map((summary) => (
          <PackCard key={summary.pack.id} summary={summary} />
        ))}
      </Grid>
    </>
  )
}

/** The accent card: what is due, the days of this week and the streak. */
function Hero() {
  const colors = useColors()
  const { packs } = useSummaries()
  const sessions = useStore(history)
  const { due, topics } = today(packs, sessions)
  const days = activeDays(sessions)
  const now = dateToday()
  // 1970-01-05 was a Monday.
  const weekday = (Math.round(Date.parse(now) / 86_400_000) + 3) % 7
  const week = Array.from({ length: 7 }, (_, i) => daysBefore(now, weekday - i))
  const letter = new Intl.DateTimeFormat(getLocale(), { weekday: "narrow", timeZone: "UTC" })
  const learned = week.filter((day) => days.includes(day)).length
  const { current } = streak(days, now)
  return (
    <View style={[styles.card, local.hero, { backgroundColor: colors.accent }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt kind="label" color="onAccentMuted" style={{ fontWeight: "500" }}>
          {m.dashboard_due()}
        </Txt>
        {due ? (
          <Txt color="onAccent" style={local.count} lines={1} fit>
            {due}
          </Txt>
        ) : (
          <Txt kind="question" color="onAccent">
            {m.app_due_none()}
          </Txt>
        )}
        <Txt kind="label" color="onAccentMuted">
          {due ? m.app_due_topics({ count: topics }) : m.app_due_none_text()}
        </Txt>
      </View>
      <View style={{ alignItems: "flex-end", gap: 12 }}>
        <View accessible accessibilityLabel={m.app_week({ count: learned })} style={{ flexDirection: "row", gap: 5 }}>
          {week.map((day) => (
            <View key={day} style={{ alignItems: "center", gap: 6 }}>
              <View style={[local.day, { backgroundColor: days.includes(day) ? colors.onAccent : "rgba(255,255,255,0.22)" }]} />
              <Txt color={day === now ? "onAccent" : "onAccentMuted"} style={local.letter}>
                {letter.format(new Date(day))}
              </Txt>
            </View>
          ))}
        </View>
        {current > 0 && (
          <View style={[styles.row, { gap: 5 }]}>
            <Icon name={icons.flame} size={16} color={colors.onAccent} />
            <Txt kind="label" color="onAccent" style={{ fontWeight: "600" }}>
              {m.dashboard_days({ count: current })}
            </Txt>
          </View>
        )}
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  hero: { padding: 18, flexDirection: "row", alignItems: "flex-end", gap: 12 },
  count: { fontSize: 60, lineHeight: 64, fontWeight: "700", letterSpacing: -2, fontVariant: ["tabular-nums"] },
  day: { width: 16, height: 44, borderRadius: 8 },
  letter: { fontSize: 11, lineHeight: 14, fontWeight: "600" },
})
