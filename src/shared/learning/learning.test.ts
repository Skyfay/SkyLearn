import { describe, expect, it } from "vitest"
import { checkTypedAnswer, editDistance, normalizeAnswer, suggestAnswers } from "./answer"
import { applyAnswer, isDue, loadScheduler, progressLevel, replayCard, type AnswerEvent, type CardState } from "./fsrs"
import { checkOrder, expectedOrder, interleave, moduleFor, pickChoices, planSession, requeue, seededRandom, shuffleUnsorted, typeInHelp } from "./plan"
import { affectsSchedule, isRatingAllowed, rateAnswer } from "./rating"
import { beats, isCompleteRun, scorePercent } from "./score"
import { checkUpload, sessionUploadSchema, type ContentIndex, type SessionUpload } from "./upload"

const DAY = 86_400_000
const t0 = Date.UTC(2026, 11, 1, 9)
const answer = (answeredAt: number, correct = true, rating: AnswerEvent["rating"] = correct ? 3 : 1): AnswerEvent => ({ correct, rating, affectsSchedule: true, answeredAt })

describe("fsrs", () => {
  it("schedules a new card that was answered right days ahead", async () => {
    const sched = await loadScheduler()
    const state = applyAnswer(sched, undefined, answer(t0))
    expect(state.state).toBe(2)
    expect(state.reps).toBe(1)
    expect(state.due - t0).toBeGreaterThan(DAY)
    expect(state.correctCount).toBe(1)
    expect(state.streak).toBe(1)
  })

  it("brings a forgotten card back soon and counts the lapse", async () => {
    const sched = await loadScheduler()
    const good = applyAnswer(sched, undefined, answer(t0))
    const again = applyAnswer(sched, good, answer(good.due, false))
    expect(again.due - good.due).toBeLessThan(DAY)
    expect(again.lapses).toBe(1)
    expect(again.streak).toBe(0)
    expect(again.wrongCount).toBe(1)
  })

  it("leaves the schedule alone for answers that do not affect it", async () => {
    const sched = await loadScheduler()
    const good = applyAnswer(sched, undefined, answer(t0))
    const practice = applyAnswer(sched, good, { ...answer(t0 + DAY), affectsSchedule: false })
    expect(practice.due).toBe(good.due)
    expect(practice.reps).toBe(good.reps)
    expect(practice.correctCount).toBe(2)
    expect(practice.lastAnsweredAt).toBe(t0 + DAY)
  })

  it("replays a history in time order, whatever order it arrives in", async () => {
    const sched = await loadScheduler()
    const answers = [answer(t0), answer(t0 + 5 * DAY, false), answer(t0 + 6 * DAY)]
    const inOrder = answers.reduce<CardState | undefined>((state, a) => applyAnswer(sched, state, a), undefined)
    expect(replayCard(sched, [answers[2], answers[0], answers[1]])).toEqual(inOrder)
  })

  it("derives the progress level", async () => {
    const sched = await loadScheduler()
    expect(progressLevel(sched, undefined, t0)).toBe("new")
    const once = applyAnswer(sched, undefined, answer(t0))
    expect(progressLevel(sched, once, t0)).toBe("learning")
    let state: CardState | undefined = once
    for (let i = 0; i < 6; i++) state = applyAnswer(sched, state, answer(state!.due, true, 3))
    expect(["consolidated", "mastered"]).toContain(progressLevel(sched, state, state!.lastReview!))
    expect(isDue(state, state!.due)).toBe(true)
    expect(isDue(state, state!.due - 1)).toBe(false)
  })
})

describe("rating", () => {
  it("rates multiple choice and never gives Easy", () => {
    expect(rateAnswer("multiple-choice", { correct: false, durationMs: 500 })).toBe(1)
    expect(rateAnswer("multiple-choice", { correct: true, durationMs: 500 })).toBe(3)
    expect(rateAnswer("multiple-choice", { correct: true, durationMs: 9_000 })).toBe(2)
    // Taken instead of typing: Hard, but a mistake stays a mistake.
    expect(rateAnswer("multiple-choice", { correct: true, durationMs: 500, assisted: true })).toBe(2)
    expect(rateAnswer("multiple-choice", { correct: false, durationMs: 500, assisted: true })).toBe(1)
  })

  it("rates typed answers by speed and typos", () => {
    expect(rateAnswer("type-in", { correct: true, durationMs: 1_500 })).toBe(4)
    expect(rateAnswer("type-in", { correct: true, durationMs: 4_000 })).toBe(3)
    expect(rateAnswer("type-in", { correct: true, durationMs: 9_000 })).toBe(2)
    expect(rateAnswer("type-in", { correct: true, durationMs: 1_000, typo: true })).toBe(2)
    expect(rateAnswer("type-in", { correct: true, durationMs: 1_000, assisted: true })).toBe(3)
  })

  it("checks that ratings fit the module", () => {
    expect(isRatingAllowed("multiple-choice", true, 4)).toBe(false)
    expect(isRatingAllowed("multiple-choice", false, 3)).toBe(false)
    expect(isRatingAllowed("type-in", true, 4)).toBe(true)
    expect(rateAnswer("map-tap", { correct: true, durationMs: 1_500 })).toBe(4)
    expect(rateAnswer("map-tap", { correct: true, durationMs: 1_500, difficulty: "easy" })).toBe(3)
    expect(rateAnswer("map-tap", { correct: true, durationMs: 5_000 })).toBe(3)
    expect(isRatingAllowed("map-tap", true, 4, "easy")).toBe(false)
    expect(isRatingAllowed("map-tap", true, 2)).toBe(false)
    expect(isRatingAllowed("match", false, 1)).toBe(true)
  })

  it("lets right practice answers move only new and due cards", async () => {
    expect(affectsSchedule("learn", true)).toBe(true)
    expect(affectsSchedule("practice", true)).toBe("when-due")
    expect(affectsSchedule("practice", false)).toBe(true)

    const sched = await loadScheduler()
    const practice = (at: number): AnswerEvent => ({ ...answer(at), affectsSchedule: "when-due" })
    // A new card leaves "new" after one right answer in practice.
    const first = applyAnswer(sched, undefined, practice(t0))
    expect(first.state).not.toBe(0)
    expect(first.reps).toBe(1)
    expect(progressLevel(sched, first, t0)).toBe("learning")
    // Running through the pack again before the card is due changes nothing but the counts.
    const again = applyAnswer(sched, first, practice(t0 + 60_000))
    expect(again.reps).toBe(1)
    expect(again.due).toBe(first.due)
    expect(again.stability).toBe(first.stability)
    expect(again.correctCount).toBe(2)
    // Once it is due, the practice answer is its review.
    const review = applyAnswer(sched, again, practice(first.due))
    expect(review.reps).toBe(2)
    expect(review.due).toBeGreaterThan(first.due)
  })
})

describe("typed answers", () => {
  const ro = { key: "ro", texts: ["Romania"] }
  const others = [
    { key: "si", texts: ["Slovenia"] },
    { key: "sk", texts: ["Slovakia"] },
    { key: "ci", texts: ["Côte d’Ivoire", "Ivory Coast"] },
  ]

  it("ignores case, accents, punctuation and spaces", () => {
    expect(normalizeAnswer("  Côte d’Ivoire ")).toBe("cote d ivoire")
    expect(normalizeAnswer("Weißrussland")).toBe("weissrussland")
    expect(checkTypedAnswer("cote d'ivoire", others[2], others)).toEqual({ correct: true, typo: false, matchedKey: "ci" })
    expect(checkTypedAnswer("IVORY COAST", others[2], others).correct).toBe(true)
  })

  it("allows one typo from five characters and two from ten", () => {
    expect(editDistance("romnaia", "romania")).toBe(1)
    expect(checkTypedAnswer("Romnaia", ro, others)).toEqual({ correct: true, typo: true, matchedKey: "ro" })
    expect(checkTypedAnswer("Romnia", ro, others).typo).toBe(true)
    expect(checkTypedAnswer("Rmnia", ro, others).correct).toBe(false)
    expect(checkTypedAnswer("Mal", { key: "ml", texts: ["Mali"] }, []).correct).toBe(false)
    expect(checkTypedAnswer("Hads", { key: "hades", texts: ["Hades"] }, []).typo).toBe(true)
    expect(checkTypedAnswer("Hefaistos", { key: "heph", texts: ["Hephaistos"] }, []).typo).toBe(true)
    expect(checkTypedAnswer("Hefaistoss", { key: "heph", texts: ["Hephaistos"] }, []).correct).toBe(false)
  })

  it("refuses a typo that is just as close to another item", () => {
    const austria = { key: "at", texts: ["Austria"] }
    const pack = [austria, { key: "xx", texts: ["Austrid"] }]
    expect(checkTypedAnswer("Austri", austria, pack).correct).toBe(false)
    expect(checkTypedAnswer("Austira", austria, pack).correct).toBe(true)
  })

  it("accepts only exact answers when typos are off (Roman numerals)", () => {
    const y1994 = { key: "1994", texts: ["MCMXCIV"] }
    expect(checkTypedAnswer("mcmxciv", y1994, [y1994], true)).toEqual({ correct: true, typo: false, matchedKey: "1994" })
    expect(checkTypedAnswer("MCMXCVI", y1994, [y1994], true)).toEqual({ correct: false, typo: false, matchedKey: null })
    expect(checkTypedAnswer("MCMXCVI", y1994, [y1994]).typo).toBe(true)
  })

  it("suggests items that start with or contain the input", () => {
    const gods = [
      { key: "hera", texts: ["Hera"] },
      { key: "hermes", texts: ["Hermes"] },
      { key: "hephaistos", texts: ["Hephaistos", "Hephaestus"] },
      { key: "zeus", texts: ["Zeus"] },
      { key: "ci", texts: ["Côte d’Ivoire", "Ivory Coast"] },
    ]
    expect(suggestAnswers("he", gods).map((s) => s.key)).toEqual(["hephaistos", "hera", "hermes"])
    expect(suggestAnswers("HER", gods).map((s) => s.key)).toEqual(["hera", "hermes"])
    expect(suggestAnswers("ivo", gods)).toEqual([{ key: "ci", text: "Ivory Coast" }])
    expect(suggestAnswers("coast", gods)).toEqual([{ key: "ci", text: "Ivory Coast" }])
    expect(suggestAnswers("eus", gods).map((s) => s.key)).toEqual(["zeus"])
    expect(suggestAnswers("e", gods)).toEqual([])
    expect(suggestAnswers(" ", gods)).toEqual([])
    expect(suggestAnswers("h", gods, undefined, 2)).toHaveLength(2)
  })

  it("counts another item's exact name as wrong", () => {
    expect(checkTypedAnswer("Slovakia", others[0], others)).toEqual({ correct: false, typo: false, matchedKey: "sk" })
    expect(checkTypedAnswer("", ro, others)).toEqual({ correct: false, typo: false, matchedKey: null })
  })
})

describe("planning", () => {
  const items = ["ad", "al", "at", "ba", "be", "bg", "by", "ch", "cy", "cz", "de", "dk", "ee", "es", "fi", "fr"]
  const reviewed = (due: number, stability = 10): CardState => ({
    state: 2, due, stability, stabilityFast: stability, difficulty: 5, scheduledDays: 10, learningStep: 0, reps: 2, lapses: 0,
    lastReview: due - 10 * DAY, correctCount: 2, wrongCount: 0, streak: 2, lastAnsweredAt: due - 10 * DAY,
  })

  it("learns due cards first, oldest first, mixed with ten new ones", () => {
    const cards = new Map([
      ["at", reviewed(t0 - DAY)],
      ["be", reviewed(t0 - 3 * DAY)],
      ["ch", reviewed(t0 + DAY)],
    ])
    const plan = planSession({ mode: "learn", items, cards, now: t0, random: seededRandom(1) })
    expect(plan).toHaveLength(12)
    expect(plan.filter((key) => key === "be" || key === "at")).toEqual(["be", "at"])
    expect(plan).not.toContain("ch")
    expect(new Set(plan).size).toBe(12)
  })

  it("practices every item once", () => {
    const plan = planSession({ mode: "practice", items, cards: new Map(), now: t0, random: seededRandom(2) })
    expect([...plan].sort()).toEqual([...items].sort())
  })

  it("spreads new cards evenly", () => {
    expect(interleave<number | string>([1, 2, 3, 4], ["a", "b"])).toEqual([1, 2, "a", 3, "b", 4])
    expect(interleave<number | string>([1, 2], ["a", "b", "c"])).toEqual([1, "a", "b", 2, "c"])
    expect(interleave([], ["a"])).toEqual(["a"])
  })

  it("asks by choice until a card was right three times in a row, then by typing", () => {
    const modules = ["multiple-choice", "type-in", "match"] as const
    const streak = (count: number) => ({ ...reviewed(t0, 10), streak: count })
    expect(moduleFor(modules, "auto", undefined)).toBe("multiple-choice")
    expect(moduleFor(modules, "auto", streak(0))).toBe("multiple-choice")
    expect(moduleFor(modules, "auto", streak(2))).toBe("multiple-choice")
    expect(moduleFor(modules, "auto", streak(3))).toBe("type-in")
    expect(moduleFor(modules, "auto", { ...streak(3), state: 0 })).toBe("multiple-choice")
    expect(moduleFor(["multiple-choice", "match"], "auto", streak(5))).toBe("multiple-choice")
    expect(moduleFor(["type-in"], "auto", undefined)).toBe("type-in")
    expect(typeInHelp(undefined)).toBe("suggest")
    expect(typeInHelp(reviewed(t0, 3))).toBe("suggest")
    expect(typeInHelp({ ...reviewed(t0, 10), state: 3 })).toBe("suggest")
    expect(typeInHelp(reviewed(t0, 7))).toBe("free")
    expect(moduleFor(modules, "match", undefined)).toBe("match")
    expect(moduleFor(["multiple-choice"], "type-in", undefined)).toBe("multiple-choice")
  })

  it("picks four distinct choices with at most two look-alikes", () => {
    const similar = [["td", "ro", "ad", "md"]]
    const pool = ["ro", "ad", "md", "de", "fr", "it", "es"]
    for (let seed = 0; seed < 20; seed++) {
      const choices = pickChoices("ro", pool, similar, seededRandom(seed))
      expect(choices).toHaveLength(4)
      expect(new Set(choices).size).toBe(4)
      expect(choices).toContain("ro")
      expect(choices.filter((key) => ["ad", "md"].includes(key)).length).toBeLessThanOrEqual(2)
      expect(choices).not.toContain("td") // not in the pack
    }
  })

  it("puts a missed item back a few tasks later", () => {
    expect(requeue(["a", "b", "c", "d"], "x")).toEqual(["a", "b", "c", "x", "d"])
    expect(requeue(["a"], "x")).toEqual(["a", "x"])
  })
})

describe("upload", () => {
  const index: ContentIndex = {
    datasets: { countries: { version: 2, items: ["ro", "md", "de", "td"] } },
    packs: {
      "flags-europe": {
        dataset: "countries",
        items: ["ro", "md", "de"],
        exercises: [
          { id: "flag-to-name", modules: ["multiple-choice", "type-in", "match"] },
          { id: "name-to-flag", modules: ["multiple-choice"] },
        ],
      },
      "countries-europe": { dataset: "countries", items: ["ro", "md", "de"], exercises: [{ id: "locate-on-map", modules: ["map-tap"] }] },
    },
  }
  const now = t0 + 3_600_000
  const valid: SessionUpload = {
    id: "0b6c8a4e-8a0e-4c8b-9d2a-0f1e2d3c4b5a",
    packId: "flags-europe",
    mode: "learn",
    startedAt: t0,
    finishedAt: t0 + 60_000,
    locale: "de",
    contentVersion: 2,
    utcOffset: 60,
    answers: [
      { itemKey: "ro", exerciseId: "flag-to-name", module: "multiple-choice", correct: false, rating: 1, givenKey: "td", durationMs: 4_000, answeredAt: t0 + 4_000 },
      { itemKey: "de", exerciseId: "flag-to-name", module: "type-in", correct: true, rating: 4, givenKey: "de", durationMs: 1_500, answeredAt: t0 + 6_000 },
    ],
  }

  it("accepts a valid session", () => {
    expect(sessionUploadSchema.safeParse(valid).success).toBe(true)
    expect(checkUpload(valid, index, now)).toBeNull()
  })

  it("refuses unknown content", () => {
    expect(checkUpload({ ...valid, packId: "flags-asia" }, index, now)).toBe("unknown_pack")
    expect(checkUpload({ ...valid, answers: [{ ...valid.answers[0], itemKey: "td" }] }, index, now)).toBe("unknown_item")
    expect(checkUpload({ ...valid, answers: [{ ...valid.answers[0], exerciseId: "name-to-capital" }] }, index, now)).toBe("unknown_exercise")
    expect(checkUpload({ ...valid, answers: [{ ...valid.answers[1], exerciseId: "name-to-flag" }] }, index, now)).toBe("unknown_module")
    expect(checkUpload({ ...valid, contentVersion: 3 }, index, now)).toBe("unknown_content_version")
  })

  it("refuses impossible times and ratings", () => {
    expect(checkUpload({ ...valid, finishedAt: now + DAY, startedAt: now + DAY - 1000 }, index, now)).toBe("in_future")
    expect(checkUpload({ ...valid, startedAt: t0 + 5_000 }, index, now)).toBe("answer_outside_session")
    expect(checkUpload({ ...valid, startedAt: now - 70 * DAY, finishedAt: now - 70 * DAY + 1000 }, index, now)).toBe("too_old")
    expect(checkUpload({ ...valid, answers: [{ ...valid.answers[0], correct: true, rating: 4 }] }, index, now)).toBe("bad_rating")
    expect(checkUpload({ ...valid, answers: valid.answers.map((a) => ({ ...a, durationMs: 590_000 })) }, index, now)).toBe("bad_duration")
  })

  it("checks map tries and time trials", () => {
    const map = (attempt: number, rating: number) => ({ itemKey: "ro", exerciseId: "locate-on-map", module: "map-tap" as const, correct: attempt === 1, rating, givenKey: null, durationMs: 1_000, answeredAt: t0 + 4_000, attempt })
    const trial: SessionUpload = { ...valid, packId: "countries-europe", mode: "practice", format: "time-trial", difficulty: "hard", answers: [map(1, 4)] }
    expect(checkUpload(trial, index, now)).toBeNull()
    expect(checkUpload({ ...trial, answers: [map(2, 1)] }, index, now)).toBeNull()
    expect(checkUpload({ ...trial, answers: [{ ...map(2, 1), correct: true, rating: 3 }] }, index, now)).toBe("bad_attempt")
    expect(checkUpload({ ...trial, answers: [{ ...map(1, 3), attempt: undefined }] }, index, now)).toBe("bad_attempt")
    expect(checkUpload({ ...valid, answers: [{ ...valid.answers[0], attempt: 1 }] }, index, now)).toBe("bad_attempt")
    expect(checkUpload({ ...trial, difficulty: "easy" }, index, now)).toBe("bad_rating")
    expect(checkUpload({ ...trial, mode: "learn" }, index, now)).toBe("bad_format")
  })

  it("refuses malformed bodies", () => {
    expect(sessionUploadSchema.safeParse({ ...valid, id: "not-a-uuid" }).success).toBe(false)
    expect(sessionUploadSchema.safeParse({ ...valid, answers: [] }).success).toBe(false)
    expect(sessionUploadSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false)
  })
})

describe("score", () => {
  it("weighs map tries 100 / 50 / 25 / 0 and counts only the first answer per item", () => {
    const answers = [
      { itemKey: "a", correct: true, attempt: 1 },
      { itemKey: "b", correct: false, attempt: 2 },
      { itemKey: "c", correct: false, attempt: 3 },
      { itemKey: "d", correct: false, attempt: 0 },
      { itemKey: "d", correct: true, attempt: 1 },
    ]
    expect(scorePercent(answers)).toBe(43.8)
    // 46 countries, three found on the second try: about 97 %.
    const run = Array.from({ length: 46 }, (_, i) => ({ itemKey: `k${i}`, correct: i >= 3, attempt: i < 3 ? 2 : 1 }))
    expect(scorePercent(run)).toBe(96.7)
    // Unanswered items of a time trial count 0.
    expect(scorePercent(run.slice(0, 23), 46)).toBe(46.7)
    expect(scorePercent([{ itemKey: "a", correct: true }, { itemKey: "b", correct: false }])).toBe(50)
  })

  it("counts a time trial only when every item was asked once", () => {
    const items = ["a", "b"]
    expect(isCompleteRun("time-trial", [{ itemKey: "a", correct: true }, { itemKey: "b", correct: false }], items)).toBe(true)
    expect(isCompleteRun("time-trial", [{ itemKey: "a", correct: true }], items)).toBe(false)
    expect(isCompleteRun("time-trial", [{ itemKey: "a", correct: true }, { itemKey: "a", correct: true }], items)).toBe(false)
    expect(isCompleteRun(undefined, [{ itemKey: "a", correct: true }, { itemKey: "b", correct: false }], items)).toBe(false)
  })

  it("ranks runs by percentage, then time", () => {
    expect(beats({ scorePercent: 90, timeMs: 100_000 }, null)).toBe(true)
    expect(beats({ scorePercent: 95, timeMs: 200_000 }, { scorePercent: 90, timeMs: 100_000 })).toBe(true)
    expect(beats({ scorePercent: 90, timeMs: 90_000 }, { scorePercent: 90, timeMs: 100_000 })).toBe(true)
    expect(beats({ scorePercent: 90, timeMs: 100_000 }, { scorePercent: 90, timeMs: 100_000 })).toBe(false)
    expect(beats({ scorePercent: 85, timeMs: 10_000 }, { scorePercent: 90, timeMs: 100_000 })).toBe(false)
  })
})

describe("order", () => {
  const position: Record<string, number> = { mercury: 1, venus: 2, earth: 3, mars: 4 }
  const valueOf = (key: string) => position[key]

  it("sorts by value, smallest first", () => {
    expect(expectedOrder(["mars", "venus", "mercury", "earth"], valueOf)).toEqual(["mercury", "venus", "earth", "mars"])
  })

  it("marks each item right where it sits in its place", () => {
    const result = checkOrder(["mercury", "earth", "venus", "mars"], valueOf)
    expect(Object.fromEntries(result)).toEqual({ mercury: true, earth: false, venus: false, mars: true })
  })

  it("lets items with the same value swap", () => {
    const same = { a: 1, b: 2, c: 2 } as Record<string, number>
    expect([...checkOrder(["a", "c", "b"], (key) => same[key]).values()]).toEqual([true, true, true])
  })

  it("never starts a board already in order", () => {
    for (let seed = 1; seed < 40; seed++) {
      const board = shuffleUnsorted(["mercury", "venus"], valueOf, seededRandom(seed))
      expect(board).toEqual(["venus", "mercury"])
    }
  })

  it("rates like a choice: never Easy, Hard when slow", () => {
    expect(rateAnswer("order", { correct: true, durationMs: 2_000 })).toBe(3)
    expect(rateAnswer("order", { correct: true, durationMs: 9_000 })).toBe(2)
    expect(isRatingAllowed("order", true, 4)).toBe(false)
    expect(isRatingAllowed("order", false, 1)).toBe(true)
  })
})

describe("answers that several items share", () => {
  const planet: Record<string, string> = { io: "Jupiter", europa: "Jupiter", ganymede: "Jupiter", titan: "Saturn", mimas: "Saturn", triton: "Neptune", phobos: "Mars" }
  const keys = Object.keys(planet)

  it("offers each answer text only once", () => {
    for (let seed = 1; seed < 30; seed++) {
      const choices = pickChoices("io", keys, [], seededRandom(seed), 4, (key) => planet[key])
      expect(choices).toContain("io")
      expect(new Set(choices.map((key) => planet[key])).size).toBe(choices.length)
      expect(choices).toHaveLength(4)
    }
  })

  it("suggests a shared answer once", () => {
    const candidates = keys.map((key) => ({ key, texts: [planet[key]] }))
    expect(suggestAnswers("jup", candidates).map((s) => s.text)).toEqual(["Jupiter"])
  })
})
