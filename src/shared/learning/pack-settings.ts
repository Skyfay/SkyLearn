import { z } from "zod"
import { DIFFICULTIES, EXERCISE_MODULES, type ExerciseModuleType } from "../exercises/registry.ts"
import type { AnswerPreference } from "./plan.ts"

// How a learner wants to be asked in a pack. It holds wherever the pack's cards come up: on its
// page, in "Learn now" and in the time trial. What is not set follows the defaults ("auto", normal).

const ANSWERS = ["auto", ...(Object.keys(EXERCISE_MODULES) as ExerciseModuleType[])] as [AnswerPreference, ...AnswerPreference[]]

/** What a client may change: only known values, and at least one. */
export const packSettingsChange = z
  .strictObject({ answer: z.enum(ANSWERS).optional(), difficulty: z.enum(DIFFICULTIES).optional() })
  .refine((change) => change.answer !== undefined || change.difficulty !== undefined)

/** Stored settings: a value this version does not know (any more) counts as not set. */
export const packSettingsSchema = z.object({
  answer: z.enum(ANSWERS).optional().catch(undefined),
  difficulty: z.enum(DIFFICULTIES).optional().catch(undefined),
})

export type PackSettings = z.infer<typeof packSettingsSchema>

/** The answer to ask with in an exercise: the learner's choice if the exercise offers it, else "auto". */
export function answerFor(modules: readonly ExerciseModuleType[], answer: AnswerPreference | undefined): AnswerPreference {
  return answer && modules.includes(answer as ExerciseModuleType) ? answer : "auto"
}
