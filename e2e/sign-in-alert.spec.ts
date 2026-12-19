import type { Page } from "@playwright/test"
import { MAIL_INSTANCES } from "./env.mjs"
import { expect, finishSetup, newPassword, receivedMails, registerWithPassword, signInWithPassword, signOut, test, waitForTurnstile, type ReceivedMail } from "./fixtures"

// The new-device mail (src/worker/auth/sign-in-alerts.ts): a browser the account never signed in
// with before gets a device cookie and its sign-in mails the owner; a known browser stays quiet.
// On the SMTP instance, whose stand-in keeps subject and HTML; the "none" instance sends nothing.

const instance = (name: keyof typeof MAIL_INSTANCES) => `http://localhost:${MAIL_INSTANCES[name].port}`

async function nextReceived(email: string, known: number): Promise<ReceivedMail> {
  let mail: ReceivedMail | undefined
  await expect
    .poll(async () => {
      mail = (await receivedMails(email))[known]
      return !!mail
    }, { timeout: 15_000, message: `mail ${known + 1} to ${email}` })
    .toBe(true)
  return mail!
}

async function signIn(page: Page, email: string, password: string) {
  await signInWithPassword(page, email, password)
  await page.waitForURL(/\/dashboard/)
}

test.describe("with mail", () => {
  test.use({ baseURL: instance("smtp") })

  test("a sign-in from a new browser mails the owner, a known browser does not", async ({ page, newDevice, uid }) => {
    const account = await registerWithPassword(page, uid())
    // The browser that finished the setup is known: signing in there again sends nothing.
    await signOut(page)
    await signIn(page, account.email, account.password!)

    const laptop = await newDevice()
    await signIn(laptop, account.email, account.password!)
    const alert = await nextReceived(account.email, 1)
    expect(alert.subject).toMatch(/^New sign-in to SkyLearn: Chrome on \S+/)
    expect(alert.text).toContain(`Hi ${account.username}, someone just signed in`)
    expect(alert.text).toMatch(/Signed in with\s+Password/)
    expect(alert.text).toContain("Wasn't this you?")
    expect(alert.html).toContain('<meta name="color-scheme" content="light dark">')
    expect(alert.html).toContain(`${instance("smtp")}/settings?section=security`)
    expect(alert.html).toContain("/icons/mail-logo.png")

    // The new browser is known from now on.
    await signOut(laptop)
    await signIn(laptop, account.email, account.password!)
    // A third browser mails again; by the time its mail arrives, one from the second browser would have too.
    const phone = await newDevice()
    await signIn(phone, account.email, account.password!)
    await nextReceived(account.email, 2)
    await page.waitForTimeout(1000)
    expect((await receivedMails(account.email)).map((mail) => mail.subject)).toEqual([
      "Confirm your email for SkyLearn",
      alert.subject,
      expect.stringMatching(/^New sign-in to SkyLearn/),
    ])
  })

  test("the mail of a German account is German", async ({ page, newDevice, uid }) => {
    const account = await registerWithPassword(page, uid())
    await page.goto("/settings?section=appearance")
    await page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name: "Deutsch" }).click()
    await expect(page).toHaveURL(/\/de\/settings/)
    const laptop = await newDevice()
    await signIn(laptop, account.email, account.password!)
    const alert = await nextReceived(account.email, 1)
    expect(alert.subject).toMatch(/^Neue Anmeldung bei SkyLearn: Chrome auf /)
    expect(alert.text).toContain("Warst du das nicht?")
    expect(alert.html).toContain('<html lang="de">')
  })
})

test.describe("without mail", () => {
  test.use({ baseURL: instance("none") })

  test("a new browser signs in without a mail", async ({ page, newDevice, uid }) => {
    const id = uid()
    const email = `nomail-alert-${id}@example.com`
    const password = newPassword(id)
    await page.goto("/login?tab=register")
    await page.getByLabel("Email").fill(email)
    await waitForTurnstile(page)
    await page.getByRole("button", { name: "Continue" }).click()
    await page.waitForURL(/\/welcome/)
    await page.getByLabel("Username").fill(`nomailal_${id}`)
    await expect(page.getByText("Available")).toBeVisible()
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByRole("button", { name: "Set password" }).click()
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByLabel("Repeat password").fill(password)
    await page.getByRole("button", { name: "Set password" }).click()
    await expect(page.getByText("Password saved.")).toBeVisible()
    await finishSetup(page)

    const laptop = await newDevice()
    await signIn(laptop, email, password)
    await page.waitForTimeout(1000)
    expect(await receivedMails(email)).toEqual([])
  })
})
