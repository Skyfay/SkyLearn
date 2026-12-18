import { useState, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import {
  ArrowDownUpIcon,
  BarChart3Icon,
  BellIcon,
  Clock3Icon,
  FlagIcon,
  HomeIcon,
  KeyboardIcon,
  LayoutGridIcon,
  MapPinIcon,
  PlusIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"
import { Gem } from "@/components/awards/gem"
import { instanceNote, InstanceLinks } from "@/components/layout/instance-links"
import { LogoMark } from "@/components/layout/logo"
import { collectionIcon, collectionTitle } from "@/components/learn/labels"
import { Button } from "@/components/ui/button"
import { brand, instance, instanceText } from "@/lib/instance"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { rows, split } from "./text"

// The sections of the landing page below the hero, after the design board "Website Startseite".
// Numbers in the samples are illustrations; counts of the topics follow the content in content/.

const container = "mx-auto w-full max-w-[1200px] px-5 md:px-6"
const sectionPad = "py-20 md:py-[104px]"
const cardClass = "rounded-[20px] border bg-card shadow-card"

function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="font-mono text-xs tracking-[0.08em] text-brand-text uppercase">{children}</span>
}

function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("text-[34px] leading-[1.05] font-semibold tracking-[-0.04em] md:text-[44px]", className)}>{children}</h2>
}

function IconTile({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center justify-center border border-brand-line bg-brand-soft text-brand-text",
        size === "sm" && "size-9 rounded-[10px] [&_svg]:size-[18px]",
        size === "md" && "size-10 rounded-[11px] [&_svg]:size-5",
        size === "lg" && "size-[52px] rounded-[14px] [&_svg]:size-[26px]",
      )}
    >
      <Icon aria-hidden="true" />
    </span>
  )
}

/** Chips with sample cards under the hero. */
export function ExampleStrip() {
  return (
    <section aria-label={m.landing_strip_label()} className="overflow-hidden border-b">
      <ul className="flex justify-center gap-2.5 py-[22px] [mask-image:linear-gradient(to_right,transparent,#000_12%,#000_88%,transparent)]">
        {rows(m.landing_strip()).map(([key, label]) => (
          <li key={key} className="inline-flex h-9 flex-none items-center gap-2 rounded-full border bg-card px-3.5 text-sm whitespace-nowrap">
            <span className="font-mono text-xs text-brand-text">{key}</span>
            {label}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Features() {
  return (
    <section id="features" className={cn(container, sectionPad, "flex scroll-mt-16 flex-col gap-12")}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3.5">
          <Eyebrow>{m.landing_features_eyebrow()}</Eyebrow>
          <SectionTitle className="max-w-[620px]">{m.landing_features_title()}</SectionTitle>
        </div>
        <p className="max-w-[380px] text-[17px] leading-normal text-muted-foreground">{m.landing_features_lead(brand)}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
        <div className={cn(cardClass, "flex flex-col gap-[18px] p-6 md:col-span-4 md:p-7")}>
          <FeatureHead icon={ZapIcon} title={m.landing_feature_srs_title()} text={m.landing_feature_srs_text()} />
          <ForgettingChart />
        </div>
        <div className={cn(cardClass, "flex flex-col gap-4 p-6 md:col-span-2 md:p-7")}>
          <IconTile icon={Clock3Icon} />
          <div className="flex flex-col gap-1">
            <h3 className="text-xl font-semibold tracking-[-0.02em]">{m.landing_feature_time_title()}</h3>
            <p className="text-[15px] leading-normal text-muted-foreground">{m.landing_feature_time_text()}</p>
          </div>
          <div className="flex-1" />
          <div className="flex flex-col gap-1.5 rounded-[14px] border bg-muted p-4">
            <span className="text-xs text-muted-foreground">{m.landing_feature_time_label()}</span>
            <span className="flex items-center justify-between gap-3">
              <span className="font-mono text-[40px] font-semibold tracking-[-0.02em]">2:09</span>
              <Gem tier={4} size={40} decorative />
            </span>
            <span className="text-[13px] text-success">{m.landing_feature_time_delta()}</span>
          </div>
        </div>
        <div className={cn(cardClass, "flex flex-col gap-[18px] p-6 md:col-span-3 md:p-7")}>
          <FeatureHead icon={LayoutGridIcon} title={m.landing_feature_modes_title()} text={m.landing_feature_modes_text()} />
          <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
            <ModeTile icon={MapPinIcon} title={m.landing_mode_map()} example={m.landing_mode_map_example()} />
            <ModeTile icon={FlagIcon} title={m.landing_mode_flag()} example={m.landing_mode_flag_example()} />
            <ModeTile icon={KeyboardIcon} title={m.landing_mode_type()} example={m.landing_mode_type_example()} />
            <ModeTile icon={ArrowDownUpIcon} title={m.landing_mode_order()} example={m.landing_mode_order_example()} />
          </div>
        </div>
        <div className={cn(cardClass, "flex flex-col gap-[18px] p-6 md:col-span-3 md:p-7")}>
          <FeatureHead icon={BarChart3Icon} title={m.landing_feature_progress_title()} text={m.landing_feature_progress_text()} />
          <Heatmap />
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[13px] text-muted-foreground">{m.landing_feature_progress_weak()}</span>
            {split(m.landing_feature_progress_weak_items()).map((item) => (
              <span key={item} className="inline-flex h-7 items-center gap-1.5 rounded-lg border bg-muted px-2.5 text-[13px]">
                <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                {item}
              </span>
            ))}
          </div>
          <div className="mt-auto grid grid-cols-3 gap-2.5">
            <Stat value={m.landing_feature_progress_streak()} label={m.landing_feature_progress_streak_label()} />
            <Stat
              value={
                <span className="inline-flex items-center gap-1.5">
                  <Gem tier={4} size={20} decorative />
                  {m.landing_feature_progress_gem()}
                </span>
              }
              label={m.landing_feature_progress_gem_label()}
            />
            <Stat value={m.landing_feature_progress_best()} label={m.landing_feature_progress_best_label()} />
          </div>
        </div>
      </div>
    </section>
  )
}

function FeatureHead({ icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3.5">
      <IconTile icon={icon} />
      <div className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold tracking-[-0.02em]">{title}</h3>
        <p className="text-[15px] leading-normal text-muted-foreground">{text}</p>
      </div>
    </div>
  )
}

function ModeTile({ icon: Icon, title, example }: { icon: LucideIcon; title: string; example: string }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border bg-muted p-3.5">
      <Icon className="size-[18px] text-brand-text" aria-hidden="true" />
      <div className="flex flex-col gap-0.5">
        <strong className="text-sm font-semibold">{title}</strong>
        <span className="text-[13px] text-muted-foreground">{example}</span>
      </div>
    </div>
  )
}

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border bg-muted px-3.5 py-3">
      <strong className="text-lg font-semibold tracking-[-0.02em]">{value}</strong>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

/** Recall without reviews (dashed) against recall with reviews after 1, 4 and 11 days. */
function ForgettingChart() {
  return (
    <svg viewBox="0 0 680 220" className="h-auto w-full" role="img" aria-label={m.landing_feature_srs_chart()}>
      {[30, 85, 140, 195].map((y) => (
        <line key={y} x1="40" x2="670" y1={y} y2={y} className="stroke-border" strokeWidth="1" />
      ))}
      <text x="0" y="34" fontSize="11" className="fill-muted-foreground-2 font-mono">
        100%
      </text>
      <text x="0" y="199" fontSize="11" className="fill-muted-foreground-2 font-mono">
        0%
      </text>
      <path d="M40 30 C 90 120, 150 160, 670 185" fill="none" className="stroke-muted-foreground-2" strokeWidth="2" strokeDasharray="5 6" />
      <path
        d="M40 30 C 70 70, 90 80, 120 88 L120 30 C 165 58, 195 64, 250 70 L250 30 C 320 48, 370 52, 430 56 L430 30 C 520 40, 600 44, 670 46"
        fill="none"
        className="stroke-primary"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {[
        [120, 1],
        [250, 4],
        [430, 11],
      ].map(([x, days]) => (
        <g key={x}>
          <circle cx={x} cy="30" r="5" className="fill-card stroke-primary" strokeWidth="2.5" />
          <text x={x} y="214" textAnchor="middle" fontSize="11" className="fill-muted-foreground font-mono">
            {m.landing_feature_srs_day({ days })}
          </text>
        </g>
      ))}
      <text x="560" y="176" fontSize="12" className="fill-muted-foreground">
        {m.landing_feature_srs_without()}
      </text>
      <text x="560" y="66" fontSize="12" className="fill-brand-text">
        {m.landing_feature_srs_with(brand)}
      </text>
    </svg>
  )
}

// Nine weeks of learning days, 0 (none) to 4 (a lot).
const HEAT = [
  3, 4, 2, 0, 4, 3, 4, 2, 1, 4, 3, 4, 4, 0, 3, 4, 2, 4, 3, 1, 4, 4, 2, 0, 3, 4, 4, 3, 1, 4, 3, 4, 2, 4, 4, 0, 3, 4, 4, 1, 3, 4, 2, 4, 4, 3, 4, 0, 3, 4, 3,
  1, 4, 4, 2, 4, 3, 4, 4, 2, 3, 4, 4,
]
const HEAT_LEVEL = ["bg-muted", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"]

function Heatmap() {
  return (
    <div className="grid grid-cols-[repeat(21,minmax(0,1fr))] gap-1" role="img" aria-label={m.landing_feature_progress_heatmap()}>
      {HEAT.map((level, index) => (
        <span key={index} className={cn("aspect-square rounded-[3px]", HEAT_LEVEL[level])} />
      ))}
    </div>
  )
}

const TOPICS = [
  {
    id: "geography",
    title: () => collectionTitle("geography"),
    count: m.landing_topic_geo_count,
    text: m.landing_topic_geo_text,
    packs: m.landing_topic_geo_packs,
    examples: m.landing_topic_geo_examples,
  },
  {
    id: "mythology",
    title: m.landing_topic_myth_title,
    count: m.landing_topic_myth_count,
    text: m.landing_topic_myth_text,
    packs: m.landing_topic_myth_packs,
    examples: m.landing_topic_myth_examples,
  },
  {
    id: "space",
    title: m.landing_topic_space_title,
    count: m.landing_topic_space_count,
    text: m.landing_topic_space_text,
    packs: m.landing_topic_space_packs,
    examples: m.landing_topic_space_examples,
  },
  {
    id: "chemistry",
    title: m.landing_topic_chem_title,
    count: m.landing_topic_chem_count,
    text: m.landing_topic_chem_text,
    packs: m.landing_topic_chem_packs,
    examples: m.landing_topic_chem_examples,
  },
]

export function Topics() {
  const [active, setActive] = useState(TOPICS[0].id)
  const topic = TOPICS.find((entry) => entry.id === active) ?? TOPICS[0]
  const soon = m.landing_topics_soon()

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
    const index = TOPICS.indexOf(topic)
    const next = TOPICS[(index + (event.key === "ArrowRight" ? 1 : TOPICS.length - 1)) % TOPICS.length]
    setActive(next.id)
    document.getElementById(`topic-tab-${next.id}`)?.focus()
  }

  return (
    <section id="topics" className="scroll-mt-16 border-y bg-sidebar">
      <div className={cn(container, sectionPad, "flex flex-col gap-10")}>
        <div className="flex flex-col items-center gap-3.5 text-center">
          <Eyebrow>{m.landing_topics_eyebrow()}</Eyebrow>
          <SectionTitle className="max-w-[700px]">{m.landing_topics_title()}</SectionTitle>
        </div>
        <div
          role="tablist"
          aria-label={m.landing_topics_tabs()}
          onKeyDown={onKeyDown}
          className="grid w-full grid-cols-2 gap-1 self-center rounded-xl border bg-muted p-1 sm:inline-flex sm:w-auto"
        >
          {TOPICS.map((entry) => {
            const Icon = collectionIcon(entry.id)
            const selected = entry.id === active
            return (
              <button
                key={entry.id}
                id={`topic-tab-${entry.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="topic-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(entry.id)}
                className={cn(
                  "inline-flex h-[38px] flex-none items-center justify-center gap-2 rounded-[9px] px-3.5 text-sm font-medium text-muted-foreground transition-colors md:px-4",
                  selected ? "bg-card text-foreground shadow-card" : "hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {collectionTitle(entry.id)}
              </button>
            )
          })}
        </div>
        <div id="topic-panel" role="tabpanel" aria-labelledby={`topic-tab-${topic.id}`} className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <div className={cn(cardClass, "flex flex-col gap-4 p-6 md:p-8")}>
            <span className="font-mono text-[13px] text-brand-text">{topic.count()}</span>
            <h3 className="text-[30px] font-semibold tracking-[-0.035em]">{topic.title()}</h3>
            <p className="text-base leading-normal text-muted-foreground">{topic.text()}</p>
            <div className="flex-1" />
            <ul className="flex flex-col border-t">
              {rows(topic.packs()).map(([label, count]) => (
                <li key={label} className="flex items-center gap-3 border-b py-[13px]">
                  <span className={cn("size-2 rounded-full", count === soon ? "bg-border-strong" : "bg-primary")} aria-hidden="true" />
                  <span className="flex-1 text-[15px]">{label}</span>
                  <span className="font-mono text-xs text-muted-foreground">{count}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className={cn(cardClass, "flex flex-col gap-3.5 p-6")}>
            <span className="text-[13px] text-muted-foreground">{m.landing_topics_examples()}</span>
            <div className="grid flex-1 grid-cols-2 gap-3">
              {rows(topic.examples()).map(([front, back, hint]) => (
                <div key={front + back} className="flex min-h-[120px] flex-col justify-between gap-[18px] rounded-[14px] border bg-muted p-4 md:p-[18px]">
                  <span className="truncate font-mono text-[28px] font-semibold tracking-[-0.02em]">{front}</span>
                  <div className="flex flex-col gap-0.5">
                    <strong className="text-[15px] font-semibold">{back}</strong>
                    <span className="text-[13px] text-muted-foreground">{hint}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const PHONE_TOPICS: [string, number][] = [
  ["geography", 64],
  ["mythology", 92],
  ["space", 38],
  ["chemistry", 10],
]

export function Mobile() {
  return (
    <section id="mobile" className={cn(container, sectionPad, "grid scroll-mt-16 grid-cols-1 items-center gap-16 lg:grid-cols-2")}>
      <div className="relative flex justify-center py-5">
        <div
          aria-hidden="true"
          className="absolute inset-x-[30px] inset-y-10 rounded-[28px] border bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[18px_18px]"
        />
        <Phone />
      </div>
      <div className="flex flex-col gap-[22px]">
        <Eyebrow>{m.landing_mobile_eyebrow()}</Eyebrow>
        <SectionTitle className="max-w-[520px]">{m.landing_mobile_title()}</SectionTitle>
        <p className="max-w-[480px] text-[17px] leading-normal text-muted-foreground">{m.landing_mobile_lead(brand)}</p>
        <ul className="flex flex-col gap-3.5 pt-1.5">
          <MobilePoint icon={SmartphoneIcon} title={m.landing_mobile_install()} text={m.landing_mobile_install_text()} />
          <MobilePoint icon={BellIcon} title={m.landing_mobile_push()} text={m.landing_mobile_push_text()} />
          <MobilePoint icon={ShieldCheckIcon} title={m.landing_mobile_account_plain()} text={mainProvider ? m.landing_mobile_account_text({ provider: mainProvider }) : m.landing_mobile_account_text_plain()} />
        </ul>
      </div>
    </section>
  )
}

function MobilePoint({ icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <li className="flex items-start gap-3.5">
      <IconTile icon={icon} size="sm" />
      <div className="flex flex-col gap-0.5">
        <strong className="text-base font-semibold">{title}</strong>
        <span className="text-sm leading-normal text-muted-foreground">{text}</span>
      </div>
    </li>
  )
}

/** A phone showing the overview: a drawing, not a screenshot, so it follows the theme. */
function Phone() {
  return (
    <div
      role="img"
      aria-label={m.landing_phone_label(brand)}
      className="relative h-[610px] w-[300px] rounded-[44px] border border-border-strong bg-background p-2.5 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.5)]"
    >
      <div className="flex h-full flex-col overflow-hidden rounded-[35px] border bg-background" aria-hidden="true">
        <div className="flex justify-between px-[22px] pt-3.5 pb-1.5 text-xs font-semibold">
          <span>9:41</span>
          <span className="h-5 w-[70px] rounded-full bg-muted" />
          <span className="font-mono">100</span>
        </div>
        <div className="flex flex-1 flex-col gap-3 px-4 py-3">
          <span className="text-[13px] text-muted-foreground">{m.landing_phone_greeting()}</span>
          <div className="flex flex-col gap-2.5 rounded-2xl border bg-card p-4">
            <span className="text-xs text-muted-foreground">{m.landing_phone_due()}</span>
            <span className="text-[40px] leading-none font-semibold tracking-[-0.04em]">34</span>
            <div className="h-1.5 rounded-full bg-muted">
              <div className="h-full w-[35%] rounded-full bg-primary" />
            </div>
            <span className="flex h-10 items-center justify-center rounded-[10px] bg-primary text-sm font-semibold text-primary-foreground">
              {m.landing_phone_continue()}
            </span>
          </div>
          {PHONE_TOPICS.map(([id, percent]) => {
            const Icon = collectionIcon(id)
            return (
              <div key={id} className="flex items-center gap-2.5 rounded-xl border bg-card p-2.5">
                <span className="inline-flex size-[30px] items-center justify-center rounded-lg border border-brand-line bg-brand-soft text-brand-text">
                  <Icon className="size-[15px]" />
                </span>
                <span className="flex-1 text-sm font-medium">{collectionTitle(id)}</span>
                <span className="font-mono text-xs text-muted-foreground">{percent} %</span>
              </div>
            )
          })}
        </div>
        <div className="flex justify-around border-t px-2 pt-2.5 pb-[18px] text-muted-foreground [&_svg]:size-5">
          <HomeIcon className="text-brand-text" />
          <LayoutGridIcon />
          <ZapIcon />
          <BarChart3Icon />
        </div>
      </div>
    </div>
  )
}

/** The first sign-in provider, which the start page names next to passkeys and email. */
const mainProvider = instance.oidcProviders[0]?.name

/** Whether learning needs an account depends on GUEST_MODE; the sign-in methods on the providers. */
function accountAnswer(): string {
  if (!instance.guestMode) return mainProvider ? m.landing_faq_account_a_required({ provider: mainProvider }) : m.landing_faq_account_a_required_plain()
  return mainProvider ? m.landing_faq_account_a({ provider: mainProvider }) : m.landing_faq_account_a_plain()
}

const FAQ: [() => string, () => string][] = [
  [(() => m.landing_faq_cost_q(brand)), (() => m.landing_faq_cost_a(brand))],
  [m.landing_faq_account_q, accountAnswer],
  [m.landing_faq_srs_q, (() => m.landing_faq_srs_a(brand))],
  [m.landing_faq_data_q, (() => m.landing_faq_data_a(brand))],
  [m.landing_faq_languages_q, m.landing_faq_languages_a],
  [m.landing_faq_app_q, (() => m.landing_faq_app_a(brand))],
]

export function Faq() {
  const [open, setOpen] = useState(1)
  return (
    <section id="faq" className="scroll-mt-16 border-t">
      <div className={cn(container, sectionPad, "grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(280px,1fr)_minmax(420px,1.6fr)] lg:gap-14")}>
        <div className="flex flex-col gap-3.5">
          <Eyebrow>{m.landing_nav_faq()}</Eyebrow>
          <SectionTitle className="max-w-[400px]">{m.landing_faq_title()}</SectionTitle>
          <p className="max-w-[320px] text-[17px] leading-normal text-muted-foreground">{instance.supportEmail ? m.landing_faq_lead({ support: instance.supportEmail }) : m.landing_faq_lead_plain()}</p>
        </div>
        <div className="flex flex-col border-t">
          {FAQ.map(([question, answer], index) => {
            const expanded = open === index
            return (
              <div key={index} className="border-b">
                <h3>
                  <button
                    type="button"
                    id={`faq-q-${index}`}
                    aria-expanded={expanded}
                    aria-controls={`faq-a-${index}`}
                    onClick={() => setOpen(expanded ? -1 : index)}
                    className="flex w-full cursor-pointer items-center gap-4 py-5 text-left"
                  >
                    <span className="flex-1 text-[17px] font-medium">{question()}</span>
                    <span
                      className={cn(
                        "inline-flex size-7 flex-none items-center justify-center rounded-lg border border-border-strong transition-transform duration-200",
                        expanded ? "rotate-45 text-brand-text" : "text-muted-foreground",
                      )}
                    >
                      <PlusIcon className="size-4" aria-hidden="true" />
                    </span>
                  </button>
                </h3>
                <div id={`faq-a-${index}`} role="region" aria-labelledby={`faq-q-${index}`} hidden={!expanded}>
                  <p className="pr-11 pb-5 text-[15px] leading-relaxed text-muted-foreground">{answer()}</p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export function FinalCta() {
  return (
    <section className={cn(container, "pb-20 md:pb-[104px]")}>
      <div className={cn("relative overflow-hidden rounded-3xl border bg-card px-6 py-16 text-center shadow-card md:px-8 md:py-[72px]")}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[20px_20px]"
        />
        <div className="relative flex flex-col items-center gap-5">
          <IconTile icon={ZapIcon} size="lg" />
          <h2 className="max-w-[780px] text-[36px] leading-[1.05] font-semibold tracking-[-0.045em] md:text-5xl">{m.landing_cta_title()}</h2>
          <p className="max-w-[460px] text-[17px] leading-normal text-muted-foreground">{m.landing_cta_lead()}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <StartButton />
            <Button nativeButton={false} render={<Link to="/login" />} variant="outline" className="h-[46px] rounded-[10px] bg-card px-5 text-[15px]">
              {mainProvider ? m.landing_cta_provider({ provider: mainProvider }) : m.landing_cta_sign_in()}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function StartButton({ className }: { className?: string }) {
  return (
    <Button
      nativeButton={false}
      render={<Link to="/login" search={{ tab: "register" }} />}
      className={cn("h-[46px] gap-2 rounded-[10px] px-5 text-[15px] font-semibold", className)}
    >
      {m.landing_start_free()}
      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </Button>
  )
}

export function Footer() {
  const servicesTitle = instanceText(instance.servicesName) ?? m.landing_footer_links()
  const note = instanceNote()
  return (
    <footer className="border-t bg-sidebar">
      <div className={cn(container, "flex flex-col gap-10 pt-14 pb-8")}>
        <div className="grid grid-cols-2 gap-8 md:grid-cols-[2fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <span className="inline-flex items-center gap-2.5 font-semibold tracking-[-0.02em]">
              <LogoMark />
              {instance.name}
            </span>
            <span className="max-w-[280px] text-sm leading-normal text-muted-foreground">{m.landing_footer_tagline()}</span>
          </div>
          <nav aria-label={m.landing_footer_product()} className="flex flex-col gap-2.5 text-sm">
            <strong className="font-semibold">{m.landing_footer_product()}</strong>
            <a href="#features" className="text-muted-foreground hover:text-foreground">
              {m.landing_nav_features()}
            </a>
            <a href="#topics" className="text-muted-foreground hover:text-foreground">
              {m.landing_nav_topics()}
            </a>
            <a href="#mobile" className="text-muted-foreground hover:text-foreground">
              {m.landing_nav_mobile()}
            </a>
            <a href="#open-source" className="text-muted-foreground hover:text-foreground">
              {m.landing_nav_open_source()}
            </a>
            <a href="#faq" className="text-muted-foreground hover:text-foreground">
              {m.landing_nav_faq()}
            </a>
          </nav>
          {instance.servicesLinks.length > 0 && (
            <nav aria-label={servicesTitle} className="flex flex-col gap-2.5 text-sm">
              <strong className="font-semibold">{servicesTitle}</strong>
              {instance.servicesLinks.map((link) => (
                <a key={link.url} href={link.url} className="text-muted-foreground hover:text-foreground">
                  {instanceText(link.label)}
                </a>
              ))}
            </nav>
          )}
        </div>
        <div className="flex flex-wrap justify-between gap-3 border-t pt-5 text-[13px] text-muted-foreground">
          {note && <span>{note}</span>}
          <InstanceLinks />
          <span className="font-mono">{window.location.host}</span>
        </div>
      </div>
    </footer>
  )
}
