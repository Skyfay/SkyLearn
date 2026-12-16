import type { Difficulty } from "@shared/exercises/registry"
import type { ProgressLevel } from "@shared/learning/fsrs"
import type { AnswerPreference } from "@shared/learning/plan"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// Texts for content ids. Content brings its own titles; exercises, modules and collections are
// named in the UI messages, with the raw id as the last resort.

const exercises: Record<string, { title: () => string; text: () => string; question: () => string }> = {
  "flag-to-name": { title: m.exercise_flag_to_name_title, text: m.exercise_flag_to_name_text, question: m.exercise_flag_to_name_question },
  "name-to-flag": { title: m.exercise_name_to_flag_title, text: m.exercise_name_to_flag_text, question: m.exercise_name_to_flag_question },
  "locate-on-map": { title: m.exercise_locate_on_map_title, text: m.exercise_locate_on_map_text, question: m.exercise_locate_on_map_question },
  "name-to-capital": { title: m.exercise_name_to_capital_title, text: m.exercise_name_to_capital_text, question: m.exercise_name_to_capital_question },
}

export function exerciseTitle(id: string): string {
  return exercises[id]?.title() ?? id
}

export function exerciseText(id: string): string {
  return exercises[id]?.text() ?? ""
}

export function exerciseQuestion(id: string): string {
  return exercises[id]?.question() ?? m.exercise_question()
}

const answers: Record<AnswerPreference, { title: () => string; text: () => string } | undefined> = {
  auto: { title: m.answer_auto, text: m.answer_auto_text },
  "multiple-choice": { title: m.answer_multiple_choice, text: m.answer_multiple_choice_text },
  "type-in": { title: m.answer_type_in, text: m.answer_type_in_text },
  match: { title: m.answer_match, text: m.answer_match_text },
  flashcard: undefined,
  "map-tap": undefined,
}

export function answerTitle(id: AnswerPreference): string {
  return answers[id]?.title() ?? id
}

export function answerText(id: AnswerPreference): string {
  return answers[id]?.text() ?? ""
}

const collections: Record<string, () => string> = { geography: m.collection_geography }

export function collectionTitle(id: string): string {
  return collections[id]?.() ?? id
}

export function levelTitle(level: ProgressLevel): string {
  return { new: m.level_new, learning: m.level_learning, consolidated: m.level_consolidated, mastered: m.level_mastered }[level]()
}

/** "in 4 days", "tomorrow", "in 10 minutes" in the current language. */
export function relativeTime(target: number, now = Date.now()): string {
  const format = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" })
  const diff = target - now
  const minutes = Math.round(diff / 60_000)
  if (Math.abs(minutes) < 60) return minutes <= 0 ? m.due_now() : format.format(minutes, "minute")
  const hours = Math.round(diff / 3_600_000)
  if (Math.abs(hours) < 24) return format.format(hours, "hour")
  return format.format(Math.round(diff / 86_400_000), "day")
}

/** mm:ss, or h:mm:ss from one hour. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0")
  const ss = String(total % 60).padStart(2, "0")
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function difficultyTitle(level: Difficulty): string {
  return { easy: m.difficulty_easy, normal: m.difficulty_normal, hard: m.difficulty_hard }[level]()
}
