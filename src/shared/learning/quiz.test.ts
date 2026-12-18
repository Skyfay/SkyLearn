import { describe, expect, it } from "vitest"
import { estimatePoints, parseEstimate } from "./estimate"
import { moduleFor, OWN_CHOICE_PREFIX, ownChoices, seededRandom } from "./plan"
import { isRatingAllowed, rateAnswer } from "./rating"
import { answerWeight, isCompleteRun, runScore, scorePercent, survivalScore } from "./score"
import { checkUpload, sessionUploadSchema, type ContentIndex, type SessionUpload, type UploadAnswer } from "./upload"

// Quiz questions: wrong answers from the item itself, estimates with points, survival runs.

describe("estimate", () => {
  it("gives full points within the tolerance and falls to none at three times it", () => {
    expect(estimatePoints(1914, 1914, 2)).toBe(1)
    expect(estimatePoints(1912, 1914, 2)).toBe(1)
    expect(estimatePoints(1910, 1914, 2)).toBe(0.5)
    expect(estimatePoints(1908, 1914, 2)).toBe(0)
    expect(estimatePoints(1800, 1914, 2)).toBe(0)
    expect(estimatePoints(Number.NaN, 1914, 2)).toBe(0)
  })

  it("never rounds a near miss up to full points", () => {
    expect(estimatePoints(1911.99, 1914, 2)).toBeLessThan(1)
  })

  it("reads numbers the way each language writes them", () => {
    expect(parseEstimate("1914", "de")).toBe(1914)
    expect(parseEstimate("3,5", "de")).toBe(3.5)
    expect(parseEstimate("3.5", "de")).toBe(3.5)
    expect(parseEstimate("384.400", "de")).toBe(384400)
    expect(parseEstimate("384,400", "en")).toBe(384400)
    expect(parseEstimate("384 400", "en")).toBe(384400)
    expect(parseEstimate("384'400", "de")).toBe(384400)
    expect(parseEstimate("1.234,5", "de")).toBe(1234.5)
    expect(parseEstimate("1,234.5", "en")).toBe(1234.5)
    expect(parseEstimate("-12", "en")).toBe(-12)
    expect(parseEstimate("about 5", "en")).toBeNaN()
    expect(parseEstimate("", "en")).toBeNaN()
  })

  it("rates a right estimate Good or Hard, never Easy", () => {
    expect(rateAnswer("estimate", { correct: true, durationMs: 4_000 })).toBe(3)
    expect(rateAnswer("estimate", { correct: true, durationMs: 20_000 })).toBe(2)
    expect(rateAnswer("estimate", { correct: false, durationMs: 4_000 })).toBe(1)
    expect(isRatingAllowed("estimate", true, 4)).toBe(false)
    expect(isRatingAllowed("estimate", true, 3)).toBe(true)
  })

  it("weighs an estimate by its points", () => {
    expect(answerWeight({ itemKey: "a", correct: false, points: 0.5 })).toBe(0.5)
    expect(
      scorePercent([
        { itemKey: "a", correct: true, points: 1 },
        { itemKey: "b", correct: false, points: 0.5 },
      ]),
    ).toBe(75)
  })
})

describe("quiz planning", () => {
  it("estimates items with a number and asks the others by multiple choice", () => {
    const modules = ["multiple-choice", "estimate"] as const
    expect(moduleFor(modules, "auto", undefined, true)).toBe("estimate")
    expect(moduleFor(modules, "auto", undefined, false)).toBe("multiple-choice")
    expect(moduleFor(modules, "estimate", undefined, false)).toBe("multiple-choice")
    expect(moduleFor(modules, "multiple-choice", undefined, true)).toBe("multiple-choice")
    expect(moduleFor(["multiple-choice"], "auto", undefined, true)).toBe("multiple-choice")
  })

  it("offers the item's own wrong answers next to the right one", () => {
    const choices = ownChoices("q0001", ["wrong1", "wrong2", "wrong3"], seededRandom(1))
    expect(choices).toHaveLength(4)
    expect([...choices].sort()).toEqual(["#wrong1", "#wrong2", "#wrong3", "q0001"].sort())
    expect(choices.filter((choice) => choice.startsWith(OWN_CHOICE_PREFIX))).toHaveLength(3)
  })
})

describe("survival", () => {
  const items = ["a", "b", "c", "d"]
  const run = (...correct: boolean[]) => correct.map((ok, i) => ({ itemKey: items[i], correct: ok }))

  it("counts a run that ends with the last life or the last question", () => {
    expect(isCompleteRun("survival-3", run(true, false, false, false), items)).toBe(true)
    expect(isCompleteRun("survival-3", run(true, false, true, true), items)).toBe(true)
    expect(isCompleteRun("survival-5", run(false, false, false, false), items)).toBe(true)
    // Quit early with lives left.
    expect(isCompleteRun("survival-3", run(true, false), items)).toBe(false)
    // More mistakes than lives, or an item twice.
    expect(isCompleteRun("survival-3", [...run(false, false, false), { itemKey: "d", correct: false }], items)).toBe(false)
    expect(isCompleteRun("survival-3", [{ itemKey: "a", correct: true }, { itemKey: "a", correct: true }, ...run(false, false, false).slice(1)], items)).toBe(false)
  })

  it("scores points, not percent", () => {
    const answers = [
      { itemKey: "a", correct: true },
      { itemKey: "b", correct: false, points: 0.25 },
      { itemKey: "c", correct: true, points: 1 },
    ]
    expect(survivalScore(answers)).toBe(2.3)
    expect(runScore("survival-3", answers, items)).toBe(2.3)
    expect(runScore("time-trial", answers, items)).toBe(56.3)
  })
})

describe("quiz uploads", () => {
  const index: ContentIndex = {
    datasets: { "general-knowledge": { version: 1, items: ["q0001", "q0002", "q0003"] } },
    packs: {
      "quiz-history": {
        dataset: "general-knowledge",
        items: ["q0001", "q0002", "q0003"],
        exercises: [{ id: "answer-question", modules: ["multiple-choice", "estimate"] }],
      },
    },
  }
  const t0 = Date.UTC(2026, 11, 1, 9)
  const now = t0 + 3_600_000
  const mc: UploadAnswer = { itemKey: "q0001", exerciseId: "answer-question", module: "multiple-choice", correct: false, rating: 1, givenKey: null, durationMs: 5_000, answeredAt: t0 + 5_000 }
  const estimate: UploadAnswer = { itemKey: "q0002", exerciseId: "answer-question", module: "estimate", correct: false, rating: 1, givenKey: null, durationMs: 8_000, answeredAt: t0 + 14_000, points: 0.4 }
  const upload: SessionUpload = {
    id: "0b6c8a4e-8a0e-4c8b-9d2a-0f1e2d3c4b5a",
    packId: "quiz-history",
    mode: "practice",
    startedAt: t0,
    finishedAt: t0 + 20_000,
    locale: "de",
    contentVersion: 1,
    utcOffset: 60,
    answers: [mc, estimate],
  }

  it("accepts estimates with points and wrong picks that name no item", () => {
    expect(sessionUploadSchema.safeParse(upload).success).toBe(true)
    expect(checkUpload(upload, index, now)).toBeNull()
  })

  it("needs points exactly on estimates, and full points for a right one", () => {
    expect(checkUpload({ ...upload, answers: [{ ...estimate, points: undefined }] }, index, now)).toBe("bad_points")
    expect(checkUpload({ ...upload, answers: [{ ...estimate, correct: true, rating: 3 }] }, index, now)).toBe("bad_points")
    expect(checkUpload({ ...upload, answers: [{ ...estimate, correct: true, rating: 3, points: 1 }] }, index, now)).toBeNull()
    expect(checkUpload({ ...upload, answers: [{ ...mc, points: 1 }] }, index, now)).toBe("bad_points")
  })

  it("holds survival answers to the time limit and to practice", () => {
    const survival: SessionUpload = { ...upload, format: "survival-3" }
    expect(checkUpload(survival, index, now)).toBeNull()
    expect(checkUpload({ ...survival, answers: [{ ...mc, durationMs: 25_000, answeredAt: t0 + 19_000 }] }, index, now)).toBe("bad_duration")
    expect(checkUpload({ ...survival, mode: "learn" }, index, now)).toBe("bad_format")
  })
})
