import { AtomIcon, BrainIcon, Building2Icon, FlagIcon, GlobeIcon, HashIcon, LandmarkIcon, LayersIcon, MapIcon, OrbitIcon, ShieldIcon, type LucideIcon } from "lucide-react"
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
  "flag-on-map": { title: m.exercise_flag_on_map_title, text: m.exercise_flag_on_map_text, question: m.exercise_flag_on_map_question },
  "capital-on-map": { title: m.exercise_capital_on_map_title, text: m.exercise_capital_on_map_text, question: m.exercise_capital_on_map_question },
  "name-to-capital": { title: m.exercise_name_to_capital_title, text: m.exercise_name_to_capital_text, question: m.exercise_name_to_capital_question },
  "domain-to-name": { title: m.exercise_domain_to_name_title, text: m.exercise_domain_to_name_text, question: m.exercise_domain_to_name_question },
  "name-to-domain": { title: m.exercise_name_to_domain_title, text: m.exercise_name_to_domain_text, question: m.exercise_name_to_domain_question },
  "symbol-to-name": { title: m.exercise_symbol_to_name_title, text: m.exercise_symbol_to_name_text, question: m.exercise_symbol_to_name_question },
  "symbol-to-element": { title: m.exercise_symbol_to_element_title, text: m.exercise_symbol_to_element_text, question: m.exercise_symbol_to_element_question },
  "element-to-symbol": { title: m.exercise_element_to_symbol_title, text: m.exercise_element_to_symbol_text, question: m.exercise_element_to_symbol_question },
  "locate-in-table": { title: m.exercise_locate_in_table_title, text: m.exercise_locate_in_table_text, question: m.exercise_locate_in_table_question },
  "element-to-number": { title: m.exercise_element_to_number_title, text: m.exercise_element_to_number_text, question: m.exercise_element_to_number_question },
  "element-to-category": { title: m.exercise_element_to_category_title, text: m.exercise_element_to_category_text, question: m.exercise_element_to_category_question },
  "name-to-roman": { title: m.exercise_name_to_roman_title, text: m.exercise_name_to_roman_text, question: m.exercise_name_to_roman_question },
  "order-from-sun": { title: m.exercise_order_from_sun_title, text: m.exercise_order_from_sun_text, question: m.exercise_order_from_sun_question },
  "name-to-position": { title: m.exercise_name_to_position_title, text: m.exercise_name_to_position_text, question: m.exercise_name_to_position_question },
  "position-to-name": { title: m.exercise_position_to_name_title, text: m.exercise_position_to_name_text, question: m.exercise_position_to_name_question },
  "feature-to-name": { title: m.exercise_feature_to_name_title, text: m.exercise_feature_to_name_text, question: m.exercise_feature_to_name_question },
  "name-to-feature": { title: m.exercise_name_to_feature_title, text: m.exercise_name_to_feature_text, question: m.exercise_name_to_feature_question },
  "order-by-size": { title: m.exercise_order_by_size_title, text: m.exercise_order_by_size_text, question: m.exercise_order_by_size_question },
  "moon-to-planet": { title: m.exercise_moon_to_planet_title, text: m.exercise_moon_to_planet_text, question: m.exercise_moon_to_planet_question },
  "locate-region": { title: m.exercise_locate_region_title, text: m.exercise_locate_region_text, question: m.exercise_locate_region_question },
  "arms-to-name": { title: m.exercise_arms_to_name_title, text: m.exercise_arms_to_name_text, question: m.exercise_arms_to_name_question },
  "name-to-arms": { title: m.exercise_name_to_arms_title, text: m.exercise_name_to_arms_text, question: m.exercise_name_to_arms_question },
  "arms-on-map": { title: m.exercise_arms_on_map_title, text: m.exercise_arms_on_map_text, question: m.exercise_arms_on_map_question },
  "region-to-capital": { title: m.exercise_region_to_capital_title, text: m.exercise_region_to_capital_text, question: m.exercise_region_to_capital_question },
  "region-capital-on-map": {
    title: m.exercise_region_capital_on_map_title,
    text: m.exercise_region_capital_on_map_text,
    question: m.exercise_region_capital_on_map_question,
  },
  "answer-question": { title: m.exercise_answer_question_title, text: m.exercise_answer_question_text, question: m.exercise_answer_question_question },
  product: { title: m.exercise_product_title, text: m.exercise_product_text, question: m.exercise_product_question },
  "numeral-to-number": { title: m.exercise_numeral_to_number_title, text: m.exercise_numeral_to_number_text, question: m.exercise_numeral_to_number_question },
  "number-to-numeral": { title: m.exercise_number_to_numeral_title, text: m.exercise_number_to_numeral_text, question: m.exercise_number_to_numeral_question },
  "order-numerals": { title: m.exercise_order_numerals_title, text: m.exercise_order_numerals_text, question: m.exercise_order_numerals_question },
  "locate-city": { title: m.exercise_locate_city_title, text: m.exercise_locate_city_text, question: m.exercise_locate_city_question },
  "locate-constellation": {
    title: m.exercise_locate_constellation_title,
    text: m.exercise_locate_constellation_text,
    question: m.exercise_locate_constellation_question,
  },
  "figure-to-name": { title: m.exercise_figure_to_name_title, text: m.exercise_figure_to_name_text, question: m.exercise_figure_to_name_question },
  "name-to-figure": { title: m.exercise_name_to_figure_title, text: m.exercise_name_to_figure_text, question: m.exercise_name_to_figure_question },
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
  estimate: { title: m.answer_estimate, text: m.answer_estimate_text },
  match: { title: m.answer_match, text: m.answer_match_text },
  flashcard: undefined,
  "map-tap": undefined,
  "table-tap": undefined,
  order: undefined,
}

export function answerTitle(id: AnswerPreference): string {
  return answers[id]?.title() ?? id
}

export function answerText(id: AnswerPreference): string {
  return answers[id]?.text() ?? ""
}

const collections: Record<string, () => string> = {
  geography: m.collection_geography,
  regions: m.collection_regions,
  mythology: m.collection_mythology,
  space: m.collection_space,
  chemistry: m.collection_chemistry,
  numbers: m.collection_numbers,
  quiz: m.collection_quiz,
}

/** Collections in the order the sidebar and the start page list them; others follow by id. */
const COLLECTION_ORDER = ["geography", "regions", "mythology", "space", "chemistry", "numbers", "quiz"]

/** The ids of the collections of these packs, in display order. */
export function collectionIds(packs: readonly { collection: string }[]): string[] {
  const rank = (id: string) => (COLLECTION_ORDER.includes(id) ? COLLECTION_ORDER.indexOf(id) : COLLECTION_ORDER.length)
  return [...new Set(packs.map((pack) => pack.collection))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

export function collectionTitle(id: string): string {
  return collections[id]?.() ?? id
}

const collectionIcons: Record<string, LucideIcon> = { geography: GlobeIcon, regions: MapIcon, mythology: LandmarkIcon, space: OrbitIcon, chemistry: AtomIcon, numbers: HashIcon, quiz: BrainIcon }

const kindIcons: Record<string, LucideIcon> = { countries: GlobeIcon, flags: FlagIcon, capitals: Building2Icon, "coats-of-arms": ShieldIcon, cantons: MapIcon, states: MapIcon, "top-20-cities": Building2Icon, "big-cities": Building2Icon }

/** Icon of a kind of pack ("flags"), or of its collection for kinds without their own. */
export function kindIcon(kind: string, collection: string): LucideIcon {
  return kindIcons[kind] ?? collectionIcon(collection)
}

/** "7 regions · 21 packs" for geography, "2 countries · 8 packs" for regions, "2 areas · 3 packs" or "1 pack" elsewhere. */
export function collectionSummary(id: string, groups: number, packs: number): string {
  if (groups <= 1) return m.collection_summary_packs({ packs })
  if (id === "regions") return m.collection_summary_countries({ groups, packs })
  // Categories plus "All categories": the packs say it better than the groups.
  if (id === "quiz") return m.collection_summary_packs({ packs })
  return id === "geography" ? m.collection_summary({ groups, packs }) : m.collection_summary_areas({ groups, packs })
}

export function collectionIcon(id: string): LucideIcon {
  return collectionIcons[id] ?? LayersIcon
}

/** Groups (cards within a collection) in the order the overview shows them. */
const groups: [string, () => string][] = [
  ["europe", m.group_europe],
  ["north-america", m.group_north_america],
  ["south-america", m.group_south_america],
  ["africa", m.group_africa],
  ["asia", m.group_asia],
  ["oceania", m.group_oceania],
  ["world", m.group_world],
  ["switzerland", m.group_switzerland],
  ["germany", m.group_germany],
  ["austria", m.group_austria],
  ["united-states", m.group_united_states],
  ["greek", m.group_greek],
  ["planets", m.group_planets],
  ["moons", m.group_moons],
  ["constellations", m.group_constellations],
  ["periodic-table", m.group_periodic_table],
  ["times-tables", m.group_times_tables],
  ["roman-numerals", m.group_roman_numerals],
  // General knowledge: every category mixed, then one group per category.
  ["all", m.group_all],
  ["everyday", m.group_everyday],
  ["geography", m.group_geography],
  ["history", m.group_history],
  ["politics", m.group_politics],
  ["economy", m.group_economy],
  ["science", m.group_science],
  ["biology", m.group_biology],
  ["medicine", m.group_medicine],
  ["maths", m.group_maths],
  ["technology", m.group_technology],
  ["language", m.group_language],
  ["literature", m.group_literature],
  ["art-music", m.group_art_music],
  ["film", m.group_film],
  ["games", m.group_games],
  ["internet", m.group_internet],
  ["sport", m.group_sport],
  ["food", m.group_food],
  ["religion-myths", m.group_religion_myths],
  ["riddles", m.group_riddles],
]

export function groupTitle(id: string): string {
  return groups.find(([group]) => group === id)?.[1]() ?? id
}

/** Kind of a pack within its collection ("countries", "flags"), from its English short title. */
export function packKind(pack: { shortTitle?: Record<string, string>; title: Record<string, string> }): string {
  return (pack.shortTitle?.en ?? pack.title.en ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}

/** Kinds in the order the sidebar and the overview show them; others follow by id. */
const KIND_ORDER = [
  "countries",
  "zodiac",
  "well-known",
  "all-88",
  "cantons",
  "states",
  "flags",
  "coats-of-arms",
  "capitals",
  "top-20-cities",
  "big-cities",
  "order",
  "profiles",
  "first-20",
  "up-to-krypton",
  "metals",
  "all-118",
  "up-to-10-10",
  "up-to-20-20",
  "symbols",
  "1-to-20",
  "1-to-100",
  "large-numbers",
]

export function kindOrder(kind: string): number {
  const index = KIND_ORDER.indexOf(kind)
  return index === -1 ? KIND_ORDER.length : index
}

/** Sort key of a group: known groups in their order, others after them by id. */
export function groupOrder(id: string): number {
  const index = groups.findIndex(([group]) => group === id)
  return index === -1 ? groups.length : index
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
