import { useId, useState, type CSSProperties, type ReactNode } from "react"
import { CheckIcon, PipetteIcon } from "lucide-react"
import { ACCENTS, accentProblem, foregroundFor, isAccentId, isHexColour, type AccentId, type UserAccent } from "@shared/instance"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { instance } from "@/lib/instance"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

const accentTitle: Record<AccentId, () => string> = {
  ultramarine: m.accent_ultramarine,
  indigo: m.accent_indigo,
  cobalt: m.accent_cobalt,
  violet: m.accent_violet,
  purple: m.accent_purple,
  coral: m.accent_coral,
  teal: m.accent_teal,
  green: m.accent_green,
}

const problemText = {
  light: m.settings_accent_too_light,
  dark: m.settings_accent_too_dark,
  text: m.settings_accent_low_contrast,
}

/** A round swatch: a preset through data-accent, an own colour through its value. */
function Swatch({ accent, checked, children }: { accent: string; checked?: boolean; children?: ReactNode }) {
  const style: CSSProperties | undefined = isHexColour(accent) ? { backgroundColor: accent, color: foregroundFor(accent) } : undefined
  return (
    <span
      data-accent={isHexColour(accent) ? undefined : accent}
      style={style}
      className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", !style && "bg-primary text-primary-foreground")}
      aria-hidden="true"
    >
      {checked ? <CheckIcon className="size-4" /> : children}
    </span>
  )
}

const chipClass = (checked: boolean) =>
  cn(
    "flex h-10 cursor-pointer items-center gap-2 rounded-full border bg-card py-1 pr-3.5 pl-1 text-sm max-md:h-11",
    checked ? "border-foreground font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
  )

/**
 * The accent presets and an own colour. The instance's accent comes first, marked as the default;
 * it is checked while the user has chosen nothing (null), and picking it goes back to null.
 */
export function AccentPicker({ value, onChange }: { value: UserAccent | null; onChange: (accent: UserAccent | null) => void }) {
  const id = useId()
  const own = isHexColour(value) && value !== instance.accent ? value : null
  const isDefault = value === null || value === instance.accent
  const presets = ACCENTS.filter((accent) => accent !== instance.accent)
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-[13px] font-medium">
        {m.settings_accent()}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
        <button type="button" role="radio" aria-checked={isDefault} onClick={() => onChange(null)} className={chipClass(isDefault)} data-testid="accent-default">
          <Swatch accent={instance.accent} checked={isDefault} />
          {isAccentId(instance.accent) ? accentTitle[instance.accent]() : m.settings_accent_instance()}
          {isAccentId(instance.accent) && (
            <Badge variant="secondary" className="font-normal">
              {m.settings_accent_instance()}
            </Badge>
          )}
        </button>
        {presets.map((accent) => (
          <button key={accent} type="button" role="radio" aria-checked={value === accent} onClick={() => onChange(accent)} className={chipClass(value === accent)}>
            <Swatch accent={accent} checked={value === accent} />
            {accentTitle[accent]()}
          </button>
        ))}
        <OwnColour value={own} onChange={onChange} />
      </div>
      <p className="text-xs text-muted-foreground">{m.settings_accent_hint()}</p>
    </div>
  )
}

/** The chip for an own colour: opens a popover with a colour field, the hex value and a contrast check. */
function OwnColour({ value, onChange }: { value: `#${string}` | null; onChange: (accent: UserAccent) => void }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string>(value ?? "#5b5ef0")
  const hex = draft.trim().toLowerCase()
  const valid = /^#[0-9a-f]{6}$/.test(hex)
  const problem = valid ? accentProblem(hex) : null
  const inputId = useId()
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setDraft(value ?? "#5b5ef0")
      }}
    >
      <PopoverTrigger role="radio" aria-checked={!!value} className={chipClass(!!value)} data-testid="accent-own">
        {value ? (
          <Swatch accent={value} checked />
        ) : (
          <span className="flex size-7 items-center justify-center rounded-full border border-dashed border-border-strong text-muted-foreground" aria-hidden="true">
            <PipetteIcon className="size-3.5" />
          </span>
        )}
        {value ? value.toUpperCase() : m.settings_accent_own()}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <PopoverHeader>
          <PopoverTitle>{m.settings_accent_own_title()}</PopoverTitle>
          <PopoverDescription>{m.settings_accent_own_text()}</PopoverDescription>
        </PopoverHeader>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={valid ? hex : "#5b5ef0"}
            onChange={(event) => setDraft(event.target.value)}
            aria-label={m.settings_accent_own_title()}
            className="size-10 shrink-0 cursor-pointer rounded-lg border bg-card p-1 [&::-moz-color-swatch]:rounded-md [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
          />
          <label htmlFor={inputId} className="sr-only">
            {m.settings_accent_hex()}
          </label>
          <Input
            id={inputId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={7}
            spellCheck={false}
            className="h-10 font-mono uppercase"
            aria-invalid={!valid || !!problem}
            data-testid="accent-own-hex"
          />
        </div>
        {valid && !problem && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-md px-2.5 py-1 text-[13px] font-semibold" style={{ backgroundColor: hex, color: foregroundFor(hex) }}>
              {m.settings_accent_sample()}
            </span>
            {m.settings_accent_readable()}
          </div>
        )}
        {(!valid || problem) && (
          <p className="text-xs text-destructive" role="alert" data-testid="accent-own-problem">
            {valid && problem ? problemText[problem]() : m.settings_accent_invalid()}
          </p>
        )}
        <Button
          disabled={!valid || !!problem}
          onClick={() => {
            onChange(hex as `#${string}`)
            setOpen(false)
          }}
        >
          {m.settings_accent_apply()}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
