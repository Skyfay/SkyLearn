import type { ReactNode } from "react"
import { ArrowUpRightIcon, BookOpenIcon, CodeXmlIcon, LanguagesIcon, MessageSquareTextIcon, PackageIcon, ScaleIcon, ServerIcon, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { DOCS, LICENSE, SOURCE_CODE } from "@shared/open-source"

// The "Open source & self-hosting" section of the landing page: source code, running your own
// instance, contributing learning packs and translations, issues and the licence. Links appear once
// they are switched on in src/shared/open-source.ts; until then the cards say "soon". Without the
// documentation site, the cards link to the same guides in the repository.

export function OpenSource() {
  const docs = DOCS.available ? DOCS.url : null
  const source = SOURCE_CODE.public ? SOURCE_CODE.url : null
  const inRepo = (path: string) => (source ? `${source}/${path}` : null)
  const selfHosting = docs ? docs + DOCS.selfHostingPath : inRepo("tree/main/docs/self-hosting")
  const contentFormat = inRepo("blob/main/content/README.md")
  return (
    <section id="open-source" className="scroll-mt-16 border-t">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-12 px-5 py-20 md:px-6 md:py-[104px]">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-3.5">
            <span className="font-mono text-xs tracking-[0.08em] text-brand-text uppercase">{m.landing_oss_eyebrow()}</span>
            <h2 className="max-w-[620px] text-[34px] leading-[1.05] font-semibold tracking-[-0.04em] md:text-[44px]">{m.landing_oss_title()}</h2>
          </div>
          <p className="max-w-[420px] text-[17px] leading-normal text-muted-foreground">{source ? m.landing_oss_lead_public() : m.landing_oss_lead()}</p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <OssCard icon={CodeXmlIcon} title={m.landing_oss_source_title()} text={m.landing_oss_source_text()} link={source} linkLabel={m.landing_oss_source_link()}>
            {source && (
              <code className="block truncate rounded-xl border bg-muted px-3.5 py-3 font-mono text-[13px] text-muted-foreground">
                git clone {source}
              </code>
            )}
          </OssCard>
          <OssCard icon={ServerIcon} title={m.landing_oss_host_title()} text={m.landing_oss_host_text()} link={selfHosting} linkLabel={m.landing_oss_host_link()}>
            <ul className="flex flex-wrap gap-2">
              {[m.landing_oss_host_tag_workers(), m.landing_oss_host_tag_d1(), m.landing_oss_host_tag_docker()].map((tag) => (
                <li key={tag} className="inline-flex h-7 items-center rounded-lg border bg-muted px-2.5 text-[13px]">
                  {tag}
                </li>
              ))}
            </ul>
          </OssCard>
          <OssCard icon={PackageIcon} title={m.landing_oss_packs_title()} text={m.landing_oss_packs_text()} link={contentFormat} linkLabel={m.landing_oss_packs_link()}>
            <code className="block overflow-x-auto rounded-xl border bg-muted px-3.5 py-3 font-mono text-[13px] leading-relaxed whitespace-nowrap text-muted-foreground">
              content/datasets/greek-gods/
              <br />
              content/packs/greek-major-gods.json
            </code>
          </OssCard>
          <OssCard
            icon={LanguagesIcon}
            title={m.landing_oss_translate_title()}
            text={m.landing_oss_translate_text()}
            link={inRepo("tree/main/messages")}
            linkLabel={m.landing_oss_translate_link()}
          >
            <code className="block overflow-x-auto rounded-xl border bg-muted px-3.5 py-3 font-mono text-[13px] leading-relaxed whitespace-nowrap text-muted-foreground">
              messages/en.json
              <br />
              messages/de.json
            </code>
          </OssCard>
          <OssCard
            icon={MessageSquareTextIcon}
            title={m.landing_oss_issues_title()}
            text={m.landing_oss_issues_text()}
            link={inRepo("issues/new/choose")}
            linkLabel={m.landing_oss_issues_link()}
          />
          <OssCard
            icon={ScaleIcon}
            title={m.landing_oss_license_title()}
            text={LICENSE ? m.landing_oss_license_text({ license: LICENSE }) : m.landing_oss_license_pending()}
            link={LICENSE ? inRepo("blob/main/LICENSE") : null}
            linkLabel={m.landing_oss_license_link()}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-[20px] border bg-card px-6 py-5 shadow-card">
          <BookOpenIcon className="size-5 text-brand-text" aria-hidden="true" />
          <p className="flex-1 text-[15px] text-muted-foreground">{docs ? m.landing_oss_docs_ready() : m.landing_oss_docs_soon()}</p>
          {docs && <ExternalLink href={docs}>{m.landing_oss_docs_link()}</ExternalLink>}
        </div>
      </div>
    </section>
  )
}

function OssCard({
  icon: Icon,
  title,
  text,
  link,
  linkLabel,
  children,
}: {
  icon: LucideIcon
  title: string
  text: string
  link: string | null
  linkLabel: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 rounded-[20px] border bg-card p-6 shadow-card md:p-7">
      <div className="flex items-start gap-3.5">
        <span className="inline-flex size-10 flex-none items-center justify-center rounded-[11px] border border-brand-line bg-brand-soft text-brand-text">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1">
          <h3 className="text-xl font-semibold tracking-[-0.02em]">{title}</h3>
          <p className="text-[15px] leading-normal text-muted-foreground">{text}</p>
        </div>
      </div>
      {children}
      <div className="mt-auto pt-1">
        {link ? (
          <ExternalLink href={link}>{linkLabel}</ExternalLink>
        ) : (
          <span className="inline-flex h-7 items-center rounded-full border border-border-strong px-2.5 font-mono text-xs text-muted-foreground">
            {m.landing_topics_soon()}
          </span>
        )}
      </div>
    </div>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={cn("inline-flex items-center gap-1 text-sm font-medium text-brand-text hover:underline")}>
      {children}
      <ArrowUpRightIcon className="size-4" aria-hidden="true" />
    </a>
  )
}
