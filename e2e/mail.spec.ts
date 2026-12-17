import type { Page } from "@playwright/test"
import { MAIL_INSTANCES } from "./env.mjs"
import {
  codeIn,
  endCodeCooldown,
  expect,
  finishSetup,
  newPassword,
  receivedMails,
  registerUntilUsername,
  registerWithPassword,
  signInWithPassword,
  signOut,
  test,
  uniqueIp,
  waitForTurnstile,
  type ReceivedMail,
} from "./fixtures"

// The mail providers, each on its own instance of the same build (e2e/server.mjs): SMTP and an HTTP
// API deliver to stand-ins that keep every mail, and "none" registers without a code. The main
// instance (Cloudflare's send_email binding) is covered by registration.spec.ts.

const instance = (name: keyof typeof MAIL_INSTANCES) => `http://localhost:${MAIL_INSTANCES[name].port}`

async function nextReceived(email: string, known = 0): Promise<ReceivedMail> {
  let mail: ReceivedMail | undefined
  await expect
    .poll(async () => {
      mail = (await receivedMails(email))[known]
      return !!mail
    }, { timeout: 15_000, message: `mail to ${email}` })
    .toBe(true)
  return mail!
}

test.describe("SMTP", () => {
  test.use({ baseURL: instance("smtp") })

  test("delivers the registration code, and the account works", async ({ page, uid }) => {
    const account = await registerWithPassword(page, uid())
    const [mail] = await receivedMails(account.email)
    expect(mail.via).toBe("smtp")
    expect(mail.mailFrom).toBe("no-reply@mail.skylearn.app")
    expect(mail.rcptTo).toEqual([account.email])
    expect(mail.from).toBe('"SkyLearn" <no-reply@mail.skylearn.app>')
    expect(mail.toHeader).toBe(`<${account.email}>`)
    expect(mail.replyTo).toBe("<support@skylearn.app>")
    expect(mail.messageId).toMatch(/^<[0-9a-f-]+@mail\.skylearn\.app>$/)
    expect(mail.subject).toBe("Confirm your email for SkyLearn")
    const code = codeIn(mail.text)
    expect(code).not.toBeNull()
    expect(mail.html).toContain(code!)
    await signOut(page)
    await signInWithPassword(page, account.email, account.password!)
    await page.waitForURL(/\/dashboard/)
  })

  test("writes German mails with umlauts intact", async ({ page, uid }) => {
    const email = `de-${uid()}@example.com`
    await page.goto("/de/login?tab=register")
    await page.getByLabel("E-Mail").fill(email)
    await waitForTurnstile(page)
    await page.getByRole("button", { name: "Code senden" }).click()
    const mail = await nextReceived(email)
    // Subject and body in UTF-8: encoded words in the header, base64 in the body.
    expect(mail.subject).toBe("Bestätige deine E-Mail-Adresse für SkyLearn")
    expect(mail.text).toContain("Gib diesen Code in SkyLearn ein")
    expect(codeIn(mail.text)).not.toBeNull()
  })

  test("sends a notice instead of a code to a finished account", async ({ page, api, uid }) => {
    const account = await registerWithPassword(page, uid())
    await signOut(page)
    endCodeCooldown(account.email, "smtp")
    expect((await api("POST", "/email-otp/send-verification-otp", { email: account.email, type: "sign-in" })).status).toBe(200)
    const notice = await nextReceived(account.email, 1)
    expect(notice.text).toContain("You already have an account")
    expect(codeIn(notice.text)).toBeNull()
  })
})

test.describe("HTTP API (Resend)", () => {
  test.use({ baseURL: instance("resend") })

  test("delivers the registration code through the API", async ({ page, uid }) => {
    const email = `api-${uid()}@example.com`
    await registerUntilUsername(page, email)
    const [mail] = await receivedMails(email)
    expect(mail).toMatchObject({
      via: "resend",
      to: email,
      from: "SkyLearn <no-reply@mail.skylearn.app>",
      replyTo: "support@skylearn.app",
      subject: "Confirm your email for SkyLearn",
    })
    expect(codeIn(mail.text)).not.toBeNull()
    expect(mail.html).toContain(codeIn(mail.text)!)
    await expect(page.getByLabel("Username")).toBeVisible()
  })

  test("keeps the one-code-per-minute limit", async ({ page, uid }) => {
    const email = `api-wait-${uid()}@example.com`
    await page.goto("/login?tab=register")
    await page.getByLabel("Email").fill(email)
    await waitForTurnstile(page)
    await page.getByRole("button", { name: "Send code" }).click()
    await nextReceived(email)
    await expect(page.getByText(/New code in \d+ s/)).toBeVisible()
  })
})

test.describe("no mail", () => {
  test.use({ baseURL: instance("none") })

  async function startWithoutCode(page: Page, email: string) {
    await page.goto("/login?tab=register")
    await expect(page.getByText("Enter your email, then choose a passkey or a password.")).toBeVisible()
    await expect(page.getByText(/sends no mail/)).toBeVisible()
    await page.getByLabel("Email").fill(email)
    await waitForTurnstile(page)
    await page.getByRole("button", { name: "Continue" }).click()
  }

  async function chooseUsername(page: Page, username: string) {
    await page.getByLabel("Username").fill(username)
    await expect(page.getByText("Available")).toBeVisible()
    await page.getByRole("button", { name: "Continue" }).click()
    await expect(page.getByText("How do you want to sign in?")).toBeVisible()
  }

  test("registers without a code, then signs in with the password", async ({ page, uid }) => {
    const id = uid()
    const email = `nomail-${id}@example.com`
    const password = newPassword(id)
    await startWithoutCode(page, email)
    await page.waitForURL(/\/welcome/)
    await chooseUsername(page, `nomail_${id}`)
    await page.getByRole("button", { name: "Set password" }).click()
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByLabel("Repeat password").fill(password)
    await page.getByRole("button", { name: "Set password" }).click()
    await expect(page.getByText("Password saved.")).toBeVisible()
    expect(await finishSetup(page)).toHaveLength(10)
    await signOut(page)
    await signInWithPassword(page, email, password)
    await page.waitForURL(/\/dashboard/)
    expect(await receivedMails(email)).toEqual([])
  })

  test("registers with a passkey and signs in with it", async ({ page, authenticator, uid }) => {
    const id = uid()
    await startWithoutCode(page, `nomail-pk-${id}@example.com`)
    await page.waitForURL(/\/welcome/)
    await chooseUsername(page, `nomailpk_${id}`)
    await page.getByRole("button", { name: "Create passkey" }).click()
    await expect(page.getByText("Passkey saved.")).toBeVisible()
    await finishSetup(page)
    expect(await authenticator.credentialCount()).toBe(1)
    await signOut(page)
    await page.getByRole("button", { name: "Sign in with a passkey" }).click()
    await page.waitForURL(/\/dashboard/)
  })

  test("never touches a finished account", async ({ page, api, uid }) => {
    const id = uid()
    const email = `nomail-taken-${id}@example.com`
    await startWithoutCode(page, email)
    await page.waitForURL(/\/welcome/)
    await chooseUsername(page, `taken_${id}`)
    await page.getByRole("button", { name: "Create passkey" }).click()
    await expect(page.getByText("Passkey saved.")).toBeVisible()
    await finishSetup(page)
    await signOut(page)

    await startWithoutCode(page, email)
    await expect(page.getByText("An account with this email already exists.")).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
    // Also in other spellings, and through the API.
    const again = await api("POST", "/account/register", { email: `  ${email.toUpperCase()} ` })
    expect(again).toMatchObject({ status: 409, body: { code: "EMAIL_IN_USE" } })
  })

  test("a second start of an unfinished registration removes what the first one added", async ({ page, newDevice, uid }) => {
    const id = uid()
    const email = `nomail-resume-${id}@example.com`
    await startWithoutCode(page, email)
    await page.waitForURL(/\/welcome/)
    await chooseUsername(page, `first_${id}`)

    const other = await newDevice()
    await startWithoutCode(other, email)
    await other.waitForURL(/\/welcome/)
    // The username of the first start is gone: the setup begins again.
    await expect(other.getByLabel("Username")).toHaveValue("")
    await chooseUsername(other, `first_${id}`)

    // The first browser's session ended with the resume.
    await page.goto("/welcome")
    await page.waitForURL(/\/login/)
  })

  test("refuses the email-code endpoints and checks what it gets", async ({ api, uid }) => {
    const email = `nomail-api-${uid()}@example.com`
    expect((await api("POST", "/email-otp/send-verification-otp", { email, type: "sign-in" })).status).toBe(404)
    expect((await api("POST", "/sign-in/email-otp", { email, otp: "123456" })).status).toBe(404)
    // Turnstile is on as on the other instances.
    expect((await api("POST", "/account/register", { email }, { captcha: false })).status).toBe(400)
    expect(await api("POST", "/account/register", { email: "not an address" })).toMatchObject({ status: 400, body: { code: "INVALID_EMAIL" } })
    expect(await api("POST", "/account/register", { email, name: "x" })).toMatchObject({ status: 400, body: { code: "UNEXPECTED_FIELD" } })
    expect(await api("POST", "/account/register", { email, emailVerified: false })).toMatchObject({ status: 400, body: { code: "UNEXPECTED_FIELD" } })
  })

  test("limits how often one address can start", async ({ api, uid }) => {
    const email = `nomail-limit-${uid()}@example.com`
    const statuses: number[] = []
    // Different clients, so only the per-address limit counts (5 an hour).
    for (let i = 0; i < 6; i++) statuses.push((await api("POST", "/account/register", { email }, { ip: uniqueIp(`${email}-${i}`) })).status)
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200])
    expect(statuses[5]).toBe(429)
  })
})

test.describe("instance with mail", () => {
  test("offers no registration without a code", async ({ api, uid }) => {
    expect((await api("POST", "/account/register", { email: `main-${uid()}@example.com` })).status).toBe(404)
  })

  test("tells the app that codes are on", async ({ request }) => {
    expect(await (await request.get("/api/config")).json()).toMatchObject({ emailCodes: true })
  })
})

test.describe("config of an instance without mail", () => {
  test.use({ baseURL: instance("none") })

  test("tells the app that codes are off", async ({ request }) => {
    expect(await (await request.get("/api/config")).json()).toMatchObject({ emailCodes: false })
  })
})
