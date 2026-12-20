import type { ReactNode } from "react"
import { ArrowUpRightIcon, CodeXmlIcon, LanguagesIcon, MessageSquareTextIcon, PackageIcon, ScaleIcon, ServerIcon, type LucideIcon } from "lucide-react"
import { GitHubMark } from "@/components/layout/instance-links"
import { Button } from "@/components/ui/button"
import { m } from "@/paraglide/messages.js"
import { DOCS, LICENSE, SOURCE_CODE } from "@shared/open-source"
import { split } from "./text"

// The "Open source & self-hosting" section of the landing page: six cards (source code, running
// your own instance, learning packs, translations, issues, licence), each with a short sample, and
// the stack the app runs on. Links into the repository appear once it is public
// (SOURCE_CODE.public), links into the documentation once it is online (DOCS.available).

export function OpenSource() {
  const docs = DOCS.available ? DOCS.url : null
  const source = SOURCE_CODE.public ? SOURCE_CODE.url : null
  const inRepo = (path: string) => (source ? `${source}/${path}` : null)
  const selfHosting = docs ? docs + DOCS.selfHostingPath : inRepo("tree/main/docs/self-hosting")
  const cloneUrl = SOURCE_CODE.url.replace(/^https:\/\//, "")

  return (
    <section id="open-source" className="scroll-mt-16 border-t">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-12 px-5 py-20 md:px-6 md:py-[104px]">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-3.5">
            <span className="font-mono text-xs tracking-[0.08em] text-brand-text uppercase">{m.landing_oss_eyebrow()}</span>
            <h2 className="max-w-[620px] text-[34px] leading-[1.05] font-semibold tracking-[-0.04em] md:text-[44px]">{m.landing_oss_title()}</h2>
          </div>
          <div className="flex max-w-[420px] flex-col gap-[18px]">
            <p className="text-[17px] leading-normal text-muted-foreground">{source ? m.landing_oss_lead_public() : m.landing_oss_lead()}</p>
            {(source || docs) && (
              <div className="flex flex-wrap gap-2.5">
                {source && (
                  <Button nativeButton={false} render={<a href={source} target="_blank" rel="noreferrer" />} className="h-11 gap-2 rounded-[10px] px-[18px] text-[15px] font-semibold">
                    <GitHubMark className="size-4" />
                    {m.landing_oss_source_link()}
                  </Button>
                )}
                {docs && (
                  <Button nativeButton={false} render={<a href={docs} target="_blank" rel="noreferrer" />} variant="outline" className="h-11 rounded-[10px] bg-card px-[18px] text-[15px]">
                    {m.landing_oss_docs_link()}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <OssCard icon={CodeXmlIcon} title={m.landing_oss_source_title()} text={m.landing_oss_source_text()} sample={`git clone ${cloneUrl}`} link={source} linkLabel={m.landing_oss_source_link()} />
          <OssCard icon={ServerIcon} title={m.landing_oss_host_title()} text={m.landing_oss_host_text()} sample="docker compose up -d" link={selfHosting} linkLabel={m.landing_oss_host_link()} />
          <OssCard
            icon={PackageIcon}
            title={m.landing_oss_packs_title()}
            text={m.landing_oss_packs_text()}
            sample={"content/datasets/greek-gods/\ncontent/packs/greek-major-gods.json"}
            link={inRepo("blob/main/content/README.md")}
            linkLabel={m.landing_oss_packs_link()}
          />
          <OssCard
            icon={LanguagesIcon}
            title={m.landing_oss_translate_title()}
            text={m.landing_oss_translate_text()}
            sample={"messages/en.json\nmessages/de.json"}
            link={inRepo("tree/main/messages")}
            linkLabel={m.landing_oss_translate_link()}
          />
          <OssCard
            icon={MessageSquareTextIcon}
            title={m.landing_oss_issues_title()}
            text={m.landing_oss_issues_text()}
            sample={m.landing_oss_issues_kinds()}
            link={inRepo("issues/new/choose")}
            linkLabel={m.landing_oss_issues_link()}
          />
          {LICENSE && (
            <OssCard
              icon={ScaleIcon}
              title={m.landing_oss_license_title()}
              text={m.landing_oss_license_text({ license: LICENSE })}
              sample={LICENSE}
              link={inRepo("blob/main/LICENSE")}
              linkLabel={m.landing_oss_license_link()}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] border bg-card px-6 py-5 shadow-card" data-testid="landing-stack">
          <span className="font-mono text-xs tracking-[0.08em] text-muted-foreground uppercase">{m.landing_oss_stack()}</span>
          <ul className="flex flex-1 flex-wrap gap-2">
            {split(m.landing_oss_stack_items()).map((item) => (
              <li key={item} className="inline-flex h-7 items-center rounded-lg border bg-muted px-2.5 text-[13px]">
                {item}
              </li>
            ))}
          </ul>
          {LICENSE && <span className="text-sm text-muted-foreground">{LICENSE}</span>}
        </div>
      </div>
    </section>
  )
}

function OssCard({ icon: Icon, title, text, sample, link, linkLabel }: { icon: LucideIcon; title: string; text: string; sample: string; link: string | null; linkLabel: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-[20px] border bg-card p-6 shadow-card md:p-7">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 flex-none items-center justify-center rounded-[11px] border border-brand-line bg-brand-soft text-brand-text">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h3 className="text-xl font-semibold tracking-[-0.02em]">{title}</h3>
      </div>
      <p className="text-[15px] leading-normal text-muted-foreground">{text}</p>
      <code className="block overflow-x-auto rounded-xl border bg-muted px-3.5 py-3 font-mono text-[12.5px] leading-relaxed whitespace-pre text-muted-foreground">{sample}</code>
      {link && (
        <div className="mt-auto pt-1">
          <ExternalLink href={link}>{linkLabel}</ExternalLink>
        </div>
      )}
    </div>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-brand-text hover:underline">
      {children}
      <ArrowUpRightIcon className="size-4" aria-hidden="true" />
    </a>
  )
}
