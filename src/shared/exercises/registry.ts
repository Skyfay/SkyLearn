import { z } from "zod"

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
} as const satisfies Record<string, ExerciseModule>

export type ExerciseModuleType = keyof typeof EXERCISE_MODULES

export const EXERCISE_MODULE_TYPES = Object.keys(EXERCISE_MODULES) as ExerciseModuleType[]

export function isExerciseModuleType(value: string): value is ExerciseModuleType {
  return Object.hasOwn(EXERCISE_MODULES, value)
}
