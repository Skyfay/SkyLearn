import { useRef, useState, type FormEvent } from "react"
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { FingerprintIcon, FlaskConicalIcon, KeyRoundIcon } from "lucide-react"
import { AuthShell, buttonClass, Divider, Field, FormError, inputClass } from "@/components/auth/auth-shell"
import { Turnstile, type TurnstileHandle } from "@/components/auth/turnstile"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { apiFetch, safeRedirect, toApiError } from "@/lib/api"
import { authClient } from "@/lib/auth-client"
import { errorMessage, passkeyErrorMessage } from "@/lib/errors"
import { configQuery, isRestricted, refreshSession, sessionQuery } from "@/lib/session"
import { oidcErrorMessage, oidcProviders, startOidc } from "@/lib/oidc"
import { useCountdown } from "@/lib/use-countdown"
import { brand, instance } from "@/lib/instance"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

type Tab = "sign-in" | "register"

interface LoginSearch {
  tab?: Tab
  redirect?: string
  error?: string
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    tab: search.tab === "register" ? "register" : undefined,
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    error: typeof search.error === "string" ? search.error.slice(0, 64) : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session) return
    if (isRestricted(session)) throw redirect({ to: "/welcome" })
    throw redirect({ href: safeRedirect(search.redirect) })
  },
  component: Login,
})

function Login() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const [chosenTab, setTab] = useState<Tab>(search.tab ?? "sign-in")
  const target = safeRedirect(search.redirect)
  const { data: config } = useQuery(configQuery)
  // Closed registration (REGISTRATION_ENABLED "false" once the instance has its owner): sign-in only.
  const registrationOpen = config?.registrationOpen !== false
  const tab: Tab = registrationOpen ? chosenTab : "sign-in"

  const selectTab = (next: Tab) => {
    setTab(next)
    void navigate({ to: "/login", search: { ...search, tab: next === "register" ? "register" : undefined, error: undefined }, replace: true })
  }

  if (!registrationOpen) {
    return (
      <AuthShell>
        <SignIn target={target} initialError={oidcErrorMessage(search.error)} />
        <p className="mt-6 text-[13px] text-muted-foreground" data-testid="registration-closed">
          {m.auth_registration_closed(brand)}
        </p>
        <GuestLink />
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <div role="tablist" aria-label={m.auth_tabs_label()} className="mb-7 grid grid-cols-2 gap-1 rounded-xl border bg-muted p-1">
        {(["sign-in", "register"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`panel-${value}`}
            onClick={() => selectTab(value)}
            className={cn(
              "h-10 rounded-[9px] text-sm font-medium text-muted-foreground transition-colors",
              tab === value && "bg-card text-foreground shadow-card",
            )}
          >
            {value === "sign-in" ? m.auth_tab_sign_in() : m.auth_tab_register()}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "sign-in" ? (
          <SignIn target={target} initialError={oidcErrorMessage(search.error)} />
        ) : (
          <Register target={target} />
        )}
      </div>
      <GuestLink />
    </AuthShell>
  )
}

/** Guests can learn without an account; what they learn comes along once they sign up. */
function GuestLink() {
  if (!instance.guestMode) return null
  return (
    <p className="mt-6 text-center text-[13px] text-muted-foreground">
      {m.auth_guest_lead()}{" "}
      <Link to="/dashboard" className="font-medium text-brand-text hover:underline" data-testid="login-try-guest">
        {m.auth_guest_link()}
      </Link>
    </p>
  )
}

function useFinishSignIn(target: string) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    const session = await refreshSession(queryClient)
    if (isRestricted(session)) await navigate({ to: "/welcome" })
    else await navigate({ href: target })
  }
}

function ProviderButtons({ target, onError }: { target: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  return oidcProviders.map((provider) => (
    <Button
      key={provider.id}
      variant="outline"
      className={buttonClass}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        const error = await startOidc(provider.id, target)
        if (error) {
          setBusy(false)
          onError(errorMessage(error) ?? m.error_provider())
        }
      }}
    >
      {provider.iconUrl ? <img src={provider.iconUrl} alt="" className="size-4 object-contain" /> : <KeyRoundIcon aria-hidden="true" />}
      {m.auth_continue_provider({ provider: provider.name })}
    </Button>
  ))
}

function SignIn({ target, initialError }: { target: string; initialError: string | null }) {
  const { data: config } = useQuery(configQuery)
  const finish = useFinishSignIn(target)
  const turnstile = useRef<TurnstileHandle>(null)
  const [token, setToken] = useState<string | null>(null)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(initialError)
  const [busy, setBusy] = useState(false)
  const [twoFactor, setTwoFactor] = useState(false)

  if (twoFactor) return <TwoFactorStep onDone={finish} onBack={() => setTwoFactor(false)} />

  const signInWithPasskey = async () => {
    setError(null)
    setBusy(true)
    const { error: passkeyError } = await authClient.signIn.passkey()
    setBusy(false)
    if (passkeyError) return setError(passkeyErrorMessage(passkeyError))
    await finish()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    const { data, error: signInError } = await authClient.signIn.email(
      { email: email.trim(), password },
      { headers: token ? { "x-captcha-response": token } : {} },
    )
    turnstile.current?.reset()
    setBusy(false)
    if (signInError) return setError(errorMessage(toApiError(signInError)))
    setPassword("")
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return setTwoFactor(true)
    await finish()
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{m.auth_sign_in_title()}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{m.auth_sign_in_lead()}</p>
      </div>
      <FormError>{error}</FormError>
      {config?.previewLogin && <PreviewSignIn onDone={finish} onError={setError} />}
      <div className="flex flex-col gap-2.5">
        <ProviderButtons target={target} onError={setError} />
        <Button variant="outline" className={buttonClass} disabled={busy} onClick={signInWithPasskey}>
          <FingerprintIcon aria-hidden="true" />
          {m.auth_sign_in_passkey()}
        </Button>
      </div>
      <Divider label={m.auth_or_email()} />
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field id="sign-in-email" label={m.auth_email()}>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="username webauthn"
            required
            maxLength={254}
            placeholder={m.auth_email_placeholder()}
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field id="sign-in-password" label={m.auth_password()}>
          <Input
            id="sign-in-password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            className={inputClass}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {config?.turnstileSiteKey && (
          <Turnstile ref={turnstile} siteKey={config.turnstileSiteKey} action="sign-in" onToken={setToken} />
        )}
        <Button type="submit" className={buttonClass} disabled={busy || (!!config?.turnstileSiteKey && !token)}>
          {m.auth_sign_in_button()}
        </Button>
      </form>
      <div className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
        <span>{m.auth_fine_sign_in()}</span>
        <Link to="/recover" className="shrink-0 font-medium text-brand-text hover:underline">
          {m.auth_lost_access()}
        </Link>
      </div>
    </div>
  )
}

/** Pull request previews only: one click signs in a test admin with sample progress. */
function PreviewSignIn({ onDone, onError }: { onDone: () => Promise<void>; onError: (message: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  const signIn = async () => {
    onError(null)
    setBusy(true)
    const { error } = await apiFetch<{ ok: true }>("/api/auth/preview/sign-in", { body: {} })
    setBusy(false)
    if (error) return onError(errorMessage(error))
    await onDone()
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-brand-line bg-brand-soft p-3">
      <Button className={buttonClass} disabled={busy} onClick={signIn} data-testid="preview-sign-in">
        <FlaskConicalIcon aria-hidden="true" />
        {m.auth_preview_sign_in()}
      </Button>
      <p className="text-[13px] text-muted-foreground">{m.auth_preview_note()}</p>
    </div>
  )
}

function TwoFactorStep({ onDone, onBack }: { onDone: () => Promise<void>; onBack: () => void }) {
  const [backup, setBackup] = useState(false)
  const [code, setCode] = useState("")
  const [trust, setTrust] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    const value = code.trim()
    const result = backup
      ? await authClient.twoFactor.verifyBackupCode({ code: value, trustDevice: trust })
      : await authClient.twoFactor.verifyTotp({ code: value.replace(/\s/g, ""), trustDevice: trust })
    setBusy(false)
    if (result.error) {
      setCode("")
      return setError(errorMessage(toApiError(result.error)))
    }
    await onDone()
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{m.auth_two_factor_title()}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {backup ? m.auth_two_factor_backup_lead() : m.auth_two_factor_lead()}
        </p>
      </div>
      <FormError>{error}</FormError>
      <Field id="two-factor-code" label={backup ? m.auth_backup_code() : m.auth_code_label()}>
        <Input
          id="two-factor-code"
          autoFocus
          required
          autoComplete="one-time-code"
          inputMode={backup ? "text" : "numeric"}
          pattern={backup ? undefined : "[0-9 ]{6,7}"}
          maxLength={backup ? 32 : 7}
          className={cn(inputClass, "font-mono tracking-[0.2em]")}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={trust} onCheckedChange={(checked) => setTrust(checked === true)} />
        {m.auth_trust_device()}
      </label>
      <Button type="submit" className={buttonClass} disabled={busy}>
        {m.auth_verify()}
      </Button>
      <div className="flex justify-between gap-3 text-[13px]">
        <button type="button" className="min-h-11 text-muted-foreground hover:text-foreground" onClick={onBack}>
          {m.common_back()}
        </button>
        <button
          type="button"
          className="min-h-11 font-medium text-brand-text hover:underline"
          onClick={() => {
            setBackup(!backup)
            setCode("")
            setError(null)
          }}
        >
          {backup ? m.auth_two_factor_use_app() : m.auth_two_factor_use_backup()}
        </button>
      </div>
    </form>
  )
}

function Register({ target }: { target: string }) {
  const { data: config } = useQuery(configQuery)
  const finish = useFinishSignIn(target)
  const turnstile = useRef<TurnstileHandle>(null)
  const [token, setToken] = useState<string | null>(null)
  const [email, setEmail] = useState("")
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const cooldown = useCountdown()
  const needsCaptcha = !!config?.turnstileSiteKey
  // Instances without mail (MAIL_PROVIDER none) start the setup without a code.
  const emailCodes = config?.emailCodes ?? true

  const registerWithoutCode = async (address: string) => {
    setError(null)
    setBusy(true)
    const result = await apiFetch("/api/auth/account/register", { body: { email: address }, captcha: token })
    turnstile.current?.reset()
    if (result.error) {
      setBusy(false)
      if (result.error.retryAfter) cooldown.start(result.error.retryAfter)
      return setError(errorMessage(result.error))
    }
    await finish()
  }

  const sendCode = async (address: string) => {
    setError(null)
    setNotice(null)
    setBusy(true)
    const result = await apiFetch("/api/auth/email-otp/send-verification-otp", {
      body: { email: address, type: "sign-in" },
      captcha: token,
    })
    turnstile.current?.reset()
    setBusy(false)
    if (result.error) {
      if (result.error.retryAfter) cooldown.start(result.error.retryAfter)
      setError(errorMessage(result.error))
      return false
    }
    cooldown.start(60)
    return true
  }

  if (sentTo) {
    const confirm = async (event: FormEvent) => {
      event.preventDefault()
      setError(null)
      setNotice(null)
      setBusy(true)
      const { error: otpError } = await authClient.signIn.emailOtp({ email: sentTo, otp: code.replace(/\s/g, "") })
      setBusy(false)
      if (otpError) {
        setCode("")
        return setError(errorMessage(toApiError(otpError)))
      }
      await finish()
    }

    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{m.auth_code_title()}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{m.auth_code_lead({ email: sentTo })}</p>
        </div>
        <FormError>{error}</FormError>
        {notice && (
          <p role="status" className="text-[13px] text-success">
            {notice}
          </p>
        )}
        <form className="flex flex-col gap-4" onSubmit={confirm}>
          <Field id="register-code" label={m.auth_code_label()}>
            <Input
              id="register-code"
              autoFocus
              required
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              className={cn(inputClass, "text-center font-mono text-xl tracking-[0.4em]")}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <Button type="submit" className={buttonClass} disabled={busy}>
            {m.auth_code_confirm()}
          </Button>
        </form>
        {needsCaptcha && cooldown.secondsLeft === 0 && (
          <Turnstile ref={turnstile} siteKey={config.turnstileSiteKey!} action="register" onToken={setToken} />
        )}
        <Button
          variant="outline"
          className={buttonClass}
          disabled={busy || cooldown.secondsLeft > 0 || (needsCaptcha && !token)}
          onClick={async () => {
            if (await sendCode(sentTo)) setNotice(m.auth_code_sent())
          }}
        >
          {cooldown.secondsLeft > 0 ? m.auth_code_resend_in({ seconds: cooldown.secondsLeft }) : m.auth_code_resend()}
        </Button>
        <button
          type="button"
          className="min-h-11 text-[13px] text-muted-foreground hover:text-foreground"
          onClick={() => {
            setSentTo(null)
            setCode("")
            setError(null)
            setNotice(null)
          }}
        >
          {m.auth_code_change_email()}
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{m.auth_register_title()}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{emailCodes ? m.auth_register_lead() : m.auth_register_lead_no_mail()}</p>
      </div>
      <FormError>{error}</FormError>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault()
          const address = email.trim()
          if (!emailCodes) return registerWithoutCode(address)
          if (await sendCode(address)) setSentTo(address)
        }}
      >
        <Field id="register-email" label={m.auth_email()}>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            placeholder={m.auth_email_placeholder()}
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        {needsCaptcha && <Turnstile ref={turnstile} siteKey={config.turnstileSiteKey!} action="register" onToken={setToken} />}
        <Button type="submit" className={buttonClass} disabled={busy || cooldown.secondsLeft > 0 || (needsCaptcha && !token)}>
          {!emailCodes
            ? m.common_continue()
            : cooldown.secondsLeft > 0
              ? m.auth_code_resend_in({ seconds: cooldown.secondsLeft })
              : m.auth_send_code()}
        </Button>
      </form>
      <p className="text-[13px] text-muted-foreground">{emailCodes ? m.auth_fine_register() : m.auth_fine_register_no_mail(brand)}</p>
    </div>
  )
}
