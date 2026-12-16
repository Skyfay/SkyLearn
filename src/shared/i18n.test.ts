import { describe, expect, it } from "vitest"
import en from "../../messages/en.json"
import de from "../../messages/de.json"
import { baseLocale, isLocale, locales } from "./i18n"

describe("i18n", () => {
  it("has English as the base locale", () => {
    expect(baseLocale).toBe("en")
    expect(locales).toContain("de")
    expect(isLocale("de")).toBe(true)
    expect(isLocale("fr")).toBe(false)
  })

  it("has the same message keys in every UI language", () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort())
  })
})
