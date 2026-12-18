import contentIndex from "virtual:skylearn/content-index"
import { packCardIds, selectedPacks } from "@shared/learning/selection"
import { daysBefore, streak } from "@shared/learning/streak"
import { localTime, readPreferences, reminderDue, CHANNELS } from "@shared/notifications"
import type { PrismaClient } from "../db/client"
import { claimReminder, countDueCards, listReminderSettings, recentActiveDates } from "../db/notifications"
import { loadLearnSelection } from "../db/selection"
import { notify } from "./service"
import type { Outgoing } from "./types"

// The daily reminder, run by the cron every 15 minutes. At each user's reminder time (in their
// time zone) it sends at most one notice a day:
//   - streak_risk when a streak of 2 days or more ends tonight (nothing learnt today yet);
//   - otherwise review_due when cards are due.
// Due cards count only in the packs of the user's "Learn today" (src/shared/learning/selection.ts).
// Nothing when neither applies or the user switched both types off.

/** A streak shorter than this is not worth a warning. */
const MIN_STREAK = 2
/** Days of history read to measure the current streak. */
const STREAK_LOOKBACK_DAYS = 400
/**
 * Users one cron run sends reminders to. Each costs about ten database queries and a push request
 * per device, and a Worker invocation may make only 1,000 queries (Workers Paid). Users left over
 * stay unclaimed and come first in the next run, 15 minutes later, within the grace period.
 */
export const REMINDERS_PER_RUN = 50

export async function runReminders(env: Env, prisma: PrismaClient, now: Date, limit = REMINDERS_PER_RUN): Promise<{ checked: number; sent: number; left: number }> {
  const rows = await listReminderSettings(prisma)
  const due = rows
    .map((settings) => ({ settings, local: localTime(now.getTime(), settings.timezone) }))
    .filter(({ settings, local }) => reminderDue(local, settings.reminderMinute, settings.lastReminderOn))
    // The longest-waiting first, so nobody runs out of the grace period behind newer ones.
    .sort((a, b) => b.local.minute - b.settings.reminderMinute - (a.local.minute - a.settings.reminderMinute))
  let sent = 0
  let handled = 0
  for (const { settings, local } of due) {
    if (handled >= limit) break
    try {
      const preferences = readPreferences(settings.preferences)
      const wants = (type: "review_due" | "streak_risk") => CHANNELS.some((channel) => preferences[type][channel])
      if (!wants("review_due") && !wants("streak_risk")) continue
      handled++
      // Claimed once the notice is ready, so a run that fails before (a query limit, say) leaves
      // the reminder to the next run instead of dropping it for the day.
      const notification = await reminderFor(prisma, settings.userId, local.date, now, wants)
      if (!(await claimReminder(prisma, settings.userId, local.date)) || !notification) continue
      const result = await notify(env, prisma, notification, { now, settings })
      if (result.sent.length) sent++
    } catch (error) {
      console.error("Reminder failed", { userId: settings.userId, error: String(error) })
    }
  }
  return { checked: rows.length, sent, left: due.length - handled }
}

async function reminderFor(
  prisma: PrismaClient,
  userId: string,
  today: string,
  now: Date,
  wants: (type: "review_due" | "streak_risk") => boolean,
): Promise<Outgoing | null> {
  const due = await countDueCards(prisma, userId, now, await learnTodayCards(prisma, userId))
  if (wants("streak_risk")) {
    const run = streak(await recentActiveDates(prisma, userId, daysBefore(today, STREAK_LOOKBACK_DAYS)), today)
    if (!run.today && run.current >= MIN_STREAK) return { userId, type: "streak_risk", data: { streak: run.current, due }, url: "/learn" }
  }
  if (wants("review_due") && due > 0) return { userId, type: "review_due", data: { count: due }, url: "/learn" }
  return null
}

/** The cards of the packs in the user's "Learn today". */
async function learnTodayCards(prisma: PrismaClient, userId: string): Promise<Set<string>> {
  const { started, choices } = await loadLearnSelection(prisma, userId)
  return packCardIds(selectedPacks(Object.keys(contentIndex.packs), started, choices).map((id) => contentIndex.packs[id]))
}
