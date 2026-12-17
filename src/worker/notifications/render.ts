import { gemStone, type GemTier } from "@shared/awards"
import { m } from "../../client/paraglide/messages.js"
import type { Outgoing } from "./types"

// Texts of notifications that leave the app (push). They live in messages/*.json like every UI
// string; the in-app inbox renders the same messages in the browser.

type Locale = "en" | "de"

export interface Rendered {
  title: string
  body: string
}

const num = (value: string | number | undefined) => (typeof value === "number" ? value : Number(value ?? 0))

/** app: the instance's name, for texts that mention it. */
export function renderNotification(notification: Pick<Outgoing, "type" | "data">, locale: Locale, app: string): Rendered {
  const o = { locale }
  const d = notification.data
  switch (notification.type) {
    case "review_due":
      return { title: m.notify_review_due_title({}, o), body: m.notify_review_due_body({ count: num(d.count) }, o) }
    case "streak_risk":
      return {
        title: m.notify_streak_risk_title({ count: num(d.streak) }, o),
        body: num(d.due) > 0 ? m.notify_streak_risk_body({ count: num(d.due) }, o) : m.notify_streak_risk_body_none({}, o),
      }
    case "award": {
      const stone = gemStone(num(d.tier) as GemTier) ?? "topaz"
      return { title: m.notify_award_title({}, o), body: m.notify_award_body({ gem: gemName(stone, locale), percent: num(d.percent) }, o) }
    }
    case "test":
      return { title: m.notify_test_title({ app }, o), body: m.notify_test_body({}, o) }
  }
}

function gemName(stone: NonNullable<ReturnType<typeof gemStone>>, locale: Locale): string {
  const o = { locale }
  switch (stone) {
    case "topaz":
      return m.gem_topaz({}, o)
    case "emerald":
      return m.gem_emerald({}, o)
    case "amethyst":
      return m.gem_amethyst({}, o)
    case "ruby":
      return m.gem_ruby({}, o)
    case "diamond":
      return m.gem_diamond({}, o)
  }
}
