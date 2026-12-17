import { useEffect, useState, type ReactNode } from "react"
import { Link, useNavigate, useRouterState, type LinkProps } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  GlobeIcon,
  BellIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  LanguagesIcon,
  LogInIcon,
  LogOutIcon,
  MonitorIcon,
  MonitorSmartphoneIcon,
  MoonIcon,
  PaletteIcon,
  ShieldCheckIcon,
  ShieldIcon,
  SunIcon,
  Trash2Icon,
  UserIcon,
  type LucideIcon,
} from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { InstanceLinks } from "@/components/layout/instance-links"
import { LANGUAGE_NAMES, LanguageFlag } from "@/components/layout/language-switch"
import { useAppearance } from "@/lib/appearance"
import { localeChoice } from "@/lib/locale"
import { notificationSettingsQuery } from "@/lib/notifications"
import { ownProfileQuery } from "@/lib/profile"
import { isRestricted, overviewQuery, sessionListQuery, sessionQuery, signOut, type AccountOverview } from "@/lib/session"
import type { ThemePreference } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale, locales, type Locale } from "@/paraglide/runtime.js"
import { formatMinute } from "@shared/notifications"
import { oidcProviderName } from "@/lib/oidc"
import { brand } from "@/lib/instance"

// The account menu of the design canvas ("Kontomenü A"): settings are no sidebar entry any more.
// The account card at the bottom of the sidebar opens a popover with the settings pages, theme and
// language, the admin dashboard for admins and sign-out. Phones show the same as the "Me" page.

type SettingsSection = "account" | "profile" | "security" | "notifications" | "devices"

interface Account {
  overview: AccountOverview | undefined
  username: string
  email: string
  isAdmin: boolean
  /** Signed in with a password but without the authenticator app. */
  warnSecurity: boolean
}

function useAccount(): Account | null {
  const { data: session } = useQuery(sessionQuery)
  const signedIn = !!session && !isRestricted(session)
  const { data: overview } = useQuery({ ...overviewQuery, enabled: signedIn })
  if (!session || !signedIn) return null
  const username = overview?.username ?? session.user.username ?? null
  return {
    overview,
    username: username ?? session.user.email,
    email: overview?.email ?? session.user.email,
    isAdmin: !!overview?.isAdmin,
    warnSecurity: !!overview && overview.methods.hasPassword && !overview.twoFactorEnabled,
  }
}

function useSignOut() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await signOut(queryClient)
    await navigate({ to: "/login" })
  }
}

function Avatar({ account, className }: { account: Account | null; className?: string }) {
  const letter = account ? account.username.replace(/^@/, "").slice(0, 1) : "?"
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex flex-none items-center justify-center rounded-full border font-semibold uppercase",
        account ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
        className,
      )}
    >
      {letter}
    </span>
  )
}

const themeOptions: { id: ThemePreference; icon: LucideIcon; label: () => string }[] = [
  { id: "light", icon: SunIcon, label: m.settings_theme_light },
  { id: "dark", icon: MoonIcon, label: m.settings_theme_dark },
  { id: "system", icon: MonitorIcon, label: m.settings_theme_system },
]

const segment = "inline-flex cursor-pointer items-center justify-center rounded-[7px] text-muted-foreground hover:text-foreground"
const segmentOn = "bg-card text-foreground shadow-card"

/** Light, dark or system as three icon buttons; stored with the account. */
export function ThemeSegment({ large }: { large?: boolean }) {
  const { preference, setTheme } = useAppearance()
  return (
    <div role="radiogroup" aria-label={m.settings_theme()} className="inline-flex gap-0.5 rounded-[9px] bg-secondary p-[3px]">
      {themeOptions.map(({ id, icon: Icon, label }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={preference === id}
          aria-label={label()}
          title={label()}
          onClick={() => setTheme(id)}
          className={cn(segment, large ? "h-9 w-10" : "h-[26px] w-[30px]", preference === id && segmentOn)}
        >
          <Icon aria-hidden="true" className="size-[15px]" />
        </button>
      ))}
    </div>
  )
}

/** "Auto" (the globe) and the UI languages by their short code; switching reloads the page. */
export function LanguageSegment({ large }: { large?: boolean }) {
  const { changeLocale } = useAppearance()
  const choice = localeChoice()
  const current = getLocale()
  return (
    <div role="radiogroup" aria-label={m.settings_language()} className="inline-flex gap-0.5 rounded-[9px] bg-secondary p-[3px]">
      <button
        type="button"
        role="radio"
        aria-checked={choice === "auto"}
        aria-label={m.language_auto()}
        title={m.language_auto_hint()}
        onClick={() => choice !== "auto" && void changeLocale("auto")}
        className={cn(segment, large ? "h-9 w-10" : "h-[26px] w-[30px]", choice === "auto" && segmentOn)}
      >
        <GlobeIcon aria-hidden="true" className="size-[15px]" />
      </button>
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          role="radio"
          aria-checked={choice === locale}
          aria-label={LANGUAGE_NAMES[locale] ?? locale}
          title={LANGUAGE_NAMES[locale] ?? locale}
          lang={locale}
          onClick={() => choice !== locale && void changeLocale(locale as Locale)}
          className={cn(
            segment,
            "gap-1.5 px-2 font-mono text-xs font-semibold uppercase",
            large ? "h-9 min-w-10" : "h-[26px]",
            choice === locale && segmentOn,
            choice === "auto" && current === locale && "text-foreground",
          )}
        >
          <LanguageFlag choice={locale as Locale} className="h-2.5 w-[13px] rounded-[2px]" />
          {locale}
        </button>
      ))}
    </div>
  )
}

const settingsLinks: { section: SettingsSection; icon: LucideIcon; label: () => string }[] = [
  { section: "account", icon: UserIcon, label: m.account_profile },
  { section: "profile", icon: GlobeIcon, label: m.profile_settings_title },
  { section: "security", icon: ShieldCheckIcon, label: m.settings_security },
  { section: "notifications", icon: BellIcon, label: m.settings_notifications },
  { section: "devices", icon: MonitorSmartphoneIcon, label: m.settings_sessions },
]

// ---------------------------------------------------------------------------------------------
// Desktop: the card at the bottom of the sidebar and its popover

const menuRow = "flex h-[38px] w-full items-center gap-[11px] rounded-lg px-2.5 text-sm text-foreground hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none [&>svg]:size-[17px] [&>svg]:text-muted-foreground"
const menuLabel = "px-4 pt-2.5 pb-1 text-xs text-muted-foreground-2"
const menuSeparator = "my-1.5 h-px bg-border"

const cardClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-strong bg-card p-2 pr-2.5 text-left shadow-card transition-colors hover:border-brand-line hover:bg-secondary data-popup-open:border-brand-line data-popup-open:bg-secondary group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"

export function AccountMenu() {
  const account = useAccount()
  const { data: session } = useQuery(sessionQuery)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [open, setOpen] = useState(false)
  const handleSignOut = useSignOut()

  // Close after navigating from one of its links.
  useEffect(() => setOpen(false), [pathname])

  if (!session) {
    return (
      <Link to="/login" className={cardClass}>
        <Avatar account={null} className="size-9 text-sm" />
        <span className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden">
          <span className="text-sm font-semibold">{m.guest()}</span>
          <span className="text-xs text-muted-foreground">{m.not_signed_in()}</span>
        </span>
        <LogInIcon aria-hidden="true" className="size-4 text-muted-foreground group-data-[collapsible=icon]:hidden" />
      </Link>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cardClass} aria-label={m.account_menu()} data-testid="account-menu">
        <Avatar account={account} className="size-9 text-sm" />
        <span className="flex min-w-0 flex-1 flex-col gap-px group-data-[collapsible=icon]:hidden">
          <span className="truncate text-sm font-semibold">{account?.username}</span>
          <span className="truncate text-xs text-muted-foreground">{account?.isAdmin ? `${m.account_admin_badge()} · ${account.email}` : account?.email}</span>
        </span>
        <span className="inline-flex size-7 flex-none items-center justify-center rounded-lg bg-secondary text-muted-foreground group-data-[collapsible=icon]:hidden">
          <ChevronsUpDownIcon aria-hidden="true" className="size-[15px]" />
        </span>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" sideOffset={10} className="w-[310px] gap-0 overflow-hidden rounded-[14px] border border-border-strong bg-card p-0 py-1.5 shadow-[0_18px_50px_rgba(0,0,0,.35)] ring-0">
        <div className="flex items-center gap-3 px-4 py-2.5">
          <Avatar account={account} className="size-10 text-[15px]" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{account?.username}</p>
            <p className="truncate text-xs text-muted-foreground">{account?.email}</p>
          </div>
        </div>
        <div className={menuSeparator} />
        <p className={menuLabel}>{m.settings_account()}</p>
        <nav aria-label={m.settings_account()} className="flex flex-col px-1.5">
          {settingsLinks.map(({ section, icon: Icon, label }) => (
            <Link key={section} to="/settings" search={{ section }} className={menuRow}>
              <Icon aria-hidden="true" />
              <span className="flex-1">{label()}</span>
              {section === "security" && account?.warnSecurity && <WarnDot />}
            </Link>
          ))}
        </nav>
        <div className="flex h-[42px] items-center gap-[11px] px-4 text-sm">
          <PaletteIcon aria-hidden="true" className="size-[17px] text-muted-foreground" />
          <span className="flex-1">{m.settings_theme()}</span>
          <ThemeSegment />
        </div>
        <div className="flex h-[42px] items-center gap-[11px] px-4 text-sm">
          <LanguagesIcon aria-hidden="true" className="size-[17px] text-muted-foreground" />
          <span className="flex-1">{m.settings_language()}</span>
          <LanguageSegment />
        </div>
        {account?.isAdmin && (
          <>
            <div className={menuSeparator} />
            <p className={menuLabel}>{m.account_section_admin()}</p>
            <div className="px-1.5">
              <Link to="/admin" className={menuRow} data-testid="account-menu-admin">
                <ShieldIcon aria-hidden="true" />
                <span className="flex-1">{m.nav_admin_dashboard()}</span>
                <span className="rounded-full bg-brand-soft px-[7px] py-0.5 text-[11px] text-brand-text">{m.account_admin_badge()}</span>
              </Link>
            </div>
          </>
        )}
        <div className={menuSeparator} />
        <div className="px-1.5">
          <button type="button" onClick={() => void handleSignOut()} className={cn(menuRow, "cursor-pointer text-destructive [&>svg]:text-destructive")}>
            <LogOutIcon aria-hidden="true" />
            <span className="flex-1 text-left">{m.sign_out()}</span>
          </button>
        </div>
        <InstanceLinks className="mt-1.5 border-t px-4 pt-2.5 pb-1" />
      </PopoverContent>
    </Popover>
  )
}

function WarnDot() {
  return <span className="size-[7px] flex-none rounded-full bg-warning" title={m.settings_security_no_2fa()} aria-label={m.settings_security_no_2fa()} />
}

// ---------------------------------------------------------------------------------------------
// Phones: the "Me" page behind the tab bar

const pageRow = "flex min-h-[52px] items-center gap-3 border-b px-3.5 text-[15px] last:border-b-0 [&>svg:first-child]:size-[19px] [&>svg:first-child]:text-muted-foreground"

function PageGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      {title && <h2 className="px-1 text-xs text-muted-foreground-2">{title}</h2>}
      <div className="overflow-hidden rounded-[14px] border bg-card shadow-card">{children}</div>
    </section>
  )
}

function PageLink({ icon: Icon, label, detail, extra, ...link }: { icon: LucideIcon; label: string; detail?: string; extra?: ReactNode } & Pick<LinkProps, "to" | "search">) {
  return (
    <Link {...link} className={cn(pageRow, "py-2 hover:bg-secondary/60")}>
      <Icon aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{label}</span>
        {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
      {extra}
      <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground-2" />
    </Link>
  )
}

/** One line per settings category with its state, as the rows of the "Me" page show it. */
function useSettingsSummary(overview: AccountOverview | undefined): Record<SettingsSection, string> {
  const signedIn = !!overview
  const notifications = useQuery({ ...notificationSettingsQuery, enabled: signedIn })
  const sessions = useQuery({ ...sessionListQuery, enabled: signedIn })
  const profile = useQuery({ ...ownProfileQuery, enabled: signedIn })
  if (!overview) return { account: "", profile: "", security: "", notifications: "", devices: "" }
  const reminder = notifications.data?.settings
  return {
    // The card above the rows already shows name and email.
    account: "",
    profile: profile.data ? (profile.data.settings.enabled ? m.profile_public() : m.profile_private()) : "",
    security: [
      overview.methods.passkeyCount > 0 && m.settings_passkeys(),
      overview.methods.hasPassword && m.settings_password(),
      ...overview.methods.linkedProviders.map(oidcProviderName),
      overview.methods.hasPassword && (overview.twoFactorEnabled ? m.settings_summary_2fa_on() : m.settings_summary_2fa_off()),
    ]
      .filter(Boolean)
      .join(" · "),
    notifications: reminder
      ? [m.settings_summary_reminder({ time: formatMinute(reminder.reminderMinute) }), reminder.quietStart !== null && reminder.quietEnd !== null && m.settings_quiet_enabled()]
          .filter(Boolean)
          .join(" · ")
      : "",
    devices: sessions.data ? m.settings_summary_devices({ count: sessions.data.length }) : "",
  }
}

export function AccountPage() {
  const account = useAccount()
  const handleSignOut = useSignOut()
  const summary = useSettingsSummary(account?.overview)

  return (
    <div className="flex flex-col gap-[18px]">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">{m.page_me_title()}</h1>

      {account ? (
        <div className="flex items-center gap-3.5 rounded-2xl border bg-card p-4 shadow-card">
          <Avatar account={account} className="size-[52px] text-xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold">{account.username}</p>
            <p className="truncate text-[13px] text-muted-foreground">{account.isAdmin ? `${m.account_admin_badge()} · ${account.email}` : account.email}</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <div className="flex items-center gap-3.5">
            <Avatar account={null} className="size-[52px] text-xl" />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold">{m.guest()}</p>
              <p className="text-[13px] text-muted-foreground">{m.account_sign_in_text(brand)}</p>
            </div>
          </div>
          <Link to="/login" className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground">
            <LogInIcon aria-hidden="true" className="size-4" />
            {m.account_sign_in()}
          </Link>
        </div>
      )}

      {account && (
        <PageGroup title={m.settings_account()}>
          {settingsLinks.map(({ section, icon, label }) => (
            <PageLink key={section} to="/settings" search={{ section }} icon={icon} label={label()} detail={summary[section]} extra={section === "security" && account.warnSecurity ? <WarnDot /> : undefined} />
          ))}
        </PageGroup>
      )}

      <PageGroup title={m.settings_appearance()}>
        <div className={cn(pageRow, "min-h-14")}>
          <PaletteIcon aria-hidden="true" />
          <span className="flex-1">{m.settings_theme()}</span>
          <ThemeSegment large />
        </div>
        <div className={cn(pageRow, "min-h-14")}>
          <LanguagesIcon aria-hidden="true" />
          <span className="flex-1">{m.settings_language()}</span>
          <LanguageSegment large />
        </div>
      </PageGroup>

      {account?.isAdmin && (
        <PageGroup title={m.account_section_admin()}>
          <PageLink to="/admin" icon={ShieldIcon} label={m.nav_admin_dashboard()} />
        </PageGroup>
      )}

      {account && (
        <PageGroup>
          <button type="button" onClick={() => void handleSignOut()} className={cn(pageRow, "w-full cursor-pointer text-left text-destructive [&>svg:first-child]:text-destructive")}>
            <LogOutIcon aria-hidden="true" />
            <span className="flex-1">{m.sign_out()}</span>
          </button>
          <PageLink to="/settings" search={{ section: "leave" }} icon={Trash2Icon} label={m.settings_delete()} />
        </PageGroup>
      )}
      <InstanceLinks className="justify-center pt-1" />
    </div>
  )
}
