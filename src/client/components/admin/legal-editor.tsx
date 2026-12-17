import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ALL_LOCALES, LEGAL_KINDS, LEGAL_MAX_CHARS, LEGAL_URL_MAX_CHARS, legalUrl, type LegalKind } from "@shared/legal"
import { LANGUAGE_NAMES } from "@/components/layout/language-switch"
import { LegalMarkdown } from "@/components/legal/markdown"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { instance } from "@/lib/instance"
import { adminLegalQuery, saveLegalLink, saveLegalPage } from "@/lib/legal"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale, locales } from "@/paraglide/runtime.js"

const title: Record<LegalKind, () => string> = { privacy: m.legal_privacy, imprint: m.legal_imprint }
const externalUrl: Record<LegalKind, string | null> = { privacy: instance.privacyUrl, imprint: instance.imprintUrl }

const tab = "h-8 cursor-pointer rounded-[8px] px-3 text-[13px] font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-card"

type Mode = "text" | "link"
const modeTitle: Record<Mode, () => string> = { text: m.admin_legal_mode_text, link: m.admin_legal_mode_link }

/**
 * The admin's editor for the privacy policy and imprint. Each page is either a link elsewhere or
 * Markdown: one text for every language and/or one per language, which goes first.
 */
export function LegalEditor() {
  const { data } = useQuery(adminLegalQuery)
  const [kind, setKind] = useState<LegalKind>("privacy")
  const link = data?.links.find((entry) => entry.kind === kind)?.url ?? null
  // The mode starts as what is saved; switching it only changes the form until something is saved.
  const [modes, setModes] = useState<Partial<Record<LegalKind, Mode>>>({})
  const mode: Mode = modes[kind] ?? (link ? "link" : "text")
  // Keep the mode once shown, so removing the link leaves the link form (and its message) in place.
  useEffect(() => {
    if (data && !modes[kind]) setModes((old) => ({ ...old, [kind]: mode }))
  }, [data, kind, mode, modes])

  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card" data-testid="admin-legal">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-[10px] border bg-background p-1">
          {LEGAL_KINDS.map((id) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} className={tab}>
              {title[id]()}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] text-muted-foreground">{m.admin_legal_mode()}</span>
          <div className="flex gap-1 rounded-[10px] border bg-background p-1">
            {(["text", "link"] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => setModes((old) => ({ ...old, [kind]: id }))}
                className={tab}
                data-testid={`legal-mode-${id}`}
              >
                {modeTitle[id]()}
              </button>
            ))}
          </div>
        </div>
      </div>
      {externalUrl[kind] && (
        <p className="rounded-lg border border-brand-line bg-brand-soft px-3 py-2 text-[13px] text-brand-text">{m.admin_legal_external({ url: externalUrl[kind] })}</p>
      )}
      {data && (mode === "link" ? <LinkForm key={kind} kind={kind} saved={link} /> : <TextForm key={kind} kind={kind} link={link} />)}
    </section>
  )
}

function useRefresh() {
  const queryClient = useQueryClient()
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: ["admin", "legal"] }), queryClient.invalidateQueries({ queryKey: ["legal"] })])
}

/** The page links to another site (an imprint on the operator's own website, for one). */
function LinkForm({ kind, saved }: { kind: LegalKind; saved: string | null }) {
  const refresh = useRefresh()
  const [draft, setDraft] = useState(saved ?? "")
  const [status, setStatus] = useState<"idle" | "busy" | "saved" | "removed" | "invalid" | "error">("idle")
  const url = legalUrl(draft)

  const save = async (next: string) => {
    setStatus("busy")
    const error = await saveLegalLink(kind, next)
    if (error) return setStatus(error.code === "INVALID_URL" ? "invalid" : "error")
    await refresh()
    if (!next) setDraft("")
    setStatus(next ? "saved" : "removed")
  }

  const message = {
    idle: "",
    busy: "",
    saved: m.admin_legal_saved(),
    removed: m.admin_legal_link_removed(),
    invalid: m.admin_legal_link_invalid(),
    error: m.admin_legal_error(),
  }[status]

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!url) return setStatus("invalid")
        void save(url)
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">{m.admin_legal_link_label({ page: title[kind]() })}</span>
        <Input
          type="url"
          inputMode="url"
          placeholder="https://example.com/imprint"
          value={draft}
          maxLength={LEGAL_URL_MAX_CHARS}
          onChange={(event) => {
            setDraft(event.target.value)
            setStatus("idle")
          }}
          aria-invalid={status === "invalid"}
          className="h-10"
          data-testid="legal-link-url"
        />
      </label>
      <p className="text-xs text-muted-foreground">{m.admin_legal_link_hint()}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={status === "busy" || !draft.trim() || url === saved}>
          {m.admin_legal_save()}
        </Button>
        {saved && (
          <Button type="button" variant="outline" disabled={status === "busy"} onClick={() => void save("")}>
            {m.admin_legal_link_remove()}
          </Button>
        )}
        <span role="status" className={cn("text-[13px]", status === "error" || status === "invalid" ? "text-destructive" : "text-muted-foreground")}>
          {message}
        </span>
      </div>
    </form>
  )
}

/** The page's own Markdown text, for every language at once or per language. */
function TextForm({ kind, link }: { kind: LegalKind; link: string | null }) {
  const { data } = useQuery(adminLegalQuery)
  const pages = data?.pages
  const refresh = useRefresh()
  // Starts on "All languages" when the page has such a text, else on the current language.
  const [locale, setLocale] = useState<string>(() => (pages?.some((page) => page.kind === kind && page.locale === ALL_LOCALES) ? ALL_LOCALES : getLocale()))
  const [preview, setPreview] = useState(false)
  const [draft, setDraft] = useState("")
  const [status, setStatus] = useState<"idle" | "busy" | "saved" | "error">("idle")
  const saved = pages?.find((page) => page.kind === kind && page.locale === locale)?.body ?? ""
  const languageName = (id: string) => (id === ALL_LOCALES ? m.admin_legal_all_languages() : (LANGUAGE_NAMES[id] ?? id))

  // Choosing another language (or the first load) shows its saved text; saving keeps the draft.
  const key = pages ? locale : null
  const loaded = useRef<string | null>(null)
  useEffect(() => {
    if (!key || loaded.current === key) return
    loaded.current = key
    setDraft(saved)
    setStatus("idle")
  }, [key, saved])

  const save = async () => {
    setStatus("busy")
    const error = await saveLegalPage(kind, locale, draft)
    if (error) return setStatus("error")
    await refresh()
    setStatus("saved")
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted-foreground">{m.admin_legal_language()}</span>
        <div className="flex flex-wrap gap-1 rounded-[10px] border bg-background p-1">
          {[ALL_LOCALES, ...locales].map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={locale === id}
              onClick={() => setLocale(id)}
              className={tab}
              data-testid={`legal-locale-${id === ALL_LOCALES ? "all" : id}`}
            >
              {languageName(id)}
            </button>
          ))}
        </div>
      </div>
      {link && <p className="rounded-lg border border-brand-line bg-brand-soft px-3 py-2 text-[13px] text-brand-text">{m.admin_legal_link_active({ url: link })}</p>}
      {preview ? (
        <div className="min-h-[320px] rounded-[10px] border bg-background px-5 py-4">
          <LegalMarkdown>{draft}</LegalMarkdown>
        </div>
      ) : (
        <textarea
          aria-label={`${title[kind]()} · ${languageName(locale)}`}
          value={draft}
          maxLength={LEGAL_MAX_CHARS}
          onChange={(event) => {
            setDraft(event.target.value)
            setStatus("idle")
          }}
          className="min-h-[320px] w-full resize-y rounded-[10px] border bg-background px-3 py-2.5 font-mono text-[13px] leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      )}
      <p className="text-xs text-muted-foreground">{locale === ALL_LOCALES ? m.admin_legal_all_hint() : m.admin_legal_hint()}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void save()} disabled={status === "busy" || draft === saved}>
          {m.admin_legal_save()}
        </Button>
        <Button variant="outline" onClick={() => setPreview((value) => !value)}>
          {preview ? m.admin_legal_edit() : m.admin_legal_preview()}
        </Button>
        <span role="status" className={cn("text-[13px]", status === "error" ? "text-destructive" : "text-muted-foreground")}>
          {status === "saved" ? m.admin_legal_saved() : status === "error" ? m.admin_legal_error() : ""}
        </span>
      </div>
    </>
  )
}
