import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { LEGAL_KINDS, LEGAL_MAX_CHARS, type LegalKind } from "@shared/legal"
import { LANGUAGE_NAMES } from "@/components/layout/language-switch"
import { LegalMarkdown } from "@/components/legal/markdown"
import { Button } from "@/components/ui/button"
import { instance } from "@/lib/instance"
import { adminLegalQuery, saveLegalPage } from "@/lib/legal"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale, locales } from "@/paraglide/runtime.js"

const title: Record<LegalKind, () => string> = { privacy: m.legal_privacy, imprint: m.legal_imprint }
const externalUrl: Record<LegalKind, string | null> = { privacy: instance.privacyUrl, imprint: instance.imprintUrl }

const tab = "h-8 cursor-pointer rounded-[8px] px-3 text-[13px] font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-card"

/** The admin's editor for the privacy policy and imprint: one Markdown text per page and language. */
export function LegalEditor() {
  const queryClient = useQueryClient()
  const { data: pages } = useQuery(adminLegalQuery)
  const [kind, setKind] = useState<LegalKind>("privacy")
  const [locale, setLocale] = useState<string>(getLocale())
  const [preview, setPreview] = useState(false)
  const [draft, setDraft] = useState("")
  const [status, setStatus] = useState<"idle" | "busy" | "saved" | "error">("idle")
  const saved = pages?.find((page) => page.kind === kind && page.locale === locale)?.body ?? ""

  // Choosing another page or language (or the first load) shows its saved text; saving keeps the draft.
  const key = pages ? `${kind}:${locale}` : null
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
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["admin", "legal"] }), queryClient.invalidateQueries({ queryKey: ["legal"] })])
    setStatus("saved")
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card" data-testid="admin-legal">
      <div className="flex flex-col gap-1">
        <h2 className="text-[15px] font-semibold">{m.admin_legal_title()}</h2>
        <p className="max-w-[720px] text-[13px] text-muted-foreground">{m.admin_legal_lead()}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-[10px] border bg-background p-1">
          {LEGAL_KINDS.map((id) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} className={tab}>
              {title[id]()}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] text-muted-foreground">{m.admin_legal_language()}</span>
          <div className="flex gap-1 rounded-[10px] border bg-background p-1">
            {locales.map((id) => (
              <button key={id} type="button" aria-pressed={locale === id} onClick={() => setLocale(id)} className={tab}>
                {LANGUAGE_NAMES[id] ?? id}
              </button>
            ))}
          </div>
        </div>
      </div>
      {externalUrl[kind] && (
        <p className="rounded-lg border border-brand-line bg-brand-soft px-3 py-2 text-[13px] text-brand-text">{m.admin_legal_external({ url: externalUrl[kind] })}</p>
      )}
      {preview ? (
        <div className="min-h-[320px] rounded-[10px] border bg-background px-5 py-4">
          <LegalMarkdown>{draft}</LegalMarkdown>
        </div>
      ) : (
        <textarea
          aria-label={`${title[kind]()} · ${LANGUAGE_NAMES[locale] ?? locale}`}
          value={draft}
          maxLength={LEGAL_MAX_CHARS}
          onChange={(event) => {
            setDraft(event.target.value)
            setStatus("idle")
          }}
          className="min-h-[320px] w-full resize-y rounded-[10px] border bg-background px-3 py-2.5 font-mono text-[13px] leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      )}
      <p className="text-xs text-muted-foreground">{m.admin_legal_hint()}</p>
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
    </section>
  )
}
