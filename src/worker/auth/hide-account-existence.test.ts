import { describe, expect, it } from "vitest"
import { hideAccountExistence } from "./hide-account-existence"

const redirect = (location: string) => hideAccountExistence(new Response(null, { status: 302, headers: { Location: location } })).headers.get("Location")

describe("provider callback errors", () => {
  it("turns both revealing codes into one", () => {
    expect(redirect("/login?error=account_not_linked&error_description=x")).toBe("/login?error=provider_not_linked")
    expect(redirect("/login?error=signup_disabled")).toBe("/login?error=provider_not_linked")
    expect(redirect("https://app.example/de/login?error=signup_disabled")).toBe("https://app.example/de/login?error=provider_not_linked")
  })

  it("also when the error URL already carried an error", () => {
    expect(redirect("/login?error=x&error=account_not_linked")).toBe("/login?error=provider_not_linked")
    expect(redirect("/login?error=x&error=signup_disabled")).toBe("/login?error=provider_not_linked")
  })

  it("leaves other redirects alone", () => {
    expect(redirect("/login?error=state_mismatch")).toBe("/login?error=state_mismatch")
    expect(redirect("/learn")).toBe("/learn")
  })
})
