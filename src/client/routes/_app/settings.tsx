import { useId, useState, type FormEvent, type ReactNode } from "react"
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  BellIcon,
  CheckIcon,
  ChevronLeftIcon,
  FingerprintIcon,
  LaptopIcon,
  LogOutIcon,
  MonitorSmartphoneIcon,
  PencilIcon,
  ShieldCheckIcon,
  ShieldIcon,
  SunMoonIcon,
  Trash2Icon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"
import { RecoveryCodes } from "@/components/account/recovery-codes"
import { UsernameField } from "@/components/account/username-field"
import { buttonClass, Field, FormError, inputClass } from "@/components/auth/auth-shell"
import { NotificationsSection } from "@/components/settings/notifications"
import { languageOptions } from "@/components/layout/language-switch"
import { localeChoice, type LocaleChoice } from "@/lib/locale"
import { Category, QrCode, Section, StatusPill } from "@/components/settings/section"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { apiFetch, toApiError, type ApiError } from "@/lib/api"
import { authClient } from "@/lib/auth-client"
import { errorMessage, needsReauth, passkeyErrorMessage } from "@/lib/errors"
import { describeDevice, suggestPasskeyName } from "@/lib/device"
import { registerPasskey } from "@/lib/passkey"
import { overviewQuery, sessionListQuery, sessionQuery, signOut, type AccountOverview } from "@/lib/session"
import { linkOidc, oidcErrorMessage, oidcProviderName, oidcProviders } from "@/lib/oidc"
import { useAppearance } from "@/lib/appearance"
import { THEME_PREFERENCES, type ThemePreference } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { PASSKEY_NAME_MAX_LENGTH } from "@shared/passkey"
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@shared/password"
import { brand, instance } from "@/lib/instance"
import { ACCENTS, isAccentId, type AccentId } from "@shared/instance"

const CATEGORIES = ["account", "security", "notifications", "appearance", "devices", "leave"] as const
type CategoryId = (typeof CATEGORIES)[number]

const categoryTitle: Record<CategoryId, () => string> = {
  account: m.settings_account,
  security: m.settings_security,
  notifications: m.settings_notifications,
  appearance: m.settings_appearance,
  devices: m.settings_sessions,
  leave: m.settings_leave,
}
const categoryIcon: Record<CategoryId, LucideIcon> = {
  account: UserIcon,
  security: ShieldIcon,
  notifications: BellIcon,
  appearance: SunMoonIcon,
  devices: MonitorSmartphoneIcon,
  leave: LogOutIcon,
}

// One category at a time: the list on the left; on phones the "Me" page (/me) is the list and
// the back link returns there.
// /settings?section=security opens a category; a provider sends link errors back with ?error=.
export const Route = createFileRoute("/_app/settings")({
  staticData: { title: m.page_settings_title },
  validateSearch: (search: Record<string, unknown>): { section?: CategoryId; error?: string } => ({
    section: CATEGORIES.includes(search.section as CategoryId) ? (search.section as CategoryId) : undefined,
    error: typeof search.error === "string" ? search.error.slice(0, 64) : undefined,
  }),
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session) throw redirect({ to: "/login", search: { redirect: location.pathname } })
  },
  component: Settings,
})

const formatDate = (value: string | Date) => new Date(value).toLocaleDateString(getLocale(), { dateStyle: "medium" })

/** Shared error handling: a stale session opens the "sign in again" dialog instead of an error. */
type Report = (error: ApiError | null) => string | null

function Settings() {
  const search = Route.useSearch()
  const { data: overview, refetch } = useQuery(overviewQuery)
  const [reauth, setReauth] = useState(false)

  const report: Report = (error) => {
    if (!error) return null
    if (needsReauth(error)) {
      setReauth(true)
      return null
    }
    return errorMessage(error)
  }

  if (!overview) return <p className="text-sm text-muted-foreground">{m.common_loading()}</p>
  const reload = () => void refetch()
  // Without a category the first one; phones reach the categories from the "Me" page.
  const current: CategoryId = search.section ?? (search.error ? "security" : "account")
  const warnSecurity = overview.methods.hasPassword && !overview.twoFactorEnabled

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em] max-md:sr-only">{m.page_settings_title()}</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,760px)]">
        <nav aria-label={m.page_settings_title()} className="hidden flex-col gap-0.5 self-start md:sticky md:top-4 md:flex">
          {CATEGORIES.map((id) => {
            const Icon = categoryIcon[id]
            const active = id === current
            return (
              <Link
                key={id}
                to="/settings"
                search={{ section: id }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-2.5 rounded-[10px] px-3 text-sm",
                  id === "leave" && "mt-3",
                  active ? "bg-secondary font-semibold text-foreground shadow-card" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" className={cn("size-4", active && "text-brand-text")} />
                <span className="flex-1">{categoryTitle[id]()}</span>
                {id === "security" && warnSecurity && (
                  <span className="size-2 rounded-full bg-warning" title={m.settings_security_no_2fa()} aria-label={m.settings_security_no_2fa()} />
                )}
              </Link>
            )
          })}
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          <Link
            to="/me"
            className="-ml-2 inline-flex h-11 items-center gap-1.5 self-start rounded-[10px] px-2 text-sm text-muted-foreground hover:text-foreground md:hidden"
          >
            <ChevronLeftIcon aria-hidden="true" className="size-4" />
            {m.settings_back()}
          </Link>
          {search.error && <FormError>{oidcErrorMessage(search.error)}</FormError>}
          <CategoryContent category={current} overview={overview} report={report} onChange={reload} />
        </div>
      </div>
      <ReauthDialog open={reauth} onOpenChange={setReauth} />
    </div>
  )
}

function CategoryContent({ category, overview, report, onChange }: { category: CategoryId; overview: AccountOverview; report: Report; onChange: () => void }) {
  switch (category) {
    case "account":
      return (
        <Category title={m.settings_account()} lead={m.settings_account_lead(brand)}>
          <AccountSection overview={overview} report={report} onChange={onChange} />
        </Category>
      )
    case "security":
      return (
        <Category title={m.settings_security()} lead={m.settings_security_lead()}>
          <PasskeySection overview={overview} report={report} onChange={onChange} />
          {overview.methods.hasPassword && <PasswordSection overview={overview} report={report} />}
          {overview.methods.hasPassword && <TwoFactorSection overview={overview} report={report} onChange={onChange} />}
          <ProviderSections overview={overview} report={report} onChange={onChange} />
          <RecoverySection overview={overview} report={report} onChange={onChange} />
        </Category>
      )
    case "notifications":
      return (
        <Category title={m.settings_notifications()} lead={m.settings_notifications_lead(brand)}>
          <NotificationsSection report={report} />
        </Category>
      )
    case "appearance":
      return (
        <Category title={m.settings_appearance()} lead={m.settings_appearance_lead()}>
          <AppearanceSection />
        </Category>
      )
    case "devices":
      return (
        <Category title={m.settings_sessions()} lead={m.settings_sessions_lead()}>
          <SessionsSection report={report} />
        </Category>
      )
    case "leave":
      return (
        <Category title={m.settings_leave()}>
          <Section title={m.sign_out()} lead={m.settings_sign_out_lead()}>
            <SignOutButton />
          </Section>
          <DeleteSection report={report} />
        </Category>
      )
  }
}

const themeTitle: Record<ThemePreference, () => string> = {
  light: m.settings_theme_light,
  dark: m.settings_theme_dark,
  system: m.settings_theme_system,
}

function AppearanceSection() {
  const { preference, setTheme, changeLocale, accent, setAccent } = useAppearance()
  return (
    <Section>
      <Segmented
        label={m.settings_language()}
        value={localeChoice()}
        options={languageOptions()}
        onChange={(choice) => void changeLocale(choice as LocaleChoice)}
      />
      <Segmented
        label={m.settings_theme()}
        value={preference}
        options={THEME_PREFERENCES.map((id) => ({ id, title: themeTitle[id]() }))}
        onChange={(id) => setTheme(id as ThemePreference)}
      />
      <AccentPicker value={accent} onChange={setAccent} />
    </Section>
  )
}

const accentTitle: Record<AccentId, () => string> = {
  ultramarine: m.accent_ultramarine,
  indigo: m.accent_indigo,
  cobalt: m.accent_cobalt,
  violet: m.accent_violet,
  purple: m.accent_purple,
  coral: m.accent_coral,
  teal: m.accent_teal,
  green: m.accent_green,
}

/** The accent presets as swatches; "Default" follows the instance's accent. */
function AccentPicker({ value, onChange }: { value: AccentId | null; onChange: (accent: AccentId | null) => void }) {
  const id = useId()
  const instanceAccent = isAccentId(instance.accent) ? instance.accent : "custom"
  const options: { id: AccentId | null; swatch: string; title: string }[] = [
    { id: null, swatch: instanceAccent, title: m.settings_accent_instance() },
    ...ACCENTS.filter((accent) => accent !== instance.accent).map((accent) => ({ id: accent, swatch: accent, title: accentTitle[accent]() })),
  ]
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-[13px] font-medium">
        {m.settings_accent()}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = option.id === value
          return (
            <button
              key={option.id ?? "instance"}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(option.id)}
              className={cn(
                "flex h-10 cursor-pointer items-center gap-2 rounded-full border bg-card py-1 pr-3.5 pl-1 text-sm max-md:h-11",
                checked ? "border-foreground font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span data-accent={option.swatch} className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
                {checked && <CheckIcon className="size-4" />}
              </span>
              {option.title}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">{m.settings_accent_hint()}</p>
    </div>
  )
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: { id: string; title: string }[]; onChange: (id: string) => void }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-[13px] font-medium">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-0.5 self-start rounded-[10px] border bg-secondary p-[3px] text-sm">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={option.id === value}
            onClick={() => onChange(option.id)}
            className={cn(
              "h-9 min-w-20 cursor-pointer rounded-lg px-3.5 max-md:h-10",
              option.id === value ? "bg-card font-medium text-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.title}
          </button>
        ))}
      </div>
    </div>
  )
}

function SignOutButton() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return (
    <Button
      variant="outline"
      className="h-11 self-start px-5"
      onClick={async () => {
        await signOut(queryClient)
        await navigate({ to: "/login" })
      }}
    >
      {m.sign_out()}
    </Button>
  )
}

function ReauthDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.reauth_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.reauth_text()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            onClick={async () => {
              await signOut(queryClient)
              await navigate({ to: "/login", search: { redirect: "/settings" } })
            }}
          >
            {m.reauth_button()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function AccountSection({ overview, report, onChange }: { overview: AccountOverview; report: Report; onChange: () => void }) {
  const [editing, setEditing] = useState(false)
  const [username, setUsername] = useState(overview.username ?? "")
  const [valid, setValid] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nextChange = overview.usernameChangeAllowedAt

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)
    const result = await apiFetch("/api/auth/account/username", { body: { username } })
    setBusy(false)
    if (result.error) {
      return setError(
        result.error.code === "USERNAME_CHANGE_TOO_SOON" && nextChange
          ? m.error_username_too_soon({ date: formatDate(nextChange) })
          : report(result.error),
      )
    }
    setEditing(false)
    onChange()
  }

  return (
    <Section>
      <dl className="grid gap-3 text-sm">
        <div>
          <dt className="text-[12px] text-muted-foreground">{m.settings_email()}</dt>
          <dd className="font-medium break-all">{overview.email}</dd>
        </div>
        <div>
          <dt className="text-[12px] text-muted-foreground">{m.setup_step_username()}</dt>
          <dd className="flex items-center justify-between gap-3">
            <span className="font-mono font-medium">@{overview.username}</span>
            {!editing && !nextChange && (
              <Button variant="outline" size="sm" className="h-9 px-3" onClick={() => setEditing(true)}>
                {m.settings_username_change()}
              </Button>
            )}
          </dd>
          {nextChange && (
            <p className="mt-1 text-[12px] text-muted-foreground">{m.settings_username_next({ date: formatDate(nextChange) })}</p>
          )}
        </div>
      </dl>
      {editing && (
        <form className="flex flex-col gap-3" onSubmit={save}>
          <FormError>{error}</FormError>
          <Field id="settings-username" label={m.setup_step_username()}>
            <UsernameField id="settings-username" value={username} onChange={setUsername} current={overview.username} allowReserved={overview.isAdmin} onValidity={setValid} />
          </Field>
          <p className="text-[12px] text-muted-foreground">{m.setup_username_lead(brand)}</p>
          <div className="flex gap-2">
            <Button type="submit" className="h-10 flex-1" disabled={busy || !valid || username === overview.username}>
              {m.common_save()}
            </Button>
            <Button type="button" variant="outline" className="h-10" onClick={() => setEditing(false)}>
              {m.common_cancel()}
            </Button>
          </div>
        </form>
      )}
      {overview.isAdmin && (
        <p className="flex items-center gap-2 text-[13px] text-brand-text">
          <ShieldCheckIcon className="size-4" aria-hidden="true" />
          {m.settings_admin_note()}
        </p>
      )}
    </Section>
  )
}

function PasskeySection({ overview, report, onChange }: { overview: AccountOverview; report: Report; onChange: () => void }) {
  const queryClient = useQueryClient()
  const passkeys = useQuery({
    queryKey: ["session", "passkeys"],
    queryFn: async () => {
      const { data, error } = await authClient.passkey.listUserPasskeys()
      if (error) throw error
      return data
    },
  })
  const [naming, setNaming] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [remove, setRemove] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const add = async (replacePassword: boolean) => {
    if (naming === null) return
    setError(null)
    setNotice(null)
    setBusy(true)
    const result = await registerPasskey({ name: naming.trim(), replacePassword })
    setBusy(false)
    if (result.error) {
      if (needsReauth(result.error)) return report(result.error)
      return setError(passkeyErrorMessage(result.error))
    }
    setNaming(null)
    if (overview.methods.passkeyCount === 0) setNotice(m.settings_passkey_second_hint())
    await queryClient.invalidateQueries({ queryKey: ["session"] })
    onChange()
  }

  const submitName = (event: FormEvent) => {
    event.preventDefault()
    if (overview.methods.hasPassword) setConfirmReplace(true)
    else void add(false)
  }

  const rename = async (event: FormEvent) => {
    event.preventDefault()
    if (!renaming) return
    setError(null)
    setBusy(true)
    const result = await apiFetch("/api/auth/passkey/update-passkey", { body: { id: renaming.id, name: renaming.name.trim() } })
    setBusy(false)
    if (result.error) return setError(report(result.error))
    setRenaming(null)
    await passkeys.refetch()
  }

  const deletePasskey = async (id: string) => {
    setError(null)
    const { error: deleteError } = await authClient.passkey.deletePasskey({ id })
    if (deleteError) return setError(report(toApiError(deleteError)))
    await passkeys.refetch()
    onChange()
  }

  return (
    <Section
      title={m.settings_passkeys()}
      lead={m.settings_passkeys_lead()}
      status={
        <StatusPill active={overview.methods.passkeyCount > 0}>
          {overview.methods.passkeyCount > 0 ? m.settings_status_active() : m.settings_status_inactive()}
        </StatusPill>
      }
    >
      <FormError>{error}</FormError>
      {notice && <p className="text-[13px] text-muted-foreground">{notice}</p>}
      {passkeys.data && passkeys.data.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-xl border">
          {passkeys.data.map((passkey) => {
            const name = passkey.name || m.settings_passkey_unnamed()
            return (
              <li key={passkey.id} className="flex items-center gap-3 px-3 py-2.5">
                <FingerprintIcon className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
                {renaming?.id === passkey.id ? (
                  <form className="flex min-w-0 flex-1 flex-wrap items-end gap-2" onSubmit={rename}>
                    <div className="flex min-w-40 flex-1 flex-col gap-1">
                      <label htmlFor={`passkey-rename-${passkey.id}`} className="text-[12px] text-muted-foreground">
                        {m.settings_passkey_rename_label()}
                      </label>
                      <Input
                        id={`passkey-rename-${passkey.id}`}
                        required
                        autoFocus
                        maxLength={PASSKEY_NAME_MAX_LENGTH}
                        className="h-10"
                        value={renaming.name}
                        onChange={(event) => setRenaming({ id: passkey.id, name: event.target.value })}
                      />
                    </div>
                    <Button type="submit" className="h-10" disabled={busy || !renaming.name.trim()}>
                      {m.common_save()}
                    </Button>
                    <Button type="button" variant="outline" className="h-10" onClick={() => setRenaming(null)}>
                      {m.common_cancel()}
                    </Button>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{name}</p>
                      <p className="text-[12px] text-muted-foreground">{m.settings_passkey_created({ date: formatDate(passkey.createdAt) })}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10"
                      aria-label={m.settings_passkey_rename()}
                      title={m.settings_passkey_rename()}
                      onClick={() => setRenaming({ id: passkey.id, name: passkey.name ?? "" })}
                    >
                      <PencilIcon aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10"
                      aria-label={m.settings_passkey_delete()}
                      title={m.settings_passkey_delete()}
                      onClick={() => setRemove(passkey.id)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">{m.settings_passkey_none()}</p>
      )}
      {naming === null ? (
        <Button variant="outline" className="h-11" disabled={busy} onClick={() => setNaming(suggestPasskeyName())}>
          {m.settings_passkey_add()}
        </Button>
      ) : (
        <form className="flex flex-col gap-2.5 rounded-xl border border-brand-line bg-brand-soft p-3.5" onSubmit={submitName}>
          <label htmlFor="passkey-name" className="text-[13px] font-medium">
            {m.settings_passkey_name_label()}
          </label>
          <Input
            id="passkey-name"
            required
            autoFocus
            maxLength={PASSKEY_NAME_MAX_LENGTH}
            className="h-11 bg-card"
            value={naming}
            onChange={(event) => setNaming(event.target.value)}
          />
          <p className="text-[12px] text-muted-foreground">{m.settings_passkey_name_hint()}</p>
          <div className="flex gap-2">
            <Button type="submit" className="h-10 flex-1" disabled={busy || !naming.trim()}>
              {m.common_continue()}
            </Button>
            <Button type="button" variant="outline" className="h-10" onClick={() => setNaming(null)}>
              {m.common_cancel()}
            </Button>
          </div>
        </form>
      )}

      <AlertDialog open={confirmReplace} onOpenChange={setConfirmReplace}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.settings_passkey_replace_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.settings_passkey_replace_text()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReplace(false)
                void add(true)
              }}
            >
              {m.settings_passkey_replace_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={remove !== null} onOpenChange={(open) => !open && setRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.settings_passkey_delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.settings_passkey_delete_text()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const id = remove
                setRemove(null)
                if (id) void deletePasskey(id)
              }}
            >
              {m.settings_passkey_delete()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  )
}

function PasswordInput({ id, label, value, onChange, autoComplete }: { id: string; label: string; value: string; onChange: (value: string) => void; autoComplete: string }) {
  return (
    <Field id={id} label={label}>
      <Input
        id={id}
        type="password"
        required
        autoComplete={autoComplete}
        minLength={autoComplete === "new-password" ? PASSWORD_MIN_LENGTH : undefined}
        maxLength={PASSWORD_MAX_LENGTH}
        className={inputClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

function PasswordSection({ overview, report }: { overview: AccountOverview; report: Report }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [repeat, setRepeat] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (next !== repeat) return setError(m.setup_password_mismatch())
    setBusy(true)
    const { error: changeError } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })
    setBusy(false)
    if (changeError) return setError(report(toApiError(changeError)))
    setCurrent("")
    setNext("")
    setRepeat("")
    setOpen(false)
    setNotice(m.settings_password_changed())
    await queryClient.invalidateQueries({ queryKey: ["session"] })
  }

  return (
    <Section title={m.settings_password()} lead={m.settings_password_lead()} status={<StatusPill active>{m.settings_status_active()}</StatusPill>}>
      {notice && (
        <p role="status" className="text-[13px] text-success">
          {notice}
        </p>
      )}
      {open ? (
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <FormError>{error}</FormError>
          <input type="email" autoComplete="username" value={overview.email} readOnly hidden />
          <PasswordInput id="password-current" label={m.settings_password_current()} value={current} onChange={setCurrent} autoComplete="current-password" />
          <PasswordInput id="password-new" label={m.settings_password_new()} value={next} onChange={setNext} autoComplete="new-password" />
          <PasswordInput id="password-repeat" label={m.setup_password_confirm()} value={repeat} onChange={setRepeat} autoComplete="new-password" />
          <div className="flex gap-2">
            <Button type="submit" className="h-10 flex-1" disabled={busy}>
              {m.common_save()}
            </Button>
            <Button type="button" variant="outline" className="h-10" onClick={() => setOpen(false)}>
              {m.common_cancel()}
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" className="h-11" onClick={() => setOpen(true)}>
          {m.settings_password_change()}
        </Button>
      )}
    </Section>
  )
}

/** Asks for the password before an authenticator change (Better Auth requires it). */
function PasswordPrompt({
  open,
  onOpenChange,
  title,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  onSubmit: (password: string) => Promise<string | null>
}) {
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setPassword("")
          setError(null)
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{m.settings_2fa_password_prompt()}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            setBusy(true)
            const problem = await onSubmit(password)
            setBusy(false)
            setError(problem)
            if (!problem) setPassword("")
          }}
        >
          <FormError>{error}</FormError>
          <PasswordInput id="prompt-password" label={m.auth_password()} value={password} onChange={setPassword} autoComplete="current-password" />
          <Button type="submit" className="h-11" disabled={busy}>
            {m.common_continue()}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function TwoFactorSection({ overview, report, onChange }: { overview: AccountOverview; report: Report; onChange: () => void }) {
  const [prompt, setPrompt] = useState<"enable" | "disable" | "backup" | null>(null)
  const [enrolment, setEnrolment] = useState<{ uri: string; backupCodes: string[] } | null>(null)
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const withPassword = async (password: string): Promise<string | null> => {
    const action = prompt
    if (action === "enable") {
      const { data, error: enableError } = await authClient.twoFactor.enable({ password })
      if (enableError || !data || !("totpURI" in data)) return report(toApiError(enableError)) ?? closePrompt()
      setEnrolment({ uri: data.totpURI, backupCodes: data.backupCodes })
    } else if (action === "disable") {
      const { error: disableError } = await authClient.twoFactor.disable({ password })
      if (disableError) return report(toApiError(disableError)) ?? closePrompt()
      onChange()
    } else if (action === "backup") {
      const { data, error: backupError } = await authClient.twoFactor.generateBackupCodes({ password })
      if (backupError || !data) return report(toApiError(backupError)) ?? closePrompt()
      setBackupCodes(data.backupCodes)
    }
    setPrompt(null)
    return null
  }
  // A stale session closes the prompt; the reauth dialog takes over.
  const closePrompt = () => {
    setPrompt(null)
    return null
  }

  const verify = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const { error: verifyError } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, "") })
    if (verifyError) return setError(report(toApiError(verifyError)))
    setBackupCodes(enrolment?.backupCodes ?? null)
    setEnrolment(null)
    setCode("")
    setNotice(m.settings_2fa_enabled())
    onChange()
  }

  const secret = enrolment ? (new URL(enrolment.uri).searchParams.get("secret") ?? "") : ""

  return (
    <Section
      title={m.settings_2fa()}
      lead={m.settings_2fa_lead()}
      status={<StatusPill active={overview.twoFactorEnabled}>{overview.twoFactorEnabled ? m.settings_2fa_on() : m.settings_2fa_off()}</StatusPill>}
    >
      {notice && (
        <p role="status" className="text-[13px] text-success">
          {notice}
        </p>
      )}
      {enrolment ? (
        <form className="flex flex-col gap-4" onSubmit={verify}>
          <p className="text-[13px] text-muted-foreground">{m.settings_2fa_scan()}</p>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <QrCode text={enrolment.uri} label={m.settings_2fa_qr()} />
            <div className="min-w-0">
              <p className="text-[12px] text-muted-foreground">{m.settings_2fa_key()}</p>
              <p className="font-mono text-[13px] break-all select-all">{secret.replace(/(.{4})/g, "$1 ").trim()}</p>
            </div>
          </div>
          <FormError>{error}</FormError>
          <Field id="totp-code" label={m.auth_code_label()}>
            <Input
              id="totp-code"
              required
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              className={cn(inputClass, "font-mono tracking-[0.3em]")}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" className="h-10 flex-1">
              {m.auth_verify()}
            </Button>
            <Button type="button" variant="outline" className="h-10" onClick={() => setEnrolment(null)}>
              {m.common_cancel()}
            </Button>
          </div>
        </form>
      ) : overview.twoFactorEnabled ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" className="h-11" onClick={() => setPrompt("backup")}>
            {m.settings_recovery_new()}
          </Button>
          <Button variant="destructive" className="h-11" onClick={() => setPrompt("disable")}>
            {m.settings_2fa_disable()}
          </Button>
        </div>
      ) : (
        <Button variant="outline" className="h-11" onClick={() => setPrompt("enable")}>
          {m.settings_2fa_enable()}
        </Button>
      )}
      {backupCodes && (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-muted-foreground">{m.settings_2fa_backup_lead()}</p>
          <RecoveryCodes codes={backupCodes} email={overview.email} />
          <Button variant="ghost" className="h-10" onClick={() => setBackupCodes(null)}>
            {m.common_close()}
          </Button>
        </div>
      )}
      <PasswordPrompt
        open={prompt !== null}
        onOpenChange={(open) => !open && setPrompt(null)}
        title={prompt === "disable" ? m.settings_2fa_disable() : prompt === "backup" ? m.settings_recovery_new() : m.settings_2fa_enable()}
        onSubmit={withPassword}
      />
    </Section>
  )
}

/** One card per provider: those this instance offers, and links to providers it no longer offers. */
function ProviderSections({ overview, report, onChange }: { overview: AccountOverview; report: Report; onChange: () => void }) {
  const linked = overview.methods.linkedProviders
  const ids = [...oidcProviders.map((provider) => provider.id), ...linked.filter((id) => !oidcProviders.some((provider) => provider.id === id))]
  return ids.map((id) => (
    <ProviderSection key={id} id={id} linked={linked.includes(id)} available={oidcProviders.some((provider) => provider.id === id)} report={report} onChange={onChange} />
  ))
}

function ProviderSection({ id, linked, available, report, onChange }: { id: string; linked: boolean; available: boolean; report: Report; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const name = oidcProviderName(id)

  const link = async () => {
    setError(null)
    setBusy(true)
    const problem = await linkOidc(id)
    if (problem) {
      setBusy(false)
      setError(report(problem))
    }
  }

  const unlink = async () => {
    setError(null)
    setBusy(true)
    const { data: accounts } = await authClient.listAccounts()
    const account = accounts?.find((item) => item.providerId === id)
    if (!account) {
      setBusy(false)
      return onChange()
    }
    const { error: unlinkError } = await authClient.unlinkAccount({ accountId: account.id })
    setBusy(false)
    if (unlinkError) return setError(report(toApiError(unlinkError)))
    onChange()
  }

  return (
    <Section
      title={name}
      lead={m.settings_provider_lead({ provider: name })}
      status={<StatusPill active={linked}>{linked ? m.settings_status_active() : m.settings_status_inactive()}</StatusPill>}
    >
      <FormError>{error}</FormError>
      {linked ? (
        <Button variant="outline" className="h-11" disabled={busy} onClick={unlink}>
          {m.settings_provider_unlink()}
        </Button>
      ) : (
        available && (
          <Button variant="outline" className="h-11" disabled={busy} onClick={link}>
            {m.settings_provider_link()}
          </Button>
        )
      )}
    </Section>
  )
}

function RecoverySection({ overview, report, onChange }: { overview: AccountOverview; report: Report; onChange: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const regenerate = async () => {
    setError(null)
    const result = await apiFetch<{ recoveryCodes: string[] }>("/api/auth/account/recovery-codes", { body: {} })
    if (result.error) return setError(report(result.error))
    setCodes(result.data.recoveryCodes)
    onChange()
  }

  return (
    <Section
      title={m.settings_recovery()}
      lead={m.settings_recovery_left({ count: overview.recoveryCodesLeft })}
      status={<StatusPill active={overview.recoveryCodesLeft > 3}>{overview.recoveryCodesLeft}/10</StatusPill>}
    >
      <FormError>{error}</FormError>
      {codes ? (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-muted-foreground">{m.codes_lead()}</p>
          <RecoveryCodes codes={codes} email={overview.email} />
          <Button variant="ghost" className="h-10" onClick={() => setCodes(null)}>
            {m.common_close()}
          </Button>
        </div>
      ) : (
        <Button variant="outline" className="h-11" onClick={() => setConfirm(true)}>
          {m.settings_recovery_new()}
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={m.settings_recovery_new()}
        text={m.settings_recovery_new_text()}
        action={m.common_continue()}
        onConfirm={regenerate}
      />
    </Section>
  )
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  action,
  destructive,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  text: ReactNode
  action: string
  destructive?: boolean
  onConfirm: () => void | Promise<void>
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            onClick={() => {
              onOpenChange(false)
              void onConfirm()
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function SessionsSection({ report }: { report: Report }) {
  const { data: current } = useQuery(sessionQuery)
  const sessions = useQuery(sessionListQuery)
  const [error, setError] = useState<string | null>(null)
  const currentToken = current?.session.token
  const others = sessions.data?.filter((session) => session.token !== currentToken) ?? []

  const revoke = async (token: string) => {
    setError(null)
    const { error: revokeError } = await authClient.revokeSession({ token })
    if (revokeError) return setError(report(toApiError(revokeError)))
    await sessions.refetch()
  }

  const revokeOthers = async () => {
    setError(null)
    const { error: revokeError } = await authClient.revokeOtherSessions()
    if (revokeError) return setError(report(toApiError(revokeError)))
    await sessions.refetch()
  }

  return (
    <Section title={m.settings_sessions()}>
      <FormError>{error}</FormError>
      <ul className="flex flex-col divide-y rounded-xl border">
        {(sessions.data ?? [])
          .toSorted((a, b) => (a.token === currentToken ? -1 : b.token === currentToken ? 1 : +new Date(b.createdAt) - +new Date(a.createdAt)))
          .map((session) => (
            <li key={session.id} className="flex items-center gap-3 px-3 py-2.5">
              <LaptopIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {describeDevice(session.userAgent)}
                  {session.token === currentToken && <span className="ml-2 font-mono text-[11px] text-brand-text">{m.settings_sessions_current()}</span>}
                </p>
                <p className="text-[12px] text-muted-foreground">{m.settings_sessions_since({ date: formatDate(session.createdAt) })}</p>
              </div>
              {session.token !== currentToken && (
                <Button variant="ghost" size="sm" className="h-9" onClick={() => revoke(session.token)}>
                  {m.sign_out()}
                </Button>
              )}
            </li>
          ))}
      </ul>
      {others.length > 0 && (
        <Button variant="outline" className="h-11" onClick={revokeOthers}>
          {m.settings_sessions_revoke_others()}
        </Button>
      )}
    </Section>
  )
}

function DeleteSection({ report }: { report: Report }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const deleteAccount = async () => {
    setError(null)
    const result = await apiFetch("/api/auth/delete-user", { body: {} })
    if (result.error) return setError(report(result.error))
    queryClient.setQueryData(sessionQuery.queryKey, null)
    queryClient.removeQueries({ queryKey: ["session"] })
    await navigate({ to: "/" })
  }

  return (
    <Section title={m.settings_delete()} lead={m.settings_delete_lead()} className="border-destructive/30">
      <FormError>{error}</FormError>
      <Button variant="destructive" className={buttonClass} onClick={() => setConfirm(true)}>
        {m.settings_delete()}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={m.settings_delete_title()}
        text={m.settings_delete_lead()}
        action={m.settings_delete_confirm()}
        destructive
        onConfirm={deleteAccount}
      />
    </Section>
  )
}
