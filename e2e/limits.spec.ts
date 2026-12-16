import { expect, registerWithPassword, signOut, test, uniqueIp } from "./fixtures"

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
