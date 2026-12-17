import { useState, type FormEvent } from "react"
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2Icon, FingerprintIcon, LockKeyholeIcon } from "lucide-react"
import { RecoveryCodes } from "@/components/account/recovery-codes"
import { UsernameField } from "@/components/account/username-field"
import { AuthShell, buttonClass, Field, FormError, inputClass } from "@/components/auth/auth-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api"
import { errorMessage, passkeyErrorMessage } from "@/lib/errors"
import { suggestPasskeyName } from "@/lib/device"
import { registerPasskey } from "@/lib/passkey"
import { claimGuestSessions } from "@/lib/learning/guest-sessions"
import { isRestricted, overviewQuery, refreshSession, sessionQuery, sessionRestriction, signOut, type AccountOverview } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@shared/password"
import { brand } from "@/lib/instance"
import { oidcProviderName } from "@/lib/oidc"

// Setup after registration and after a recovery code: username, a sign-in method, then the
// recovery codes. The session stays restricted to these steps until finish-setup.
export const Route = createFileRoute("/welcome")({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session) throw redirect({ to: "/login" })
    if (!isRestricted(session)) throw redirect({ to: "/dashboard" })
    // A new account takes the guest's sessions on this device along (not an account in recovery).
    if (sessionRestriction(session) === "setup") claimGuestSessions(session.user.id)
  },
  component: Welcome,
})

type Step = "username" | "method" | "codes"

function Welcome() {
  const { data: overview } = useQuery(overviewQuery)
  const [step, setStep] = useState<Step>("username")
  const [codes, setCodes] = useState<string[] | null>(null)

  if (!overview) {
    return (
      <AuthShell panel={false}>
        <p className="text-sm text-muted-foreground">{m.common_loading()}</p>
      </AuthShell>
    )
  }

  const recovery = overview.restriction === "recovery"
  const steps: Step[] = ["username", "method", "codes"]
  const current = codes ? "codes" : step

  return (
    <AuthShell panel={false}>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{recovery ? m.setup_recovery_title() : m.setup_title()}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{recovery ? m.setup_recovery_lead() : m.setup_lead()}</p>
        </div>
        <ol className="grid grid-cols-3 gap-2 text-[12px]">
          {steps.map((item, index) => {
            const done = steps.indexOf(current) > index
            const active = current === item
            return (
              <li
                key={item}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex flex-col gap-1.5 border-t-2 pt-2 text-muted-foreground",
                  (done || active) && "border-primary",
                  active && "font-semibold text-foreground",
                )}
              >
                <span className="font-mono text-[11px]">0{index + 1}</span>
                {item === "username" ? m.setup_step_username() : item === "method" ? m.setup_step_method() : m.setup_step_codes()}
              </li>
            )
          })}
        </ol>

        {codes ? (
          <CodesStep codes={codes} email={overview.email} />
        ) : step === "username" ? (
          <UsernameStep overview={overview} onDone={() => setStep("method")} />
        ) : (
          <MethodStep overview={overview} onBack={() => setStep("username")} onFinished={setCodes} />
        )}
      </div>
    </AuthShell>
  )
}

function UsernameStep({ overview, onDone }: { overview: AccountOverview; onDone: () => void }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [username, setUsername] = useState(overview.username ?? "")
  const [valid, setValid] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    const result = await apiFetch("/api/auth/account/username", { body: { username } })
    setBusy(false)
    if (result.error) return setError(errorMessage(result.error))
    await queryClient.invalidateQueries({ queryKey: overviewQuery.queryKey })
    onDone()
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <p className="text-sm text-muted-foreground">{m.setup_username_lead(brand)}</p>
      <FormError>{error}</FormError>
      <Field id="setup-username" label={m.setup_step_username()}>
        <UsernameField id="setup-username" value={username} onChange={setUsername} current={overview.username} allowReserved={overview.isAdmin} onValidity={setValid} />
      </Field>
      <Button type="submit" className={buttonClass} disabled={busy || !valid}>
        {m.common_continue()}
      </Button>
      <button
        type="button"
        className="min-h-11 text-[13px] text-muted-foreground hover:text-foreground"
        onClick={async () => {
          await signOut(queryClient)
          await navigate({ to: "/login" })
        }}
      >
        {m.setup_sign_out()}
      </button>
    </form>
  )
}

function MethodStep({
  overview,
  onBack,
  onFinished,
}: {
  overview: AccountOverview
  onBack: () => void
  onFinished: (codes: string[]) => void
}) {
  const queryClient = useQueryClient()
  // An existing method counts (a reload after creating it). A recovery removed every old one when
  // it started, so in recovery too, whatever exists was added in it.
  const existing =
    overview.methods.passkeyCount > 0
      ? "passkey"
      : overview.methods.hasPassword
        ? "password"
        : overview.methods.linkedProviders.length
          ? "provider"
          : null
  const [done, setDone] = useState<"passkey" | "password" | "provider" | null>(existing)
  const [showPassword, setShowPassword] = useState(false)
  const [password, setPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const createPasskey = async () => {
    setError(null)
    setBusy(true)
    const result = await registerPasskey({ name: suggestPasskeyName() })
    setBusy(false)
    if (result.error) return setError(passkeyErrorMessage(result.error))
    setDone("passkey")
  }

  const savePassword = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (password !== repeat) return setError(m.setup_password_mismatch())
    setBusy(true)
    const result = await apiFetch("/api/auth/account/password", { body: { password } })
    setBusy(false)
    if (result.error) return setError(errorMessage(result.error))
    setPassword("")
    setRepeat("")
    setDone("password")
  }

  const finish = async () => {
    setError(null)
    setBusy(true)
    const result = await apiFetch<{ recoveryCodes: string[] }>("/api/auth/account/finish-setup", { body: {} })
    setBusy(false)
    if (result.error) return setError(errorMessage(result.error))
    // The overview changes (restriction gone); the session cache is refreshed after the codes step.
    queryClient.removeQueries({ queryKey: overviewQuery.queryKey })
    onFinished(result.data.recoveryCodes)
  }

  return (
    <div className="flex flex-col gap-4">
      <FormError>{error}</FormError>
      {done ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-brand-line bg-brand-soft px-4 py-3 text-sm">
          <CheckCircle2Icon className="size-5 text-brand-text" aria-hidden="true" />
          {done === "passkey" ? m.setup_method_done_passkey() : done === "password" ? m.setup_method_done_password() : m.setup_provider_done({ provider: oidcProviderName(overview.methods.linkedProviders[0]) })}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{m.setup_method_lead()}</p>
          <section className="flex flex-col gap-3 rounded-2xl border border-brand-line bg-card p-5 shadow-card">
            <div className="flex items-center gap-2">
              <FingerprintIcon className="size-5 text-brand-text" aria-hidden="true" />
              <h2 className="font-semibold">{m.setup_passkey_title()}</h2>
              <Badge variant="secondary" className="ml-auto">
                {m.setup_recommended()}
              </Badge>
            </div>
            <p className="text-[13px] text-muted-foreground">{m.setup_passkey_text()}</p>
            <Button className={buttonClass} disabled={busy} onClick={createPasskey}>
              {m.setup_passkey_button()}
            </Button>
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
            <div className="flex items-center gap-2">
              <LockKeyholeIcon className="size-5 text-muted-foreground" aria-hidden="true" />
              <h2 className="font-semibold">{m.setup_password_title()}</h2>
            </div>
            <p className="text-[13px] text-muted-foreground">{m.setup_password_text()}</p>
            {showPassword ? (
              <form className="flex flex-col gap-3" onSubmit={savePassword}>
                {/* Lets password managers file the new password under the right account. */}
                <input type="email" autoComplete="username" value={overview.email} readOnly hidden />
                <Field id="setup-password" label={m.auth_password()}>
                  <Input
                    id="setup-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={PASSWORD_MIN_LENGTH}
                    maxLength={PASSWORD_MAX_LENGTH}
                    className={inputClass}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
                <Field id="setup-password-repeat" label={m.setup_password_confirm()}>
                  <Input
                    id="setup-password-repeat"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={PASSWORD_MIN_LENGTH}
                    maxLength={PASSWORD_MAX_LENGTH}
                    className={inputClass}
                    value={repeat}
                    onChange={(event) => setRepeat(event.target.value)}
                  />
                </Field>
                <Button type="submit" variant="secondary" className={buttonClass} disabled={busy}>
                  {m.setup_password_button()}
                </Button>
              </form>
            ) : (
              <Button variant="outline" className={buttonClass} onClick={() => setShowPassword(true)}>
                {m.setup_password_button()}
              </Button>
            )}
          </section>
        </>
      )}
      <Button className={buttonClass} disabled={busy || !done} onClick={finish}>
        {m.setup_finish()}
      </Button>
      <button type="button" className="min-h-11 text-[13px] text-muted-foreground hover:text-foreground" onClick={onBack}>
        {m.common_back()}
      </button>
    </div>
  )
}

function CodesStep({ codes, email }: { codes: string[]; email: string }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [saved, setSaved] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{m.codes_lead()}</p>
      <RecoveryCodes codes={codes} email={email} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={saved} onCheckedChange={(checked) => setSaved(checked === true)} />
        {m.codes_confirm()}
      </label>
      <Button
        className={buttonClass}
        disabled={!saved}
        onClick={async () => {
          await refreshSession(queryClient)
          await navigate({ to: "/dashboard" })
        }}
      >
        {m.codes_done(brand)}
      </Button>
    </div>
  )
}
