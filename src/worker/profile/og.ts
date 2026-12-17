import { ACCENT_DARK, type AccentId, type Instance } from "@shared/instance"
import font from "./og-font.json"
import { encodePng } from "./png"
import { Raster, type Rgba } from "./raster"

// The link preview of a public profile (Open Graph, 1200 × 630): the initial and name, up to three
// numbers the owner shows (streak, best topic, gems) and the instance's address, in the dark theme
// and the instance's accent colour. Drawn in code (raster.ts, glyph outlines from og-font.json).

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

const BACKGROUND: Rgba = [11, 11, 13, 1]
const CARD: Rgba = [20, 20, 23, 1]
const BORDER: Rgba = [255, 255, 255, 0.08]
const DOTS: Rgba = [255, 255, 255, 0.05]
const TEXT: Rgba = [244, 244, 245, 1]
const MUTED: Rgba = [161, 161, 170, 1]

export interface OgFacts {
  username: string
  app: string
  host: string
  /** "learns with SkyLearn" in the page's language. */
  tagline: string
  stats: { value: string; label: string }[]
}

type Weight = 400 | 600
type Glyphs = Record<string, [number, string]>
const fonts = font as unknown as { em: number; weights: Record<string, Glyphs> }

function glyph(ch: string, weight: Weight): [number, string] | undefined {
  return fonts.weights[weight][ch] ?? fonts.weights[weight]["?"]
}

/** Width of a text in pixels. */
export function measure(text: string, size: number, weight: Weight, tracking = 0): number {
  let width = 0
  for (const ch of text) width += ((glyph(ch, weight)?.[0] ?? 0) / fonts.em) * size + tracking
  return width
}

/** The text cut with "…" to fit a width. */
export function fit(text: string, size: number, weight: Weight, maxWidth: number): string {
  if (measure(text, size, weight) <= maxWidth) return text
  const chars = [...text]
  while (chars.length > 1 && measure(`${chars.join("")}…`, size, weight) > maxWidth) chars.pop()
  return `${chars.join("").trimEnd()}…`
}

function drawText(raster: Raster, text: string, x: number, baseline: number, size: number, weight: Weight, color: Rgba, tracking = 0): number {
  const scale = size / fonts.em
  let pen = x
  for (const ch of text) {
    const g = glyph(ch, weight)
    if (!g) continue
    if (g[1]) raster.fillPath(g[1], pen, baseline, scale, color)
    pen += g[0] * scale + tracking
  }
  return pen
}

function hexColor(hex: string, alpha = 1): Rgba {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha]
}

/** A colour moved towards white. */
function lighten([r, g, b, a]: Rgba, amount: number): Rgba {
  return [r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount, a]
}

export function accentOf(instance: Pick<Instance, "accent">): string {
  return instance.accent.startsWith("#") ? instance.accent : ACCENT_DARK[instance.accent as AccentId]
}

export async function renderProfileImage(facts: OgFacts, accentHex: string): Promise<Uint8Array> {
  const raster = new Raster(OG_WIDTH, OG_HEIGHT, BACKGROUND)
  const accent = hexColor(accentHex)

  // Dotted background, as on the hero cards of the app.
  const dots = []
  for (let y = 12; y < OG_HEIGHT; y += 24) for (let x = 12; x < OG_WIDTH; x += 24) dots.push(circlePolygon(x, y, 1.3))
  raster.fillPolygons(dots, DOTS)

  const card = { x: 56, y: 56, w: OG_WIDTH - 112, h: OG_HEIGHT - 112 }
  raster.fillRoundRect(card.x, card.y, card.w, card.h, 28, CARD)
  raster.strokeRoundRect(card.x, card.y, card.w, card.h, 28, 1.5, BORDER)

  // Initial and name.
  const left = card.x + 64
  const avatar = { cx: left + 60, cy: card.y + 124, r: 60 }
  raster.fillCircle(avatar.cx, avatar.cy, avatar.r, [accent[0], accent[1], accent[2], 0.2])
  raster.strokeCircle(avatar.cx, avatar.cy, avatar.r, 2, [accent[0], accent[1], accent[2], 0.55])
  const initial = [...facts.username][0]?.toUpperCase() ?? "?"
  const initialSize = 60
  drawText(raster, initial, avatar.cx - measure(initial, initialSize, 600) / 2, avatar.cy + initialSize * 0.36, initialSize, 600, lighten(accent, 0.45))
  const textLeft = avatar.cx + avatar.r + 32
  const nameWidth = card.x + card.w - 64 - textLeft
  drawText(raster, fit(facts.username, 64, 600, nameWidth), textLeft, avatar.cy + 6, 64, 600, TEXT, -1.5)
  drawText(raster, fit(facts.tagline, 28, 400, nameWidth), textLeft, avatar.cy + 50, 28, 400, MUTED)

  // Up to three numbers.
  let x = left
  const valueBaseline = card.y + 340
  for (const stat of facts.stats.slice(0, 3)) {
    const value = fit(stat.value, 76, 600, 360)
    const label = fit(stat.label, 26, 400, 320)
    const width = Math.max(measure(value, 76, 600, -2), measure(label, 26, 400))
    drawText(raster, value, x, valueBaseline, 76, 600, TEXT, -2)
    drawText(raster, label, x, valueBaseline + 44, 26, 400, MUTED)
    x += width + 64
  }

  // The instance's address.
  const footer = card.y + card.h - 56
  raster.fillCircle(left + 9, footer - 10, 9, accent)
  drawText(raster, fit(facts.host, 28, 600, card.w - 200), left + 34, footer, 28, 600, TEXT)

  return encodePng(OG_WIDTH, OG_HEIGHT, raster.pixels)
}

function circlePolygon(cx: number, cy: number, r: number): [number, number][] {
  return Array.from({ length: 8 }, (_, i): [number, number] => [cx + Math.cos((i / 8) * Math.PI * 2) * r, cy + Math.sin((i / 8) * Math.PI * 2) * r])
}
