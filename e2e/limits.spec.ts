import { enableTotp, expect, registerWithPassword, signInWithPassword, signOut, TEST_CAPTCHA, test, totp, uniqueIp } from "./fixtures"

test("password guesses are limited per client, and a success resets the count", async ({ page, api, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  const guess = (ip?: string, password = "wrong-password-123") => api("POST", "/sign-in/email", { email: account.email, password }, { ip })

  // (Better Auth also allows 10 sign-in requests per IP and 10 minutes; this test stays within.)
  for (let i = 0; i < 3; i++) expect((await guess()).status).toBe(401)
  // The right password still works and clears the counter.
  expect((await guess(undefined, account.password!)).status).toBe(200)
  for (let i = 0; i < 5; i++) expect((await guess()).status).toBe(401)
  const blocked = await guess()
  expect(blocked.status).toBe(429)
  expect(blocked.body.code).toBe("TOO_MANY_ATTEMPTS")
  // Even the right password waits now, from this client only.
  expect((await guess(undefined, account.password!)).status).toBe(429)
  expect((await guess(uniqueIp(`${account.email}-other`), account.password!)).status).toBe(200)
})

test("password guesses are limited per address across clients", async ({ api, uid }) => {
  const email = `spray-${uid()}@example.com`
  const statuses: number[] = []
  for (let i = 0; i < 31; i++) {
    const answer = await api("POST", "/sign-in/email", { email, password: "wrong-password-123" }, { ip: uniqueIp(`${email}-${i}`) })
    statuses.push(answer.status)
  }
  expect(statuses.slice(0, 30).every((s) => s === 401)).toBe(true)
  expect(statuses[30]).toBe(429)
})

test("guesses from other clients do not lock the owner's own browser out", async ({ page, api, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  for (let i = 0; i < 30; i++) {
    const answer = await api("POST", "/sign-in/email", { email: account.email, password: "wrong-password-123" }, { ip: uniqueIp(`${account.email}-${i}`) })
    expect(answer.status).toBe(401)
  }
  // A browser the account never signed in from waits, even with the right password.
  const stranger = await api("POST", "/sign-in/email", { email: account.email, password: account.password }, { ip: uniqueIp(`${account.email}-new`) })
  expect(stranger.status).toBe(429)
  // The browser that signed in before (device cookie) still gets in.
  await signInWithPassword(page, account.email, account.password!)
  await page.waitForURL(/\/dashboard/)
})

test("recovery-code guesses from one client do not use up the owner's attempts", async ({ page, api, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  const attacker = uniqueIp(`${account.email}-attacker`)
  for (let i = 0; i < 5; i++) expect((await api("POST", "/account/recover", { email: account.email, code: "aaaa-bbbb-cccc" }, { ip: attacker })).status).toBe(400)
  const blocked = await api("POST", "/account/recover", { email: account.email, code: "aaaa-bbbb-cccc" }, { ip: attacker })
  expect(blocked.status).toBe(429)
  expect(blocked.body.code).toBe("TOO_MANY_ATTEMPTS")
  const owner = await api("POST", "/account/recover", { email: account.email, code: account.recoveryCodes[0] }, { ip: uniqueIp(`${account.email}-owner`) })
  expect(owner.status).toBe(200)
})

test("recovery-code guesses spread over many clients never refuse the owner's valid code", async ({ page, api, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  const guess = (ip: string) => api("POST", "/account/recover", { email: account.email, code: "aaaa-bbbb-cccc" }, { ip })
  // 100 wrong codes from 20 clients, 5 each: every client stays within its own limit.
  for (let client = 0; client < 20; client++) {
    const ip = uniqueIp(`${account.email}-spray-${client}`)
    for (let i = 0; i < 5; i++) expect((await guess(ip)).status).toBe(400)
  }
  // The shared limit is used up: a further wrong code from a new client is refused as too many ...
  const refused = await guess(uniqueIp(`${account.email}-late`))
  expect(refused.status).toBe(429)
  expect(refused.body.code).toBe("TOO_MANY_ATTEMPTS")
  // ... but the owner's valid code still works.
  const owner = await api("POST", "/account/recover", { email: account.email, code: account.recoveryCodes[0] }, { ip: uniqueIp(`${account.email}-owner`) })
  expect(owner.status).toBe(200)
})

test("protected endpoints need Turnstile", async ({ api, uid }) => {
  const email = `bot-${uid()}@example.com`
  for (const [endpoint, body] of [
    ["/email-otp/send-verification-otp", { email, type: "sign-in" }],
    ["/sign-in/email", { email, password: "wrong-password-123" }],
    ["/account/recover", { email, code: "aaaa-bbbb-cccc" }],
  ] as const) {
    const answer = await api("POST", endpoint, body, { captcha: false })
    expect(answer.status, endpoint).toBe(400)
  }
})

test("one registration code per address and minute", async ({ api, uid }) => {
  const email = `cool-${uid()}@example.com`
  expect((await api("POST", "/email-otp/send-verification-otp", { email, type: "sign-in" })).status).toBe(200)
  const again = await api("POST", "/email-otp/send-verification-otp", { email, type: "sign-in" }, { ip: uniqueIp(`${email}-2`) })
  expect(again.status).toBe(429)
  expect(again.body.code).toBe("CODE_COOLDOWN")
})

test("unknown endpoints and sign-up by password are refused", async ({ api, uid }) => {
  const email = `direct-${uid()}@example.com`
  const signUp = await api("POST", "/sign-up/email", { email, password: "Lern-abc-Kiwi-Mond-42", name: "x" })
  expect([400, 403, 404]).toContain(signUp.status)
  const admin = await api("POST", "/admin/list-users", {})
  expect([401, 403, 404]).toContain(admin.status)
})

test("second-factor codes are limited per account across challenges and clients", async ({ page, playwright, baseURL, uid }) => {
  const account = await registerWithPassword(page, uid())
  const { secret } = await enableTotp(page, account.password!)
  await signOut(page)
  const wrong = totp(secret) === "000000" ? "111111" : "000000"

  // A fresh challenge (password sign-in) from a new client each time, so neither Better Auth's
  // per-IP limit nor its per-challenge lock is what stops the guesses.
  const challenge = async (n: number) => {
    const ip = uniqueIp(`${account.email}-2fa-${n}`)
    const request = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { "cf-connecting-ip": ip, origin: baseURL! },
    })
    const signIn = await request.post("/api/auth/sign-in/email", {
      headers: { "x-captcha-response": TEST_CAPTCHA },
      data: { email: account.email, password: account.password },
    })
    expect(signIn.status()).toBe(200)
    expect((await signIn.json()).twoFactorRedirect).toBe(true)
    return request
  }
  const verify = async (request: Awaited<ReturnType<typeof challenge>>, code: string) => {
    const answer = await request.post("/api/auth/two-factor/verify-totp", { data: { code } })
    return { status: answer.status(), body: await answer.json().catch(() => ({})) }
  }

  const statuses: number[] = []
  for (let n = 0; n < 3; n++) {
    const request = await challenge(n)
    for (let i = 0; i < 4; i++) statuses.push((await verify(request, wrong)).status)
    await request.dispose()
  }
  expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true)
  expect(statuses.slice(10)).toEqual([429, 429])

  // While the account is locked even the right code waits.
  const request = await challenge(3)
  const locked = await verify(request, totp(secret))
  expect(locked.status).toBe(429)
  expect(locked.body.code).toBe("TOO_MANY_ATTEMPTS")
  await request.dispose()
})

test("large request bodies are refused before anything parses them", async ({ page, api, uid }) => {
  // Before sign-in: Better Auth never sees a body over 64 KiB.
  const padding = "x".repeat(70 * 1024)
  const signIn = await api("POST", "/sign-in/email", { email: `big-${uid()}@example.com`, password: "wrong-password-123", padding })
  expect(signIn.status).toBe(413)
  expect(signIn.body.code).toBe("TOO_LARGE")

  // Signed in: the one-boolean settings calls take at most 1 KiB.
  await registerWithPassword(page, uid())
  const pin = await page.request.post("/api/pins/capitals-europe", { data: { pinned: true, padding: "x".repeat(2048) } })
  expect(pin.status()).toBe(413)
  const choice = await page.request.post("/api/learn-today/capitals-europe", { data: { included: true, padding: "x".repeat(2048) } })
  expect(choice.status()).toBe(413)
  const settings = await page.request.post("/api/pack-settings/capitals-europe", { data: { answer: "auto", padding: "x".repeat(2048) } })
  expect(settings.status()).toBe(413)
  expect((await page.request.post("/api/pins/capitals-europe", { data: { pinned: true } })).status()).toBe(200)
})
