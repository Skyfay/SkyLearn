import { z } from "zod"
import { TABLES } from "../periodic-table.ts"

// The exercise modules the app knows. A pack may only declare modules listed here, and the
// content build checks each module's `config` against its schema. Task builders, difficulties
// and components join these entries with the learning engine; a new module is one entry here.
//
// Imported by the content build under plain Node, so keep imports relative with `.ts`.

/** Kinds of dataset properties an exercise can ask about or expect as the answer. */
export const PROPERTY_TYPES = ["text", "number", "image", "geo"] as const
export type PropertyType = (typeof PROPERTY_TYPES)[number]

export type ExerciseModule = {
  type: string
  /** Options a pack can set for this module. Strict: unknown keys are refused. */
  configSchema: z.ZodType
  /** Property types the prompt may show. */
  promptTypes: readonly PropertyType[]
  /** Property types the learner answers with. */
  answerTypes: readonly PropertyType[]
}

const shown: readonly PropertyType[] = ["text", "number", "image"]

/** Options of a multiple-choice task: the answer and three others. */
export const CHOICE_COUNT = 4

const propertyName = z.string().regex(/^[a-z][a-zA-Z0-9]*$/)

export const EXERCISE_MODULES = {
  flashcard: {
    type: "flashcard",
    configSchema: z.strictObject({}),
    promptTypes: shown,
    answerTypes: shown,
  },
  "multiple-choice": {
    type: "multiple-choice",
    // Without config the other options are answers of other items of the pack. `distractors`
    // names text properties of the item itself that hold its wrong answers (quiz questions).
    configSchema: z.strictObject({ distractors: z.array(propertyName).min(1).max(CHOICE_COUNT - 1).optional() }),
    promptTypes: shown,
    answerTypes: shown,
  },
  "map-tap": {
    type: "map-tap",
    // The map (a generated TopoJSON per region) the learner taps on.
    configSchema: z.strictObject({ map: z.string().regex(/^[a-z0-9-]+$/) }),
    promptTypes: ["text", "image"],
    answerTypes: ["geo"],
  },
  "type-in": {
    type: "type-in",
    // "numeric" shows the app's own number pad instead of the phone keyboard. `exact` accepts no
    // typos and shows no suggestions, for answers where one letter is another answer (XIV, XVI).
    configSchema: z.strictObject({ keyboard: z.enum(["text", "numeric"]).optional(), exact: z.boolean().optional() }),
    promptTypes: shown,
    answerTypes: ["text", "number"],
  },
  match: {
    type: "match",
    configSchema: z.strictObject({}),
    promptTypes: shown,
    answerTypes: shown,
  },
  "table-tap": {
    type: "table-tap",
    // Tap the item in a table laid out by a number (the periodic table by atomic number).
    configSchema: z.strictObject({ table: z.enum(TABLES) }),
    promptTypes: ["text"],
    answerTypes: ["number"],
  },
  estimate: {
    type: "estimate",
    // Type a number; points by how near it is (estimatePoints). `value` and `tolerance` name number
    // properties, `unit` an optional text property shown after the field. Only items with a value
    // are asked this way; the others fall back to another module of the exercise.
    configSchema: z.strictObject({ value: propertyName, tolerance: propertyName, unit: propertyName.optional() }),
    promptTypes: shown,
    answerTypes: ["text", "number"],
  },
  order: {
    type: "order",
    // Puts several items in order by a number, smallest first (planets by distance from the Sun).
    // `size` is how many items one board holds (ORDER_SIZE by default, the whole pack if smaller).
    configSchema: z.strictObject({ size: z.number().int().min(2).max(12).optional() }),
    promptTypes: ["text", "image"],
    answerTypes: ["number"],
  },
} as const satisfies Record<string, ExerciseModule>

export type ExerciseModuleType = keyof typeof EXERCISE_MODULES

/**
 * Difficulty of a session, chosen before it starts. It belongs to the session (and to its best
 * result), not to the exercise: progress is shared across difficulties. So far only map-tap has
 * levels: easy labels found countries and takes them off the map, normal only colours them,
 * hard marks nothing. table-tap works the same, and easy also shows the symbols of the cells.
 */
export const DIFFICULTIES = ["easy", "normal", "hard"] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

/** Modules that offer a difficulty choice. */
export const MODULES_WITH_DIFFICULTY: readonly ExerciseModuleType[] = ["map-tap", "table-tap"]

/**
 * Timed formats of a session. A time trial asks every item of the pack once, as fast as possible.
 * Survival asks one item after another with a time limit per question until the lives (3 or 5)
 * are gone or every item was asked; its best is the points it collected.
 */
export const SESSION_FORMATS = ["time-trial", "survival-3", "survival-5"] as const
export type SessionFormat = (typeof SESSION_FORMATS)[number]

/** Lives of a survival format, or null for other formats. */
export function survivalLives(format: SessionFormat | undefined): number | null {
  return format === "survival-3" ? 3 : format === "survival-5" ? 5 : null
}

/**
 * Modules a survival session asks with: one item at a time. On the map and in the table the first
 * tap counts (a miss costs the life and shows the item); boards of several items (match, order)
 * cannot be played this way.
 */
export const SURVIVAL_MODULES: readonly ExerciseModuleType[] = ["multiple-choice", "estimate", "type-in", "map-tap", "table-tap"]

/** Time per question in a survival session; a question not answered in time costs a life. */
export const QUESTION_TIME_LIMIT_MS: Partial<Record<ExerciseModuleType, number>> = {
  "multiple-choice": 20_000,
  estimate: 30_000,
  "type-in": 30_000,
  "map-tap": 20_000,
  "table-tap": 20_000,
}

export const EXERCISE_MODULE_TYPES = Object.keys(EXERCISE_MODULES) as ExerciseModuleType[]

export function isExerciseModuleType(value: string): value is ExerciseModuleType {
  return Object.hasOwn(EXERCISE_MODULES, value)
}
