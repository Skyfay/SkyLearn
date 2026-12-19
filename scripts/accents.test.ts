import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { ACCENT_DARK, ACCENTS, accentProblem, contrastRatio, foregroundFor, parseAccent, readInstance, relativeLuminance } from "../src/shared/instance"

// The accent presets live in src/client/styles.css; every one needs both themes, and the text on
// the accent (buttons, the logo tile) must stay readable: at least 4.5:1 (WCAG AA).
const css = readFileSync(new URL("../src/client/styles.css", import.meta.url), "utf8")

function preset(id: string, dark: boolean) {
  const selector = dark ? `.dark[data-accent="${id}"], .dark [data-accent="${id}"] {` : `[data-accent="${id}"] {`
  const start = css.indexOf(`\n${selector}`)
  if (start < 0) return null
  const block = css.slice(start, css.indexOf("}", start))
  return {
    primary: /--primary: (#[0-9a-f]{6});/.exec(block)?.[1],
    foreground: /--primary-foreground: (#[0-9a-f]{6});/.exec(block)?.[1],
  }
}

describe("accent presets", () => {
  for (const id of ACCENTS) {
    for (const dark of [false, true]) {
      it(`${id} (${dark ? "dark" : "light"}) is readable`, () => {
        const values = preset(id, dark)
        expect(values?.primary, "preset missing in styles.css").toBeTruthy()
        expect(values?.foreground).toBeTruthy()
        const ratio = contrastRatio(relativeLuminance(values!.primary!), relativeLuminance(values!.foreground!))
        expect(ratio).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe("instance", () => {
  it("falls back to the defaults", () => {
    expect(readInstance({})).toMatchObject({ name: "SkyLearn", accent: "indigo", landingPage: false, guestMode: true, footerColumns: [], sponsorUrl: null, operator: null, logoUrl: null })
  })

  it("turns guest mode off only with false", () => {
    expect(readInstance({ GUEST_MODE: "false" }).guestMode).toBe(false)
    expect(readInstance({ GUEST_MODE: " FALSE " }).guestMode).toBe(false)
    expect(readInstance({ GUEST_MODE: false }).guestMode).toBe(false)
    expect(readInstance({ GUEST_MODE: "" }).guestMode).toBe(true)
    expect(readInstance({ GUEST_MODE: "true" }).guestMode).toBe(true)
  })

  it("accepts presets and hex colours only", () => {
    expect(parseAccent("Teal")).toBe("teal")
    expect(parseAccent("#12AB34")).toBe("#12ab34")
    expect(parseAccent("red; background: url(x)")).toBe("indigo")
  })

  it("checks an own accent against both themes", () => {
    expect(accentProblem("#0e7490")).toBeNull()
    expect(accentProblem("#6366f1")).toBe("text")
    expect(accentProblem("#ffd400")).toBe("light")
    expect(accentProblem("#222222")).toBe("dark")
  })

  it("picks the readable foreground for a custom accent", () => {
    expect(foregroundFor("#3d4bff")).toBe("#ffffff")
    expect(foregroundFor("#ffd400")).toBe("#0b0b0d")
  })

  it("limits the footer columns and names the operator", () => {
    const column = (n: number) => ({ title: `C${n}`, links: Array.from({ length: 10 }, (_, i) => ({ label: `L${i}`, url: `https://x.example/${i}` })) })
    const instance = readInstance({
      FOOTER_COLUMNS: [1, 2, 3, 4].map(column),
      SPONSOR_URL: "https://github.com/sponsors/example",
      OPERATOR_NAME: " Example ",
      OPERATOR_URL: "https://example.com",
    })
    expect(instance.footerColumns.map((c) => c.title)).toEqual(["C1", "C2", "C3"])
    expect(instance.footerColumns[0]!.links).toHaveLength(8)
    expect(instance.sponsorUrl).toBe("https://github.com/sponsors/example")
    expect(instance.operator).toEqual({ name: "Example", url: "https://example.com/" })
    expect(readInstance({ OPERATOR_URL: "https://example.com" }).operator).toBeNull()
    expect(readInstance({ OPERATOR_NAME: "Example", OPERATOR_URL: "javascript:alert(1)" }).operator).toEqual({ name: "Example", url: null })
  })

  it("reads links from JSON and drops unsafe URLs", () => {
    const instance = readInstance({
      FOOTER_COLUMNS: JSON.stringify([
        { title: "Links", links: [{ label: "A", url: "https://a.example" }, { label: "B", url: "javascript:alert(1)" }, { label: { de: "C" }, url: "/c" }] },
        { title: "Empty", links: [{ label: "B", url: "javascript:alert(1)" }] },
        { links: [{ label: "No title", url: "https://a.example" }] },
      ]),
      SPONSOR_URL: "javascript:alert(1)",
      LANDING_PAGE: "true",
      APP_LOGO_URL: "data:image/svg+xml,<svg/>",
    })
    expect(instance.footerColumns).toEqual([
      {
        title: "Links",
        links: [
          { label: "A", url: "https://a.example/" },
          { label: { de: "C" }, url: "/c" },
        ],
      },
    ])
    expect(instance.sponsorUrl).toBeNull()
    expect(instance.landingPage).toBe(true)
    expect(instance.logoUrl).toBeNull()
  })
})

describe("dark accent values for pictures", () => {
  it("match the dark accent values of styles.css", () => {
    for (const id of ACCENTS) expect(ACCENT_DARK[id], id).toBe(preset(id, true)?.primary)
  })
})
