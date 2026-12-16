import { createAuthClient } from "better-auth/react"
import { adminClient, emailOTPClient, inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins"
import { passkeyClient } from "@better-auth/passkey/client"
import { getLocale } from "@/paraglide/runtime.js"

// Better Auth client for the SPA. Same origin, cookies only (httpOnly, set by the Worker).
// Every request names the UI language so mails go out in it.
export const authClient = createAuthClient({
  basePath: "/api/auth",
  fetchOptions: {
    onRequest: (context) => {
      context.headers.set("x-skylearn-locale", getLocale())
    },
  },
  plugins: [
    inferAdditionalFields({
      user: {
        username: { type: "string", required: false, input: false },
        usernameChangedAt: { type: "date", required: false, input: false },
        onboardingCompleted: { type: "boolean", required: false, input: false },
      },
      session: {
        restriction: { type: "string", required: false, input: false },
      },
    }),
    emailOTPClient(),
    passkeyClient(),
    twoFactorClient(),
    adminClient(),
  ],
})

export type SessionData = NonNullable<Awaited<ReturnType<typeof authClient.getSession>>["data"]>
