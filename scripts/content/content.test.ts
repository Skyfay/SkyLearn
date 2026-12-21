import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { runContent } from "./build"

// The real content under content/: it must pass the build, and the facts the packs promise hold.

const root = path.resolve(import.meta.dirname, "../..")
const check = runContent({ root, mode: "check" })
const content = check.content!
const countries = content.datasets.countries
const en = countries.i18n.en.items
const de = countries.i18n.de.items
const byKey = new Map(countries.items.map((item) => [item.key, item]))

// The Europe list of the GeoGuessr (Seterra) quiz: with Kosovo, Cyprus and Russia, without Turkey.
const EUROPE = [
  "ad", "al", "at", "ba", "be", "bg", "by", "ch", "cy", "cz", "de", "dk", "ee", "es", "fi", "fr",
  "gb", "gr", "hr", "hu", "ie", "is", "it", "li", "lt", "lu", "lv", "mc", "md", "me", "mk", "mt",
  "nl", "no", "pl", "pt", "ro", "rs", "ru", "se", "si", "sk", "sm", "ua", "va", "xk",
]

describe("content", () => {
  it("passes the content check without warnings", () => {
    expect(check.errors).toEqual([])
    expect(check.warnings).toEqual([])
  })

  it("has the 193 UN members plus Vatican City, Palestine, Kosovo and Taiwan", () => {
    expect(countries.items).toHaveLength(197)
    for (const key of ["va", "ps", "xk", "tw"]) expect(byKey.has(key)).toBe(true)
  })

  it("puts every country in a region and transcontinental Russia in two", () => {
    for (const item of countries.items) expect(item.regions?.length, item.key).toBeGreaterThan(0)
    expect(byKey.get("ru")?.regions).toEqual(["europe", "asia"])
    expect(byKey.get("cy")?.regions).toEqual(["europe"])
    expect(byKey.get("tr")?.regions).toEqual(["asia"])
    const counts = Object.fromEntries(countries.dataset.regions!.map((region) => [region, countries.items.filter((item) => item.regions?.includes(region)).length]))
    expect(counts).toEqual({ africa: 54, asia: 49, europe: 46, "north-america": 23, oceania: 14, "south-america": 12 })
  })

  it("names every country and its capital in English and German", () => {
    for (const { key } of countries.items) {
      expect(en[key]?.name, key).toBeTruthy()
      expect(en[key]?.capital, key).toBeTruthy()
      expect(de[key]?.name, key).toBeTruthy()
      expect(de[key]?.capital, key).toBeTruthy()
    }
    expect(en.cz.name).toBe("Czechia")
    expect(de.ch.name).toBe("Schweiz")
    expect(de.ch.capital).toBe("Bern")
    expect(de.by.aliases?.name).toContain("Weissrussland")
  })

  it("keeps country names unique per language, so answers are never ambiguous", () => {
    for (const text of [en, de]) {
      const names = Object.values(text).map((entry) => entry.name.toLowerCase())
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it("has flags-europe with the 46 countries of the GeoGuessr list", () => {
    const pack = content.packs.find((entry) => entry.id === "flags-europe")!
    expect([...pack.items].sort()).toEqual(EUROPE)
    expect(pack.items).not.toContain("tr")
    expect(pack.exercises.map((exercise) => exercise.id)).toEqual(["flag-to-name", "name-to-flag", "flag-on-map"])
  })

  it("has the 26 cantons, the 16 states with their capitals and the big cities of Germany", () => {
    const keys = (id: string) => content.packs.find((entry) => entry.id === id)!.items
    expect(keys("cantons-switzerland")).toHaveLength(26)
    expect(keys("states-germany")).toHaveLength(16)
    // The city states are their own capitals and stay out of the capitals pack.
    expect(keys("capitals-germany")).toHaveLength(13)
    expect(keys("capitals-germany")).not.toContain("be")
    expect(keys("cities-germany")).toHaveLength(79)
    expect(keys("cities-germany-top-20")).toHaveLength(20)
    expect(keys("cities-germany-top-20")).toContain("berlin")
    const cantons = content.datasets["swiss-cantons"].i18n.de.items
    expect(cantons.vs).toMatchObject({ name: "Wallis", capital: "Sitten" })
    expect(content.datasets["german-states"].i18n.de.items.ni.capital).toBe("Hannover")
    for (const id of ["swiss-cantons", "german-states", "german-cities", "us-states", "austrian-states"]) {
      for (const text of Object.values(content.datasets[id].i18n)) {
        const names = Object.values(text.items).map((entry) => entry.name.toLowerCase())
        expect(new Set(names).size, id).toBe(names.length)
      }
    }
  })

  it("has the 50 US states and the 9 Austrian states with their capitals", () => {
    const keys = (id: string) => content.packs.find((entry) => entry.id === id)!.items
    expect(keys("states-united-states")).toHaveLength(50)
    expect(keys("states-united-states")).not.toContain("dc")
    expect(keys("capitals-united-states")).toHaveLength(50)
    expect(keys("flags-united-states")).toHaveLength(50)
    expect(keys("states-austria")).toHaveLength(9)
    // Vienna is its own capital and stays out of the capitals pack.
    expect(keys("capitals-austria")).toHaveLength(8)
    expect(keys("capitals-austria")).not.toContain("w")
    expect(content.datasets["austrian-states"].i18n.de.items.noe).toMatchObject({ name: "Niederösterreich", capital: "St. Pölten" })
    expect(content.datasets["us-states"].i18n.de.items.ca.name).toBe("Kalifornien")
  })
})

describe("constellations", () => {
  it("has the 88 constellations with the zodiac and the well-known ones as packs", () => {
    const keys = (id: string) => content.packs.find((entry) => entry.id === id)!.items
    expect(keys("constellations-all")).toHaveLength(88)
    expect([...keys("constellations-zodiac")].sort()).toEqual(["aqr", "ari", "cap", "cnc", "gem", "leo", "lib", "psc", "sco", "sgr", "tau", "vir"])
    expect(keys("constellations-well-known")).toHaveLength(20)
    const de = content.datasets.constellations.i18n.de.items
    expect(de.uma.name).toBe("Grosser Bär")
    expect(de.cma.aliases?.name).toContain("Canis Major")
    for (const text of Object.values(content.datasets.constellations.i18n)) {
      const names = Object.values(text.items).map((entry) => entry.name.toLowerCase())
      expect(new Set(names).size).toBe(names.length)
    }
  })
})

describe("content build output", () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "skylearn-content-"))
  afterAll(() => fs.rmSync(outDir, { recursive: true, force: true }))
  const build = runContent({ root, mode: "build", outDir })
  const index = JSON.parse(fs.readFileSync(path.join(outDir, "content/index.json"), "utf8"))
  const load = (url: string) => JSON.parse(fs.readFileSync(path.join(outDir, url), "utf8"))

  it("writes an index with hashed files per dataset locale and pack", () => {
    expect(build.errors).toEqual([])
    expect(index.locales).toEqual(["en", "de"])
    expect(index.datasets.countries.version).toBeGreaterThanOrEqual(1)
    expect(index.datasets.countries.files.de).toMatch(/^\/content\/files\/countries\.de\.[0-9a-f]{10}\.json$/)
    const pack = index.packs.find((entry: { id: string }) => entry.id === "flags-europe")
    expect(pack).toMatchObject({ dataset: "countries", collection: "geography", group: "europe", itemCount: 46 })
    expect(pack.file).toMatch(/^\/content\/files\/flags-europe\.[0-9a-f]{10}\.json$/)
    expect(load(pack.file).items).toHaveLength(46)
  })

  it("merges the text of one language into the dataset file and points at hashed flags", () => {
    const file = load(index.datasets.countries.files.de)
    expect(file.locale).toBe("de")
    const ch = file.items.find((item: { key: string }) => item.key === "ch")
    expect(ch).toMatchObject({ key: "ch", name: "Schweiz", capital: "Bern", flagAspect: "1:1", regions: ["europe"] })
    expect(ch.flag).toMatch(/^\/flags\/ch\.[0-9a-f]{10}\.svg$/)
    expect(fs.existsSync(path.join(outDir, ch.flag))).toBe(true)
    expect(file.similar.flag).toContainEqual(["id", "mc", "pl"])
  })

  it("puts coats of arms under images/, per dataset", () => {
    const file = load(index.datasets["swiss-cantons"].files.de)
    const be = file.items.find((item: { key: string }) => item.key === "be")
    expect(be.arms).toMatch(/^\/images\/swiss-cantons\/be\.[0-9a-f]{10}\.svg$/)
    expect(fs.existsSync(path.join(outDir, be.arms))).toBe(true)
  })
})
