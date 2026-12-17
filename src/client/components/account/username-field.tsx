import { useEffect, useState } from "react"
import { CheckIcon, XIcon } from "lucide-react"
import { inputClass } from "@/components/auth/auth-shell"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { checkUsername, normalizeUsername, USERNAME_MAX_LENGTH, type UsernameProblem } from "@shared/username"
import { brand } from "@/lib/instance"

type Availability = { state: "idle" } | { state: "checking" } | { state: "ok" } | { state: "problem"; problem: UsernameProblem | "taken" }

export function usernameProblemMessage(problem: UsernameProblem | "taken"): string {
  switch (problem) {
    case "taken":
      return m.username_taken()
    case "too_short":
      return m.username_too_short()
    case "too_long":
      return m.username_too_long()
    case "invalid_characters":
      return m.username_invalid_characters()
    case "reserved":
      return m.username_reserved(brand)
  }
}

/**
 * Username input with a live check: the rules locally, availability on the server (debounced).
 * `current` is the user's own name, which counts as available.
 */
export function UsernameField({
  id,
  value,
  onChange,
  current,
  allowReserved = false,
  onValidity,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  current?: string | null
  /** Admins may take reserved names. */
  allowReserved?: boolean
  onValidity: (valid: boolean) => void
}) {
  const [availability, setAvailability] = useState<Availability>({ state: "idle" })
  const normalized = normalizeUsername(value)

  useEffect(() => {
    if (!normalized) {
      setAvailability({ state: "idle" })
      return onValidity(false)
    }
    const problem = checkUsername(normalized, { allowReserved })
    if (problem) {
      setAvailability({ state: "problem", problem })
      return onValidity(false)
    }
    if (current && normalized === current) {
      setAvailability({ state: "ok" })
      return onValidity(true)
    }
    setAvailability({ state: "checking" })
    onValidity(false)
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      const result = await apiFetch<{ available: boolean; problem: UsernameProblem | "taken" | null }>(
        `/api/auth/account/username-available?username=${encodeURIComponent(normalized)}`,
      )
      if (controller.signal.aborted) return
      if (result.error) return setAvailability({ state: "idle" })
      if (result.data.available) {
        setAvailability({ state: "ok" })
        onValidity(true)
      } else {
        setAvailability({ state: "problem", problem: result.data.problem ?? "taken" })
      }
    }, 350)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
    // onValidity is a state setter in every caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, current, allowReserved])

  const describedBy = `${id}-status`
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-[15px] text-muted-foreground">@</span>
        <Input
          id={id}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={USERNAME_MAX_LENGTH + 4}
          aria-describedby={describedBy}
          aria-invalid={availability.state === "problem"}
          className={cn(inputClass, "pl-7 font-mono")}
          value={value}
          onChange={(event) => onChange(event.target.value.toLowerCase())}
        />
      </div>
      <p id={describedBy} aria-live="polite" className="flex min-h-5 items-center gap-1.5 text-[12px]">
        {availability.state === "ok" && (
          <span className="inline-flex items-center gap-1 text-success">
            <CheckIcon className="size-3.5" aria-hidden="true" />
            {m.username_available()}
          </span>
        )}
        {availability.state === "problem" && (
          <span className="inline-flex items-center gap-1 text-destructive">
            <XIcon className="size-3.5" aria-hidden="true" />
            {usernameProblemMessage(availability.problem)}
          </span>
        )}
        {availability.state === "checking" && <span className="text-muted-foreground">{m.common_loading()}</span>}
      </p>
    </div>
  )
}
