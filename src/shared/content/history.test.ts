import { describe, expect, it } from "vitest"
import { checkHistory, nextLock, staleDatasets } from "./history"
import type { ContentLock, Renames } from "./schema"
import type { ValidatedContent } from "./validate"

function content(items: string[], exercises: string[]): ValidatedContent {
  return {
    datasets: {
      countries: {
        dataset: { id: "countries", properties: {} },
        items: items.map((key) => ({ key })),
        i18n: {},
      },
    },
    packs: [
      {
        id: "flags-europe",
        dataset: "countries",
        title: { en: "Flags" },
        collection: "geography",
        group: "europe",
        exercises: exercises.map((id) => ({ id, prompt: "flag", answer: "name", modules: [{ type: "multiple-choice" }] })),
        items,
      },
    ],
    maps: {},
  }
}

const lock: ContentLock = {
  datasets: { countries: { version: 3, hash: "aaa", items: ["ch", "cz", "ro"], exercises: ["flag-to-name"] } },
}

function renames(entry: Renames["datasets"][string]): Renames {
  return { datasets: { countries: entry } }
}

const messages = (issues: { message: string }[]) => issues.map((issue) => issue.message)

describe("checkHistory", () => {
  it("passes when nothing disappeared", () => {
    expect(checkHistory(content(["ch", "cz", "ro", "sm"], ["flag-to-name", "name-to-flag"]), lock, undefined)).toEqual([])
  })

  it("refuses a key or exercise id that disappears without an entry", () => {
    expect(messages(checkHistory(content(["ch", "cz"], ["flag-to-country"]), lock, undefined))).toEqual([
      'countries: item key "ro" disappeared, add it under "items" (renamed) or "removedItems"',
      'countries: exercise id "flag-to-name" disappeared, add it under "exercises" (renamed) or "removedExercises"',
    ])
  })

  it("accepts renames and removals", () => {
    const now = content(["ch", "cs"], ["flag-to-country"])
    expect(checkHistory(now, lock, renames({ items: { cz: "cs" }, removedItems: ["ro"], exercises: { "flag-to-name": "flag-to-country" } }))).toEqual([])
  })

  it("follows a chain of renames", () => {
    const now = content(["ch", "cz", "ro2"], ["flag-to-name"])
    expect(checkHistory(now, lock, renames({ items: { ro: "ro1", ro1: "ro2" } }))).toEqual([])
    expect(messages(checkHistory(now, lock, renames({ items: { ro: "ro1", ro1: "ro" } })))).toEqual([
      'countries: the renames of item key "ro" go round in a circle',
      'countries: the renames of item key "ro1" go round in a circle',
    ])
  })

  it("refuses entries that do not fit the content", () => {
    const now = content(["ch", "cz", "ro"], ["flag-to-name"])
    expect(
      messages(checkHistory(now, lock, renames({ items: { ch: "cz", sk: "xx" }, removedItems: ["sk"], exercises: {} }))),
    ).toEqual([
      'countries: item key "ch" is listed as renamed or removed but still exists',
      'countries: item key "sk" is listed as both renamed and removed',
      'countries: item key "sk" is renamed to "xx", which does not exist',
    ])
    expect(messages(checkHistory(now, lock, { datasets: { gods: {} } }))).toEqual(['dataset "gods" does not exist'])
  })

  it("never lets a dataset disappear", () => {
    const empty: ValidatedContent = { datasets: {}, packs: [], maps: {} }
    expect(messages(checkHistory(empty, lock, undefined))).toEqual([
      "the dataset is gone, progress hangs on it, so datasets are never removed",
    ])
  })
})

describe("content lock", () => {
  const now = content(["ch", "cz", "ro"], ["flag-to-name"])

  it("is stale when the data, the keys or the exercise ids change", () => {
    expect(staleDatasets(now, lock, { countries: "aaa" })).toEqual([])
    expect(staleDatasets(now, lock, { countries: "bbb" })).toEqual(["countries"])
    expect(staleDatasets(content(["ch", "cz", "ro", "sk"], ["flag-to-name"]), lock, { countries: "aaa" })).toEqual(["countries"])
    expect(staleDatasets(content(["ch", "cz", "ro"], ["flag-to-name", "name-to-flag"]), lock, { countries: "aaa" })).toEqual(["countries"])
    expect(staleDatasets(now, undefined, { countries: "aaa" })).toEqual(["countries"])
  })

  it("raises a dataset's version only when its data changed", () => {
    expect(nextLock(now, lock, { countries: "aaa" }).datasets.countries.version).toBe(3)
    expect(nextLock(now, lock, { countries: "bbb" }).datasets.countries).toEqual({
      version: 4,
      hash: "bbb",
      items: ["ch", "cz", "ro"],
      exercises: ["flag-to-name"],
    })
    expect(nextLock(now, undefined, { countries: "aaa" }).datasets.countries.version).toBe(1)
  })
})
