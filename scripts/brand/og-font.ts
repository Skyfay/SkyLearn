// Cuts the glyph outlines the profile link previews draw (src/worker/profile/og-font.json) from
// Geist (SIL Open Font License 1.1, via @fontsource/geist): regular and semibold, Latin with
// Latin-1 and Latin Extended-A plus some punctuation. The Worker draws text from these outlines,
// so it needs no font engine. Run again only when the font or the characters change: pnpm brand:og-font
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import opentype from "opentype.js"

const root = path.resolve(import.meta.dirname, "../..")
const files = (weight: number) =>
  ["latin", "latin-ext"].map((subset) => readFileSync(path.join(root, `node_modules/@fontsource/geist/files/geist-${subset}-${weight}-normal.woff`)))

const ranges: [number, number][] = [
  [0x20, 0x7e],
  [0xa0, 0xff],
  [0x100, 0x17f],
]
const extra = "–—‘’‚“”„…·•€"
const chars = [...ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i))), ...extra]

/** Units per em of the stored outlines. */
const EM = 1000

/** The outline in font units scaled to EM, with y growing downwards from the baseline as the rasterizer draws. */
function pathData(commands: opentype.PathCommand[], scale: number): string {
  const n = (value: number) => String(Math.round(value * scale))
  const y = (value: number) => String(Math.round(-value * scale))
  return commands
    .map((c) => {
      switch (c.type) {
        case "M":
        case "L":
          return `${c.type}${n(c.x)} ${y(c.y)}`
        case "Q":
          return `Q${n(c.x1)} ${y(c.y1)} ${n(c.x)} ${y(c.y)}`
        case "C":
          return `C${n(c.x1)} ${y(c.y1)} ${n(c.x2)} ${y(c.y2)} ${n(c.x)} ${y(c.y)}`
        default:
          return "Z"
      }
    })
    .join("")
}

const out: { em: number; ascender: number; descender: number; weights: Record<string, Record<string, [number, string]>> } = {
  em: EM,
  ascender: 0,
  descender: 0,
  weights: {},
}

for (const weight of [400, 600]) {
  const fonts = files(weight).map((buffer) => opentype.parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)))
  const scale = EM / fonts[0].unitsPerEm
  out.ascender = Math.round(fonts[0].ascender * scale)
  out.descender = Math.round(fonts[0].descender * scale)
  const glyphs: Record<string, [number, string]> = {}
  for (const ch of chars) {
    const font = fonts.find((f) => f.charToGlyphIndex(ch) > 0)
    if (!font) continue
    const glyph = font.charToGlyph(ch)
    const advance = Math.round((glyph.advanceWidth ?? 0) * (EM / font.unitsPerEm))
    glyphs[ch] = [advance, pathData(glyph.path.commands, EM / font.unitsPerEm)]
  }
  out.weights[weight] = glyphs
}

const target = path.join(root, "src/worker/profile/og-font.json")
writeFileSync(target, JSON.stringify(out) + "\n")
console.log(`Wrote ${path.relative(root, target)}: ${Object.keys(out.weights[400]).length} glyphs per weight`)
