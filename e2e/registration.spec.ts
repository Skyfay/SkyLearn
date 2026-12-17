import {
  codeIn,
  endCodeCooldown,
  expect,
  mailsTo,
  nextMail,
  registerUntilMethod,
  registerUntilUsername,
  registerWithPasskey,
  registerWithPassword,
  signInWithPassword,
  signOut,
  test,
  waitForTurnstile,
} from "./fixtures"

test("register with a passkey, then sign in with it", async ({ page, authenticator, uid }) => {
  const account = await registerWithPasskey(page, uid())
  expect(account.recoveryCodes).toHaveLength(10)
  expect(await authenticator.credentialCount()).toBe(1)
  await signOut(page)
  await page.getByRole("button", { name: "Sign in with a passkey" }).click()
  await page.waitForURL(/\/dashboard/)
})

test("register with a password, then sign in with it", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  await signInWithPassword(page, account.email, account.password!)
  await page.waitForURL(/\/dashboard/)
})

test("a wrong code is refused, and three wrong codes use it up", async ({ page, uid }) => {
  const email = `wrong-${uid()}@example.com`
  await page.goto("/login?tab=register")
  await page.getByLabel("Email").fill(email)
  await waitForTurnstile(page)
  await page.getByRole("button", { name: "Send code" }).click()
  const code = codeIn(await nextMail(email))!
  const wrong = code === "000000" ? "111111" : "000000"
  for (let i = 0; i < 3; i++) {
    await page.getByLabel("6-digit code").fill(wrong)
    await page.getByRole("button", { name: "Confirm" }).click()
    await expect(page.getByText(i < 2 ? "The code is wrong." : /The code is wrong\.|Too many wrong entries/)).toBeVisible()
  }
  // After three tries even the right code no longer works.
  await page.getByLabel("6-digit code").fill(code)
  await page.getByRole("button", { name: "Confirm" }).click()
  await expect(page.getByText(/Too many wrong entries|The code is wrong\./)).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})

test("a new code is only possible after 60 seconds", async ({ page, uid }) => {
  const email = `resend-${uid()}@example.com`
  await page.goto("/login?tab=register")
  await page.getByLabel("Email").fill(email)
  await waitForTurnstile(page)
  await page.getByRole("button", { name: "Send code" }).click()
  await nextMail(email)
  await expect(page.getByText(/New code in \d+ s/)).toBeVisible()
})

test("an address with a finished account gets a notice instead of a code", async ({ page, api, uid }) => {
  const account = await registerWithPasskey(page, uid())
  await signOut(page)
  // One code per address and minute: end the cooldown of the registration code instead of waiting.
  endCodeCooldown(account.email)
  const known = (await mailsTo(account.email)).length
  const sent = await api("POST", "/email-otp/send-verification-otp", { email: account.email, type: "sign-in" })
  expect(sent.status).toBe(200)
  const mail = await nextMail(account.email, known)
  expect(mail).toContain("You already have an account")
  expect(codeIn(mail)).toBeNull()
  // Guessing is answered exactly like for an unknown address.
  const guess = await api("POST", "/sign-in/email-otp", { email: account.email, otp: "123456" })
  expect(guess.status).toBe(400)
  expect(guess.body.code).toBe("INVALID_OTP")
})

test("the username is checked while typing", async ({ page, uid }) => {
  const taken = await registerWithPassword(page, uid())
  await signOut(page)
  await registerUntilUsername(page, `name-${uid()}@example.com`)
  const field = page.getByLabel("Username")
  for (const [value, problem] of [
    ["ab", "At least 3 characters"],
    ["a".repeat(21), "At most 20 characters"],
    ["bad.name", "Only a–z, 0–9 and _ or - between them, no spaces"],
    ["two words", "Only a–z, 0–9 and _ or - between them, no spaces"],
    ["admin", "This name is reserved"],
    [taken.username, "Already taken"],
  ] as const) {
    await field.fill(value)
    await expect(page.getByText(problem)).toBeVisible()
  }
})

test("an unfinished setup cannot open the app", async ({ page, uid }) => {
  const id = uid()
  await registerUntilMethod(page, `half-${id}@example.com`, `half_${id}`)
  await page.goto("/dashboard")
  await page.waitForURL(/\/welcome/)
  await page.goto("/settings")
  await page.waitForURL(/\/welcome/)
})

test("German is available on the sign-in page", async ({ page }) => {
  await page.goto("/de/login?tab=register")
  await expect(page.getByRole("button", { name: "Code senden" })).toBeVisible()
})
