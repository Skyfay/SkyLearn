import type { CSSProperties, ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { HeartIcon } from "lucide-react"
import type { LegalKind } from "@shared/legal"
import { APP_VERSION } from "@shared/build-info"
import { DOCS, SOURCE_CODE } from "@shared/open-source"
import { GitHubMark, instanceNote, useLegalLinks } from "@/components/layout/instance-links"
import { LogoMark } from "@/components/layout/logo"
import { instance, instanceText } from "@/lib/instance"
import { m } from "@/paraglide/messages.js"

// The start page footer: the instance's name with the tagline and FOOTER_NOTE, then the link
// columns "Product" (sections of the page), "More" (source code, documentation, SPONSOR_URL), the
// operator's own FOOTER_COLUMNS and "Legal" (privacy policy and imprint, where the instance has
// them). Columns without links are left out. The bottom row holds the copyright, the version of
// SkyLearn the instance runs (linked to the changelog) and the operator (OPERATOR_NAME).

interface FooterLink {
  key: string
  label: string
  /** "#section" or an absolute URL; a route of the app goes in `route` instead. */
  href?: string
  route?: `/${LegalKind}`
  icon?: ReactNode
}

interface Column {
  key: string
  title: string
  links: FooterLink[]
}

export function Footer() {
  const legal = useLegalLinks()
  const note = instanceNote()

  const more: FooterLink[] = []
  if (SOURCE_CODE.public) more.push({ key: "source", label: m.source_code(), href: SOURCE_CODE.url, icon: <GitHubMark className="size-4" /> })
  if (DOCS.available) more.push({ key: "docs", label: m.landing_oss_docs_link(), href: DOCS.url })
  if (instance.sponsorUrl) {
    more.push({ key: "sponsor", label: m.landing_footer_sponsor(), href: instance.sponsorUrl, icon: <HeartIcon className="size-4 text-destructive" aria-hidden="true" /> })
  }

  const columns: Column[] = [
    {
      key: "product",
      title: m.landing_footer_product(),
      links: [
        { key: "features", label: m.landing_nav_features(), href: "#features" },
        { key: "topics", label: m.landing_nav_topics(), href: "#topics" },
        { key: "mobile", label: m.landing_nav_mobile(), href: "#mobile" },
        { key: "open-source", label: m.landing_nav_open_source(), href: "#open-source" },
        { key: "faq", label: m.landing_nav_faq(), href: "#faq" },
      ],
    },
    { key: "more", title: m.landing_footer_more(), links: more },
    ...instance.footerColumns.map((column, index) => ({
      key: `custom-${index}`,
      title: instanceText(column.title),
      links: column.links.map((link) => ({ key: link.url, label: instanceText(link.label), href: link.url })),
    })),
    {
      key: "legal",
      title: m.landing_footer_legal(),
      links: legal.map(({ kind, href, title }) =>
        "external" in href ? { key: kind, label: title, href: href.external } : { key: kind, label: title, route: href.route },
      ),
    },
  ].filter((column) => column.links.length > 0)

  // From lg on, the name and every column share one row; the name column is the widest.
  const grid = { "--footer-grid": `minmax(0,1.7fr) repeat(${columns.length}, minmax(0,1fr))` } as CSSProperties

  return (
    <footer className="border-t bg-sidebar" data-testid="landing-footer">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-5 pt-14 pb-8 md:px-6">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-[var(--footer-grid)]" style={grid}>
          <div className="col-span-full flex flex-col gap-3 lg:col-span-1 lg:pr-6">
            <span className="inline-flex items-center gap-2.5 font-semibold tracking-[-0.02em]">
              <LogoMark />
              {instance.name}
            </span>
            <span className="max-w-[320px] text-sm leading-normal text-muted-foreground">{m.landing_footer_tagline()}</span>
            {note && <span className="text-sm text-muted-foreground-2">{note}</span>}
          </div>
          {columns.map((column) => (
            <nav key={column.key} aria-label={column.title} className="flex min-w-0 flex-col gap-2.5 text-sm" data-footer-column={column.key}>
              <strong className="font-semibold">{column.title}</strong>
              {column.links.map((link) => (
                <FooterAnchor key={link.key} link={link} />
              ))}
            </nav>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-[13px] text-muted-foreground sm:grid sm:grid-cols-3">
          <span>{m.landing_footer_copyright({ year: String(new Date().getFullYear()), app: instance.name })}</span>
          <span className="sm:justify-self-center">
            <VersionLink />
          </span>
          {instance.operator ? (
            <span className="sm:justify-self-end" data-testid="footer-operator">
              {m.landing_footer_operator()}{" "}
              {instance.operator.url ? (
                <a href={instance.operator.url} target="_blank" rel="noreferrer" className="text-foreground/80 hover:text-foreground">
                  {instance.operator.name}
                </a>
              ) : (
                instance.operator.name
              )}
            </span>
          ) : (
            <span className="font-mono sm:justify-self-end">{window.location.host}</span>
          )}
        </div>
      </div>
    </footer>
  )
}

/** The version of SkyLearn this build is, linked to the changelog where there is one to read. */
function VersionLink() {
  const label = m.landing_footer_version({ version: APP_VERSION })
  const href = DOCS.available ? `${DOCS.url}/changelog` : SOURCE_CODE.public ? `${SOURCE_CODE.url}/releases` : null
  if (!href) return <span className="font-mono">{label}</span>
  return (
    <a href={href} target="_blank" rel="noreferrer" className="font-mono hover:text-foreground" data-testid="footer-version">
      {label}
    </a>
  )
}

function FooterAnchor({ link }: { link: FooterLink }) {
  const className = "inline-flex items-center gap-2 break-words text-muted-foreground hover:text-foreground"
  const content = (
    <>
      {link.icon}
      {link.label}
    </>
  )
  if (link.route) {
    return (
      <Link to={link.href} className={className}>
        {content}
      </Link>
    )
  }
  const external = /^https?:\/\//.test(link.href ?? "")
  return (
    <a href={link.href} className={className} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {content}
    </a>
  )
}
