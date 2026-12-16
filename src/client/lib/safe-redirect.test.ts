import { describe, expect, it } from "vitest"
import { safeRedirect } from "./api"

const origin = "https://skylearn.app"

describe("safeRedirect", () => {
  it("keeps paths of this site", () => {
    expect(safeRedirect("/settings", "/dashboard", origin)).toBe("/settings")
    expect(safeRedirect("/de/learn?x=1#top", "/dashboard", origin)).toBe("/de/learn?x=1#top")
  })
  it.each([
    undefined,
    42,
    "",
    "settings",
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "/\\/evil.example",
    "/%2f%2fevil.example",
    "/%5cevil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    "/\tevil",
    "/\nevil",
    "javascript:alert(1)",
  ])("refuses %j", (target) => {
    expect(safeRedirect(target, "/dashboard", origin)).toBe("/dashboard")
  })
})
