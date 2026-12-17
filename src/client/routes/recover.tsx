import { useRef, useState, type FormEvent } from "react"
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AuthShell, buttonClass, Field, FormError, inputClass } from "@/components/auth/auth-shell"
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { configQuery, isRestricted, refreshSession, sessionQuery } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { brand } from "@/lib/instance"

// Access with a recovery code: the Worker signs in with a "recovery" session, and /welcome then
// sets up a new passkey or password and removes the old ones.
export const Route = createFileRoute("/recover")({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (isRestricted(session)) throw redirect({ to: "/welcome" })
    if (session) throw redirect({ to: "/settings" })
  },
  component: Recover,
})

function Recover() {
  const { data: config } = useQuery(configQuery)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const turnstile = useRef<TurnstileHandle>(null)
  const [token, setToken] = useState<string | null>(null)
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const needsCaptcha = !!config?.turnstileSiteKey

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    const result = await apiFetch("/api/auth/account/recover", { body: { email: email.trim(), code: code.trim() }, captcha: token })
    turnstile.current?.reset()
    if (result.error) {
      setBusy(false)
      return setError(errorMessage(result.error))
    }
    await refreshSession(queryClient)
    await navigate({ to: "/welcome" })
  }

  return (
    <AuthShell>
      <form className="flex flex-col gap-5" onSubmit={submit}>
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{m.recover_title()}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{m.recover_lead(brand)}</p>
        </div>
        <FormError>{error}</FormError>
        <Field id="recover-email" label={m.auth_email()}>
          <Input
            id="recover-email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
            placeholder={m.auth_email_placeholder()}
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field
          id="recover-code"
          label={m.recover_code()}
          hint={<p className="text-[12px] text-muted-foreground">{m.recover_help(brand)}</p>}
        >
          <Input
            id="recover-code"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={32}
            placeholder="xxxx-xxxx-xxxx"
            className={cn(inputClass, "font-mono tracking-[0.12em]")}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </Field>
        {needsCaptcha && <Turnstile ref={turnstile} siteKey={config.turnstileSiteKey!} action="recover" onToken={setToken} />}
        <Button type="submit" className={buttonClass} disabled={busy || (needsCaptcha && !token)}>
          {m.common_continue()}
        </Button>
        <Link to="/login" className="min-h-11 text-center text-[13px] leading-[44px] text-muted-foreground hover:text-foreground">
          {m.recover_back()}
        </Link>
      </form>
    </AuthShell>
  )
}
