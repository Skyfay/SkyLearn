// The one look of every mail: the instance's logo and name above a card, a quiet footer below.
// Mail clients understand little: tables for layout, inline styles, no SVG (Gmail and Outlook drop
// it), web fonts only where they load. Light colours are inline; a <style> block switches to dark
// where the client follows prefers-color-scheme (Apple Mail, iOS, newer Outlook); Gmail recolours
// on its own. Every mail also carries a plain-text version, built from the same blocks.

import { ACCENT_DARK, isAccentId, type Instance } from "@shared/instance"

/** What a template knows about the instance it writes for. */
export interface MailBrand {
  /** The instance's name (APP_NAME). */
  app: string
  /** Origin of the app, such as https://skylearn.app. */
  appUrl: string
  /** Square PNG or JPEG for the header; null shows the name alone. */
  logoUrl: string | null
  accent: Instance["accent"]
  accentForeground: string | null
  /** Address for questions (MAIL_REPLY_TO); null leaves the line out. */
  support: string | null
  /** The privacy policy, if the instance has one. */
  privacyUrl: string | null
}

export interface Step {
  title: string
  text: string
}

export interface Row {
  label: string
  value: string
  mono?: boolean
}

export type Block =
  | { kind: "text"; text: string; strong?: string; tone?: "body" | "muted" }
  | { kind: "code"; code: string }
  | { kind: "note"; text: string }
  | { kind: "divider" }
  | { kind: "rows"; rows: Row[]; note?: string }
  | { kind: "button"; label: string; url: string }
  | { kind: "alert"; title: string; lead: string; steps: Step[]; button: { label: string; url: string }; note: string }

export interface MailContent {
  locale: string
  /** Shown in the inbox list after the subject; not visible in the mail itself. */
  preheader: string
  title: string
  intro: string
  blocks: Block[]
  /** Small print at the end of the card. */
  closing?: string
  /** Footer texts, already translated: the tagline, the support line ("… {support}") and the privacy link's label. */
  footer: { tagline: string; questions: string; privacy: string }
}

const FONT = "Geist, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const MONO = "'Geist Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace"

const LIGHT = { page: "#f4f4f5", card: "#ffffff", line: "#e4e4e7", text: "#18181b", body: "#52525b", muted: "#71717a", rows: "#fafafa" }
const DARK = { page: "#09090b", card: "#18181b", line: "#27272a", text: "#fafafa", body: "#a1a1aa", muted: "#a1a1aa", rows: "#1f1f23" }
const ALERT = {
  light: { bg: "#fef2f2", line: "#fecaca", title: "#b91c1c", text: "#3f3f46", strong: "#18181b", badge: "#b91c1c", badgeText: "#ffffff" },
  dark: { bg: "#2a1215", line: "#5b2125", title: "#fca5a5", text: "#e4e4e7", strong: "#fafafa", badge: "#fca5a5", badgeText: "#2a1215" },
}

/** The accent behind white text, and the tints derived from it for the code box and links. */
export function accentColors(brand: Pick<MailBrand, "accent" | "accentForeground">) {
  const base = isAccentId(brand.accent) ? ACCENT_DARK[brand.accent] : brand.accent
  // A light accent (one that carries dark text) needs darker tints to stay readable on white.
  const pale = !!brand.accentForeground && brand.accentForeground !== "#ffffff"
  return {
    base,
    foreground: brand.accentForeground ?? "#ffffff",
    light: { soft: mix(base, "#ffffff", 0.1), line: mix(base, "#ffffff", 0.2), strong: mix(base, "#000000", pale ? 0.45 : 0.68), link: mix(base, "#000000", pale ? 0.55 : 0.85) },
    dark: { soft: mix(base, DARK.card, 0.15), line: mix(base, DARK.card, 0.45), strong: mix(base, "#ffffff", 0.35), link: mix(base, "#ffffff", 0.55) },
  }
}

/** `amount` of colour `a` over colour `b` (both #rrggbb). */
export function mix(a: string, b: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(a, i) * amount + channel(b, i) * (1 - amount)).toString(16).padStart(2, "0"))
    .join("")}`
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}

/** A translated text with one placeholder, escaped, the placeholder replaced by a link. */
function textWithLink(text: string, placeholder: string, link: string): string {
  return text.split(placeholder).map(escapeHtml).join(link)
}

export const SUPPORT_PLACEHOLDER = "\u0000support\u0000"

export function renderMail(content: MailContent, brand: MailBrand): { html: string; text: string } {
  return { html: renderHtml(content, brand), text: renderText(content, brand) }
}

function renderText(content: MailContent, brand: MailBrand): string {
  const lines: string[] = [content.title, "", content.intro]
  for (const block of content.blocks) {
    lines.push("")
    switch (block.kind) {
      case "text":
        lines.push(block.strong ? `${block.strong} ${block.text}` : block.text)
        break
      case "code":
        lines.push(block.code)
        break
      case "note":
        lines.push(block.text)
        break
      case "divider":
        lines.push("—")
        break
      case "rows": {
        const width = Math.max(...block.rows.map((row) => row.label.length))
        lines.push(...block.rows.map((row) => `${row.label.padEnd(width)}  ${row.value}`))
        if (block.note) lines.push(block.note)
        break
      }
      case "button":
        lines.push(`${block.label}: ${block.url}`)
        break
      case "alert":
        lines.push(block.title, block.lead)
        block.steps.forEach((step, i) => lines.push(`${i + 1}. ${step.title}: ${step.text}`))
        lines.push(`${block.button.label}: ${block.button.url}`, block.note)
        break
    }
  }
  if (content.closing) lines.push("", content.closing)
  lines.push("", "—", `${brand.app} · ${content.footer.tagline}`)
  if (brand.support) lines.push(content.footer.questions.replace(SUPPORT_PLACEHOLDER, brand.support))
  if (brand.privacyUrl) lines.push(`${content.footer.privacy}: ${brand.privacyUrl}`)
  return lines.join("\n")
}

function renderHtml(content: MailContent, brand: MailBrand): string {
  const accent = accentColors(brand)
  const e = escapeHtml
  const p = (style: string, html: string, cls = "") => `<p${cls ? ` class="${cls}"` : ""} style="${style}">${html}</p>`
  const button = (label: string, url: string, top: number) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:${top}px"><tr><td style="background:${accent.base};border-radius:9px"><a href="${e(url)}" style="display:inline-block;padding:12px 20px;font-family:${FONT};font-size:14px;font-weight:600;color:${accent.foreground};text-decoration:none">${e(label)}</a></td></tr></table>`

  const blocks = content.blocks.map((block) => {
    switch (block.kind) {
      case "text":
        return block.strong
          ? p(`margin:22px 0 0;font-size:15px;line-height:1.6;color:${LIGHT.text}`, `<b style="font-weight:600">${e(block.strong)}</b> <span class="sl-body" style="color:${LIGHT.body}">${e(block.text)}</span>`, "sl-text")
          : p(`margin:20px 0 0;font-size:${block.tone === "muted" ? 13 : 15}px;line-height:1.6;color:${LIGHT.body}`, e(block.text), "sl-body")
      case "code":
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin-top:24px"><tr><td align="center" class="sl-code" style="background:${accent.light.soft};border:1px solid ${accent.light.line};border-radius:10px;padding:22px 12px;font-family:${MONO};font-size:36px;font-weight:600;letter-spacing:12px;color:${accent.light.strong}">${e(block.code)}</td></tr></table>`
      case "note":
        return p(`margin:14px 0 0;font-size:13px;line-height:1.5;color:${LIGHT.muted}`, e(block.text), "sl-muted")
      case "divider":
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="sl-line" style="padding:28px 0 0;border-bottom:1px solid ${LIGHT.line};font-size:0;line-height:0">&nbsp;</td></tr></table>`
      case "rows": {
        const rows = block.rows
          .map((row, i) => {
            const border = i ? `border-top:1px solid ${LIGHT.line};` : ""
            const value = row.mono ? `<span style="font-family:${MONO};font-size:13px">${e(row.value)}</span>` : e(row.value)
            return `<tr><td class="sl-muted sl-line" style="${border}padding:10px 14px;width:140px;font-size:13px;color:${LIGHT.muted};vertical-align:top">${e(row.label)}</td><td class="sl-text sl-line" style="${border}padding:10px 14px;font-size:14px;font-weight:500;color:${LIGHT.text};vertical-align:top">${value}</td></tr>`
          })
          .join("")
        const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="sl-rows" style="border-collapse:separate;border:1px solid ${LIGHT.line};border-radius:10px;background:${LIGHT.rows};margin-top:22px">${rows}</table>`
        return table + (block.note ? p(`margin:10px 0 0;font-size:12px;line-height:1.5;color:${LIGHT.muted}`, e(block.note), "sl-muted") : "")
      }
      case "button":
        return button(block.label, block.url, 24)
      case "alert": {
        const a = ALERT.light
        const steps = block.steps
          .map(
            (step, i) =>
              `<tr><td style="vertical-align:top;padding:10px 12px 0 0;width:24px"><div class="sl-badge" style="width:22px;height:22px;border-radius:11px;background:${a.badge};color:${a.badgeText};font-size:12px;font-weight:700;line-height:22px;text-align:center">${i + 1}</div></td><td class="sl-alert-text" style="vertical-align:top;padding:10px 0 0;font-size:14px;line-height:1.5;color:${a.text}"><b class="sl-alert-strong" style="font-weight:600;color:${a.strong}">${e(step.title)}</b><br>${e(step.text)}</td></tr>`,
          )
          .join("")
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin-top:22px"><tr><td class="sl-alert" style="background:${a.bg};border:1px solid ${a.line};border-radius:10px;padding:20px 22px;font-family:${FONT}">
<div class="sl-alert-title" style="font-size:16px;font-weight:600;color:${a.title}">${e(block.title)}</div>
<div class="sl-alert-text" style="margin-top:4px;font-size:14px;line-height:1.5;color:${a.text}">${e(block.lead)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${steps}</table>
${button(block.button.label, block.button.url, 18)}
<div class="sl-muted" style="margin-top:10px;font-size:12px;line-height:1.5;color:${LIGHT.muted}">${e(block.note)}</div>
</td></tr></table>`
      }
    }
  })

  const logo = brand.logoUrl
    ? `<td style="vertical-align:middle;padding-right:10px"><img src="${e(brand.logoUrl)}" width="30" height="30" alt="" style="display:block;border:0;outline:none;width:30px;height:30px"></td>`
    : ""
  const link = (href: string, label: string) => `<a href="${e(href)}" class="sl-link" style="color:${accent.light.link};text-decoration:underline">${e(label)}</a>`
  const footer = [
    e(`${brand.app} · ${content.footer.tagline}`),
    [
      brand.support ? textWithLink(content.footer.questions, SUPPORT_PLACEHOLDER, link(`mailto:${brand.support}`, brand.support)) : "",
      brand.privacyUrl ? link(brand.privacyUrl, content.footer.privacy) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  ]
    .filter(Boolean)
    .join("<br>")

  const dark = ALERT.dark
  const style = `:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){
.sl-page{background:${DARK.page}!important}
.sl-card{background:${DARK.card}!important;border-color:${DARK.line}!important}
.sl-text,.sl-name{color:${DARK.text}!important}
.sl-body{color:${DARK.body}!important}
.sl-muted{color:${DARK.muted}!important}
.sl-line{border-color:${DARK.line}!important}
.sl-rows{background:${DARK.rows}!important;border-color:${DARK.line}!important}
.sl-code{background:${accent.dark.soft}!important;border-color:${accent.dark.line}!important;color:${accent.dark.strong}!important}
.sl-link{color:${accent.dark.link}!important}
.sl-alert{background:${dark.bg}!important;border-color:${dark.line}!important}
.sl-alert-title{color:${dark.title}!important}
.sl-alert-text{color:${dark.text}!important}
.sl-alert-strong{color:${dark.strong}!important}
.sl-badge{background:${dark.badge}!important;color:${dark.badgeText}!important}
}
@media only screen and (max-width:600px){.sl-outer{width:100%!important}.sl-card{padding:28px 22px!important}}`

  return `<!DOCTYPE html>
<html lang="${e(content.locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${e(content.title)}</title>
<style>${style}</style>
</head>
<body class="sl-page" style="margin:0;padding:0;background:${LIGHT.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="sl-page" style="border-collapse:collapse;background:${LIGHT.page}"><tr><td align="center" style="padding:32px 16px 36px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" class="sl-outer" style="border-collapse:separate;width:560px;max-width:560px">
<tr><td style="padding:0 4px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${logo}<td class="sl-name" style="vertical-align:middle;font-family:${FONT};font-size:17px;font-weight:600;letter-spacing:-0.02em;color:${LIGHT.text}">${e(brand.app)}</td></tr></table></td></tr>
<tr><td class="sl-card" style="background:${LIGHT.card};border:1px solid ${LIGHT.line};border-radius:12px;padding:36px 40px;font-family:${FONT};color:${LIGHT.text}">
<h1 class="sl-text" style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-0.02em;color:${LIGHT.text}">${e(content.title)}</h1>
${p(`margin:0;font-size:15px;line-height:1.6;color:${LIGHT.body}`, e(content.intro), "sl-body")}
${blocks.join("\n")}
${content.closing ? p(`margin:22px 0 0;font-size:12px;line-height:1.6;color:${LIGHT.muted}`, e(content.closing), "sl-muted") : ""}
</td></tr>
<tr><td class="sl-muted" style="padding:22px 4px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${LIGHT.muted}">${footer}</td></tr>
</table>
</td></tr></table>
</body>
</html>`
}
