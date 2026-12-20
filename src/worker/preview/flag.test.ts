import { describe, expect, it } from "vitest"
import { previewLoginEnabled } from "./flag"
import { checkEndpoint } from "../auth/policy"

describe("preview test sign-in", () => {
  it("is on only with the exact flag", () => {
    expect(previewLoginEnabled({})).toBe(false)
    expect(previewLoginEnabled({ PREVIEW_TEST_LOGIN: "1" })).toBe(false)
    expect(previewLoginEnabled({ PREVIEW_TEST_LOGIN: "TRUE" })).toBe(false)
    expect(previewLoginEnabled({ PREVIEW_TEST_LOGIN: "true" })).toBe(true)
  })

  it("is refused by the endpoint policy unless enabled", () => {
    const context = { oidcProviders: [], emailCodes: true }
    expect(checkEndpoint("/preview/sign-in", {}, null, context)).toMatchObject({ allow: false, status: 404 })
    expect(checkEndpoint("/preview/sign-in", {}, null, { ...context, previewLogin: false })).toMatchObject({ allow: false, status: 404 })
    expect(checkEndpoint("/preview/sign-in", {}, null, { ...context, previewLogin: true })).toEqual({ allow: true })
    expect(checkEndpoint("/preview/sign-in", { email: "x" }, null, { ...context, previewLogin: true })).toMatchObject({ allow: false, status: 400 })
  })
})
