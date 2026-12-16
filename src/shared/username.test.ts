import { describe, expect, it } from "vitest"
import { checkUsername, nextUsernameChange, normalizeUsername } from "./username"

describe("username", () => {
  it("normalizes to lower case without surrounding spaces", () => {
    expect(normalizeUsername("  Manu_42 ")).toBe("manu_42")
  })

  it("accepts 3 to 20 characters of a-z, 0-9 and _", () => {
    expect(checkUsername("abc")).toBeNull()
    expect(checkUsername("a_b_c_1234567890_xyz")).toBeNull()
    expect(checkUsername("ab")).toBe("too_short")
    expect(checkUsername("a".repeat(21))).toBe("too_long")
    expect(checkUsername("Manu")).toBe("invalid_characters")
    expect(checkUsername("ma-nu")).toBe("invalid_characters")
    expect(checkUsername("mänu")).toBe("invalid_characters")
    expect(checkUsername("ma nu")).toBe("invalid_characters")
  })

  it("rejects reserved names and names that contain a reserved part", () => {
    expect(checkUsername("admin")).toBe("reserved")
    expect(checkUsername("support")).toBe("reserved")
    expect(checkUsername("the_skylearn_team")).toBe("reserved")
    expect(checkUsername("superadmin")).toBe("reserved")
  })

  it("allows one change every 30 days", () => {
    const now = new Date("2026-12-16T12:00:00Z")
    expect(nextUsernameChange(null, now)).toBeNull()
    expect(nextUsernameChange(new Date("2026-11-01T12:00:00Z"), now)).toBeNull()
    expect(nextUsernameChange(new Date("2026-12-01T12:00:00Z"), now)?.toISOString()).toBe("2026-12-31T12:00:00.000Z")
  })
})
