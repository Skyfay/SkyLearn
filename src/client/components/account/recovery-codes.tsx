import { useState } from "react"
import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { copyText } from "@/lib/profile"
import { brand } from "@/lib/instance"

/** The ten recovery codes, shown once, with copy and download. */
export function RecoveryCodes({ codes, email }: { codes: string[]; email: string }) {
  const [copied, setCopied] = useState(false)
  const text = [
    m.codes_file_title({ ...brand, email }),
    m.codes_file_note({ date: new Date().toLocaleDateString(getLocale()) }),
    "",
    ...codes,
    "",
  ].join("\n")

  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-2 gap-2 rounded-xl border bg-muted p-4 font-mono text-[14px]" aria-label={m.settings_recovery()}>
        {codes.map((code) => (
          <li key={code} className="select-all">
            {code}
          </li>
        ))}
      </ol>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          className="h-11 rounded-[10px]"
          onClick={async () => {
            if (!(await copyText(codes.join("\n")))) return
            setCopied(true)
            window.setTimeout(() => setCopied(false), 2000)
          }}
        >
          {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          {copied ? m.common_copied() : m.common_copy()}
        </Button>
        <Button
          variant="outline"
          className="h-11 rounded-[10px]"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }))
            const link = document.createElement("a")
            link.href = url
            link.download = "skylearn-recovery-codes.txt"
            link.click()
            URL.revokeObjectURL(url)
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {m.common_download()}
        </Button>
      </div>
    </div>
  )
}
