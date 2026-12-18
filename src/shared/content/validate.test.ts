import { describe, expect, it } from "vitest"
import { validateContent, type RawContent } from "./validate"

/** A small valid content set; each test breaks one thing. */
function fixture(): RawContent {
  return {
    locales: ["en", "de"],
    baseLocale: "en",
    datasets: {
      countries: {
        dataset: {
          id: "countries",
          regions: ["europe", "asia"],
          tags: ["microstate"],
          properties: {
            name: { type: "text", localized: true },
            capital: { type: "text", localized: true },
            flag: { type: "image", source: "flag-icons" },
            flagAspect: { type: "ratio" },
          },
        },
        items: [
          { key: "ch", regions: ["europe"], flagAspect: "1:1" },
          { key: "ru", regions: ["europe", "asia"], flagAspect: "2:3" },
          { key: "sm", regions: ["europe"], tags: ["microstate"], flagAspect: "3:4" },
          { key: "jp", regions: ["asia"], flagAspect: "2:3" },
        ],
        i18n: {
          en: {
            items: {
              ch: { name: "Switzerland", capital: "Bern" },
              ru: { name: "Russia", capital: "Moscow" },
              sm: { name: "San Marino", capital: "San Marino" },
              jp: { name: "Japan", capital: "Tokyo", aliases: { name: ["Nippon"] } },
            },
          },
          de: {
            items: {
              ch: { name: "Schweiz", capital: "Bern" },
              ru: { name: "Russland", capital: "Moskau" },
              sm: { name: "San Marino", capital: "San Marino" },
              jp: { name: "Japan", capital: "Tokio" },
            },
          },
        },
        similar: { groups: { flag: [["ch", "sm"]] } },
      },
    },
    packs: {
      "flags-europe": {
        id: "flags-europe",
        dataset: "countries",
        title: { en: "Flags of Europe", de: "Flaggen Europas" },
        collection: "geography",
        group: "europe",
        filter: { regions: ["europe"] },
        exercises: [
          { id: "flag-to-name", prompt: "flag", answer: "name", modules: [{ type: "multiple-choice" }, { type: "type-in" }] },
          { id: "name-to-flag", prompt: "name", answer: "flag", modules: [{ type: "multiple-choice" }] },
        ],
      },
    },
  }
}

type Fixture = ReturnType<typeof fixture>
// The fixture is plain JSON; tests reach into it without the schema types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

function messages(raw: RawContent): string[] {
  return validateContent(raw).errors.map((issue) => `${issue.file}: ${issue.message}`)
}

function changed(edit: (raw: Loose) => void): Fixture {
  const raw = fixture()
  edit(raw)
  return raw
}

describe("validateContent", () => {
  it("accepts valid content and resolves the pack's items", () => {
    const result = validateContent(fixture())
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.content?.packs[0].items).toEqual(["ch", "ru", "sm"])
  })

  it("selects items by region, tag, include and exclude", () => {
    const items = (filter: object) =>
      validateContent(changed((raw) => (raw.packs["flags-europe"].filter = filter))).content?.packs[0].items
    expect(items({ regions: ["asia"] })).toEqual(["ru", "jp"])
    expect(items({ regions: ["europe"], tags: ["microstate"] })).toEqual(["sm"])
    expect(items({ regions: ["asia"], include: ["ch"], exclude: ["ru"] })).toEqual(["ch", "jp"])
    expect(items({ include: ["sm", "jp"] })).toEqual(["sm", "jp"])
    expect(items({ exclude: ["ru"] })).toEqual(["ch", "sm", "jp"])
  })

  it("refuses unknown regions, tags, fields and duplicate keys", () => {
    expect(
      messages(
        changed((raw) => {
          const items = raw.datasets.countries.items
          items[0].regions = ["europa"]
          items[1].tags = ["huge"]
          items[2].population = 33_000
          items.push({ key: "ch", regions: ["europe"], flagAspect: "1:1" })
        }),
      ),
    ).toEqual([
      'datasets/countries/items.json: item "ch": region "europa" is not listed in dataset.json',
      'datasets/countries/items.json: item "ru": tag "huge" is not listed in dataset.json',
      'datasets/countries/items.json: item "sm": unknown field "population"',
      'datasets/countries/items.json: item "ch" appears twice',
    ])
  })

  it("checks item keys and stored values", () => {
    expect(messages(changed((raw) => (raw.datasets.countries.items[0].key = "CH")))[0]).toContain("items.json: 0.key")
    expect(messages(changed((raw) => (raw.datasets.countries.items[0].flagAspect = "square")))).toEqual([
      'datasets/countries/items.json: item "ch": "flagAspect" must be written as "height:width"',
    ])
    expect(messages(changed((raw) => delete raw.datasets.countries.items[0].flagAspect))).toEqual([
      'datasets/countries/items.json: item "ch": "flagAspect" is missing',
    ])
  })

  it("checks images when told how", () => {
    const result = validateContent(fixture(), { hasImage: (_source, _dataset, key) => key !== "sm" })
    expect(result.errors.map((issue) => issue.message)).toEqual(['item "sm": no flag-icons image for "sm"'])
  })

  it("requires every localized text in the source language and only warns for translations", () => {
    const raw = changed((raw) => {
      delete raw.datasets.countries.i18n.en.items.ru.capital
      delete raw.datasets.countries.i18n.de.items.jp
    })
    const result = validateContent(raw)
    expect(result.errors.map((issue) => issue.message)).toEqual(['item "ru": "capital" is missing'])
    expect(result.warnings.map((issue) => issue.message)).toEqual(['item "jp": "name" is not translated', 'item "jp": "capital" is not translated'])
  })

  it("requires the source language file", () => {
    expect(messages(changed((raw) => delete raw.datasets.countries.i18n.en))).toEqual([
      "datasets/countries/i18n/en.json: is required: it is the source language",
    ])
    expect(messages(changed((raw) => (raw.datasets.countries.i18n.fr = { items: {} })))).toEqual([
      'datasets/countries/i18n/fr.json: "fr" is not in the locale list',
    ])
  })

  it("refuses unknown keys and fields in translations", () => {
    expect(
      messages(
        changed((raw) => {
          raw.datasets.countries.i18n.de.items.xx = { name: "Nirgendwo" }
          raw.datasets.countries.i18n.de.items.ch.flagAspect = "1:1"
          raw.datasets.countries.i18n.de.items.ru.aliases = { flag: ["Trikolore"] }
        }),
      ),
    ).toEqual([
      'datasets/countries/i18n/de.json: item "ch": "flagAspect" is not a localized property',
      'datasets/countries/i18n/de.json: item "ru": aliases for "flag", which is not a text property',
      'datasets/countries/i18n/de.json: item "xx" is not in items.json',
    ])
  })

  it("enforces Swiss spelling in German text", () => {
    const raw = changed((raw) => {
      raw.datasets.countries.i18n.de.items.ru.aliases = { name: ["Großrussland"] }
      raw.packs["flags-europe"].title.de = "Flaggen Europas (groß)"
    })
    expect(messages(raw)).toEqual([
      'datasets/countries/i18n/de.json: item "ru": use "ss" instead of "ß"',
      'packs/flags-europe.json: title: use "ss" instead of "ß"',
    ])
  })

  it("checks similar groups", () => {
    expect(messages(changed((raw) => (raw.datasets.countries.similar.groups = { shape: [["ch", "xx", "ch"]] })))).toEqual([
      'datasets/countries/similar.json: "shape" is not a property of the dataset',
      "datasets/countries/similar.json: group ch, xx, ch lists an item twice",
      'datasets/countries/similar.json: item "xx" is not in items.json',
    ])
  })

  it("matches ids to folder and file names", () => {
    expect(messages(changed((raw) => (raw.packs["flags-europe"].id = "flags-eu")))).toEqual([
      'packs/flags-europe.json: id "flags-eu" must match the file name "flags-europe"',
    ])
    expect(messages(changed((raw) => (raw.datasets.countries.dataset.id = "nations")))).toEqual([
      'datasets/countries/dataset.json: id "nations" must match the folder name "countries"',
    ])
  })

  it("checks a pack's dataset, title and filter", () => {
    expect(
      messages(
        changed((raw) => {
          const pack = raw.packs["flags-europe"]
          pack.title = { de: "Flaggen", fr: "Drapeaux" }
          pack.filter = { regions: ["africa"], include: ["xx"] }
        }),
      ),
    ).toEqual([
      'packs/flags-europe.json: title: "en" is required',
      'packs/flags-europe.json: title: "fr" is not in the locale list',
      'packs/flags-europe.json: filter: region "africa" is not listed in the dataset',
      'packs/flags-europe.json: filter: item "xx" is not in the dataset',
      "packs/flags-europe.json: the filter leaves no items",
    ])
    expect(messages(changed((raw) => (raw.packs["flags-europe"].dataset = "gods")))).toEqual([
      'packs/flags-europe.json: dataset "gods" does not exist',
    ])
    expect(messages(changed((raw) => (raw.packs["flags-europe"].filter = { tags: ["microstate"], exclude: ["sm"] })))).toEqual([
      "packs/flags-europe.json: the filter leaves no items",
    ])
  })

  it("only allows modules from the registry, with their config", () => {
    expect(
      messages(
        changed((raw) => {
          raw.packs["flags-europe"].exercises[0].modules = [
            { type: "drag-and-drop" },
            { type: "type-in", config: { keyboard: "qwerty" } },
            { type: "multiple-choice", config: { options: 4 } },
          ]
        }),
      ),
    ).toEqual([
      'packs/flags-europe.json: exercise "flag-to-name": unknown module "drag-and-drop"',
      'packs/flags-europe.json: exercise "flag-to-name": type-in config: keyboard: Invalid option: expected one of "text"|"numeric"',
      'packs/flags-europe.json: exercise "flag-to-name": multiple-choice config: Unrecognized key: "options"',
    ])
  })

  it("checks that a map has a shape for every item of the pack", () => {
    const map = (labels: Record<string, [number, number]>) => ({
      id: "europe",
      source: "test",
      rotate: [-10, -52],
      view: [
        [-24, 34],
        [46, 71],
      ],
      labels,
      markers: [],
      topology: { type: "Topology", arcs: [], objects: { countries: { type: "GeometryCollection", geometries: [] } } },
    })
    const withMap = (labels: Record<string, [number, number]>) =>
      changed((raw) => {
        raw.datasets.countries.dataset.properties.shape = { type: "geo", source: "natural-earth" }
        raw.packs["flags-europe"].exercises.push({ id: "locate-on-map", prompt: "name", answer: "shape", modules: [{ type: "map-tap", config: { map: "europe" } }] })
        raw.maps = { europe: map(labels) }
      })
    expect(messages(withMap({ ch: [8, 47], ru: [40, 55], sm: [12.4, 43.9] }))).toEqual([])
    expect(messages(withMap({ ch: [8, 47] }))).toEqual(['packs/flags-europe.json: exercise "locate-on-map": map "europe" has no shape for ru, sm'])
  })

  it("checks that a module can ask the prompt and take the answer", () => {
    expect(
      messages(
        changed((raw) => {
          raw.packs["flags-europe"].exercises[1].modules = [{ type: "type-in" }, { type: "map-tap", config: { map: "europe" } }]
        }),
      ),
    ).toEqual([
      'packs/flags-europe.json: exercise "name-to-flag": type-in cannot take a property of type image as the answer',
      'packs/flags-europe.json: exercise "name-to-flag": map "europe" does not exist in content/maps/',
      'packs/flags-europe.json: exercise "name-to-flag": map-tap cannot take a property of type image as the answer',
    ])
    expect(
      messages(changed((raw) => (raw.packs["flags-europe"].exercises[0].prompt = "flagAspect"))),
    ).toEqual([
      'packs/flags-europe.json: exercise "flag-to-name": multiple-choice cannot show a property of type ratio as the prompt',
      'packs/flags-europe.json: exercise "flag-to-name": type-in cannot show a property of type ratio as the prompt',
    ])
  })

  it("refuses unknown properties and duplicate exercises", () => {
    expect(
      messages(
        changed((raw) => {
          const exercises = raw.packs["flags-europe"].exercises
          exercises[0].answer = "shape"
          exercises[1].id = "flag-to-name"
        }),
      ),
    ).toEqual([
      'packs/flags-europe.json: exercise "flag-to-name": answer "shape" is not a property of the dataset',
      'packs/flags-europe.json: exercise "flag-to-name" appears twice',
    ])
  })

  it("requires the same direction for an exercise id shared by two packs", () => {
    const raw = changed((raw) => {
      raw.packs["flags-asia"] = {
        ...structuredClone(raw.packs["flags-europe"]),
        id: "flags-asia",
        filter: { regions: ["asia"] },
        exercises: [{ id: "flag-to-name", prompt: "name", answer: "flag", modules: [{ type: "multiple-choice" }] }],
      }
    })
    expect(messages(raw)).toEqual([
      'packs/flags-europe.json: exercise "flag-to-name": pack "flags-asia" uses this id for name -> flag; a different direction needs a new id',
    ])
  })

  it("requires values for optional properties an exercise asks about", () => {
    const raw = changed((raw) => {
      raw.datasets.countries.dataset.properties.capital.required = false
      delete raw.datasets.countries.i18n.en.items.sm.capital
      raw.packs["flags-europe"].exercises.push({ id: "name-to-capital", prompt: "name", answer: "capital", modules: [{ type: "flashcard" }] })
    })
    expect(messages(raw)).toEqual(['packs/flags-europe.json: exercise "name-to-capital": sm has no "capital"'])
  })
  it("checks the wrong answers an item brings for multiple choice", () => {
    const raw = changed((raw) => {
      raw.packs["flags-europe"].exercises.push({
        id: "name-to-capital",
        prompt: "name",
        answer: "capital",
        modules: [{ type: "multiple-choice", config: { distractors: ["capital", "flag", "nope"] } }],
      })
    })
    expect(messages(raw)).toEqual([
      'packs/flags-europe.json: exercise "name-to-capital": distractor "capital" is the answer',
      'packs/flags-europe.json: exercise "name-to-capital": distractor "flag" is not a text property of the dataset',
      'packs/flags-europe.json: exercise "name-to-capital": distractor "nope" is not a text property of the dataset',
    ])
  })

  it("checks the number and tolerance of estimates", () => {
    const raw = changed((raw) => {
      raw.datasets.countries.dataset.properties.area = { type: "number", required: false }
      raw.datasets.countries.dataset.properties.areaTolerance = { type: "number", required: false }
      raw.datasets.countries.items[0].area = 41285
      raw.packs["flags-europe"].exercises.push({
        id: "name-to-capital",
        prompt: "name",
        answer: "capital",
        modules: [{ type: "estimate", config: { value: "area", tolerance: "areaTolerance" } }],
      })
    })
    expect(messages(raw)).toEqual([
      'packs/flags-europe.json: exercise "name-to-capital": item "ch" has a value for area but no positive areaTolerance',
      'packs/flags-europe.json: exercise "name-to-capital": items without "area" need another module than estimate',
    ])
  })
})
