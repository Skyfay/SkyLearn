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

export const EXERCISE_MODULES = {
  flashcard: {
    type: "flashcard",
    configSchema: z.strictObject({}),
    promptTypes: shown,
    answerTypes: shown,
  },
  "multiple-choice": {
    type: "multiple-choice",
    configSchema: z.strictObject({}),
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
    // "numeric" shows the app's own number pad instead of the phone keyboard.
    configSchema: z.strictObject({ keyboard: z.enum(["text", "numeric"]).optional() }),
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

/** Timed formats of a session. A time trial asks every item of the pack once, as fast as possible. */
export const SESSION_FORMATS = ["time-trial"] as const
export type SessionFormat = (typeof SESSION_FORMATS)[number]

export const EXERCISE_MODULE_TYPES = Object.keys(EXERCISE_MODULES) as ExerciseModuleType[]

export function isExerciseModuleType(value: string): value is ExerciseModuleType {
  return Object.hasOwn(EXERCISE_MODULES, value)
}
