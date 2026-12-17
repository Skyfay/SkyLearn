import { describe, expect, it } from "vitest"
import { csv, csvField, LOG_GROUPS } from "./admin"

describe("admin CSV export", () => {
  it("quotes every field and doubles quotes", () => {
    expect(csvField('say "hi", ok')).toBe('"say ""hi"", ok"')
    expect(csvField(null)).toBe("")
    expect(csvField(3)).toBe('"3"')
    expect(csvField(true)).toBe('"true"')
  })

  it("defuses values a spreadsheet would run as a formula", () => {
    for (const value of ["=HYPERLINK(1)", "+1", "-2", "@SUM(A1)", "\tx"]) expect(csvField(value)).toBe(`"'${value}"`)
    expect(csvField("a=b")).toBe('"a=b"')
  })

  it("joins rows with CRLF", () => {
    expect(csv([["a", "b"], [1, null]])).toBe('"a","b"\r\n"1",\r\n')
  })
})

describe("admin log groups", () => {
  it("place every logged action in exactly one group", () => {
    const actions = Object.values(LOG_GROUPS).flat()
    expect(new Set(actions).size).toBe(actions.length)
    for (const action of ["ban", "unban", "revoke_session", "revoke_sessions", "set_role", "delete_user", "edit_page", "test_mail", "export_users"]) {
      expect(actions).toContain(action)
    }
  })
})
