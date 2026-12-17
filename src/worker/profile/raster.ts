// A small vector rasterizer for the profile link previews: filled paths (lines, quadratic and
// cubic curves) with the non-zero rule and anti-aliasing, drawn into an RGB buffer. Enough for
// rounded cards, circles and text from glyph outlines (og-font.json), without a canvas or WASM,
// so the Worker and the Node server of the Docker image draw the same picture.

export type Rgba = [number, number, number, number]

type Point = [number, number]

/** Vertical samples per pixel row; horizontal coverage is computed exactly. */
const SAMPLES = 4

export class Raster {
  readonly width: number
  readonly height: number
  /** RGB, row by row. */
  readonly pixels: Uint8Array
  private readonly coverage: Float32Array

  constructor(width: number, height: number, background: Rgba) {
    this.width = width
    this.height = height
    this.pixels = new Uint8Array(width * height * 3)
    this.coverage = new Float32Array(width + 2)
    for (let i = 0; i < width * height; i++) {
      this.pixels[i * 3] = background[0]
      this.pixels[i * 3 + 1] = background[1]
      this.pixels[i * 3 + 2] = background[2]
    }
  }

  /** Fills closed polygons (each a list of points) with the non-zero rule. */
  fillPolygons(polygons: Point[][], color: Rgba): void {
    const edges: { x0: number; y0: number; x1: number; y1: number; dir: number }[] = []
    let top = Infinity
    let bottom = -Infinity
    let left = Infinity
    let right = -Infinity
    for (const polygon of polygons) {
      for (let i = 0; i < polygon.length; i++) {
        const [ax, ay] = polygon[i]
        const [bx, by] = polygon[(i + 1) % polygon.length]
        left = Math.min(left, ax)
        right = Math.max(right, ax)
        if (ay === by) continue
        const down = ay < by
        edges.push(down ? { x0: ax, y0: ay, x1: bx, y1: by, dir: 1 } : { x0: bx, y0: by, x1: ax, y1: ay, dir: -1 })
        top = Math.min(top, ay, by)
        bottom = Math.max(bottom, ay, by)
      }
    }
    if (!edges.length) return
    const rowStart = Math.max(0, Math.floor(top))
    const rowEnd = Math.min(this.height, Math.ceil(bottom))
    const colStart = Math.max(0, Math.floor(left))
    const colEnd = Math.min(this.width, Math.ceil(right) + 1)
    const cov = this.coverage
    const crossings: { x: number; dir: number }[] = []
    // Edges by their top; the active list holds those that reach into the current row.
    edges.sort((a, b) => a.y0 - b.y0)
    let next = 0
    let active: typeof edges = []
    for (let row = rowStart; row < rowEnd; row++) {
      while (next < edges.length && edges[next].y0 < row + 1) active.push(edges[next++])
      active = active.filter((edge) => edge.y1 > row)
      if (!active.length) continue
      cov.fill(0, colStart, colEnd + 1)
      let touched = false
      for (let s = 0; s < SAMPLES; s++) {
        const y = row + (s + 0.5) / SAMPLES
        crossings.length = 0
        for (const edge of active) {
          if (y < edge.y0 || y >= edge.y1) continue
          crossings.push({ x: edge.x0 + ((y - edge.y0) / (edge.y1 - edge.y0)) * (edge.x1 - edge.x0), dir: edge.dir })
        }
        if (crossings.length < 2) continue
        crossings.sort((a, b) => a.x - b.x)
        let winding = 0
        for (let i = 0; i < crossings.length - 1; i++) {
          winding += crossings[i].dir
          if (winding !== 0) {
            this.addSpan(crossings[i].x, crossings[i + 1].x, 1 / SAMPLES, colStart, colEnd)
            touched = true
          }
        }
      }
      if (touched) this.blendRow(row, colStart, colEnd, color)
    }
  }

  /** Adds coverage `weight` for the span [from, to), with partial pixels at both ends. */
  private addSpan(from: number, to: number, weight: number, colStart: number, colEnd: number): void {
    const a = Math.max(from, colStart)
    const b = Math.min(to, colEnd)
    if (b <= a) return
    const first = Math.floor(a)
    const last = Math.floor(b)
    const cov = this.coverage
    if (first === last) {
      cov[first] += (b - a) * weight
      return
    }
    cov[first] += (first + 1 - a) * weight
    for (let x = first + 1; x < last; x++) cov[x] += weight
    if (last < this.width) cov[last] += (b - last) * weight
  }

  private blendRow(row: number, colStart: number, colEnd: number, [r, g, b, a]: Rgba): void {
    const cov = this.coverage
    const base = row * this.width * 3
    for (let x = colStart; x < colEnd; x++) {
      const alpha = Math.min(1, cov[x]) * a
      if (alpha <= 0) continue
      const i = base + x * 3
      const px = this.pixels
      px[i] = Math.round(px[i] + (r - px[i]) * alpha)
      px[i + 1] = Math.round(px[i + 1] + (g - px[i + 1]) * alpha)
      px[i + 2] = Math.round(px[i + 2] + (b - px[i + 2]) * alpha)
    }
  }

  fillRect(x: number, y: number, width: number, height: number, color: Rgba): void {
    this.fillPolygons([rectangle(x, y, width, height)], color)
  }

  fillRoundRect(x: number, y: number, width: number, height: number, radius: number, color: Rgba): void {
    this.fillPolygons([roundRectangle(x, y, width, height, radius)], color)
  }

  /** A rounded rectangle's outline of `stroke` pixels, inside its bounds. */
  strokeRoundRect(x: number, y: number, width: number, height: number, radius: number, stroke: number, color: Rgba): void {
    const outer = roundRectangle(x, y, width, height, radius)
    const inner = roundRectangle(x + stroke, y + stroke, width - 2 * stroke, height - 2 * stroke, Math.max(0, radius - stroke)).reverse()
    this.fillPolygons([outer, inner], color)
  }

  fillCircle(cx: number, cy: number, radius: number, color: Rgba): void {
    this.fillPolygons([ellipse(cx, cy, radius)], color)
  }

  strokeCircle(cx: number, cy: number, radius: number, stroke: number, color: Rgba): void {
    this.fillPolygons([ellipse(cx, cy, radius), ellipse(cx, cy, radius - stroke).reverse()], color)
  }

  /** Fills an SVG path (M, L, H, V, Q, C, Z; absolute) scaled by `scale` and moved to (x, y). */
  fillPath(d: string, x: number, y: number, scale: number, color: Rgba): void {
    this.fillPolygons(flattenPath(d, x, y, scale), color)
  }
}

function rectangle(x: number, y: number, width: number, height: number): Point[] {
  return [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ]
}

function roundRectangle(x: number, y: number, width: number, height: number, radius: number): Point[] {
  const r = Math.min(radius, width / 2, height / 2)
  if (r <= 0) return rectangle(x, y, width, height)
  const points: Point[] = []
  const corner = (cx: number, cy: number, start: number) => {
    const steps = Math.max(4, Math.ceil(r / 2))
    for (let i = 0; i <= steps; i++) {
      const angle = start + (i / steps) * (Math.PI / 2)
      points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r])
    }
  }
  corner(x + width - r, y + r, -Math.PI / 2)
  corner(x + width - r, y + height - r, 0)
  corner(x + r, y + height - r, Math.PI / 2)
  corner(x + r, y + r, Math.PI)
  return points
}

function ellipse(cx: number, cy: number, radius: number): Point[] {
  const steps = Math.max(16, Math.ceil(radius * 1.5))
  return Array.from({ length: steps }, (_, i): Point => {
    const angle = (i / steps) * Math.PI * 2
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]
  })
}

/** Points along curves: enough that no chord strays more than about a tenth of a pixel. */
function curveSteps(length: number): number {
  return Math.min(64, Math.max(2, Math.ceil(Math.sqrt(length) * 1.5)))
}

/** Splits a path into polygons of straight segments. */
export function flattenPath(d: string, dx: number, dy: number, scale: number): Point[][] {
  const tokens = d.match(/[MLHVQCZmlhvqcz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []
  const polygons: Point[][] = []
  let current: Point[] = []
  let x = 0
  let y = 0
  let i = 0
  const num = () => Number(tokens[i++])
  const at = (px: number, py: number): Point => [dx + px * scale, dy + py * scale]
  let command = ""
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) command = tokens[i++]
    switch (command) {
      case "M":
        if (current.length > 2) polygons.push(current)
        x = num()
        y = num()
        current = [at(x, y)]
        command = "L"
        break
      case "L":
        x = num()
        y = num()
        current.push(at(x, y))
        break
      case "H":
        x = num()
        current.push(at(x, y))
        break
      case "V":
        y = num()
        current.push(at(x, y))
        break
      case "Q": {
        const cx = num()
        const cy = num()
        const ex = num()
        const ey = num()
        const steps = curveSteps(Math.hypot(ex - x, ey - y) * scale)
        for (let s = 1; s <= steps; s++) {
          const t = s / steps
          const u = 1 - t
          current.push(at(u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey))
        }
        x = ex
        y = ey
        break
      }
      case "C": {
        const c1x = num()
        const c1y = num()
        const c2x = num()
        const c2y = num()
        const ex = num()
        const ey = num()
        const steps = curveSteps((Math.hypot(c1x - x, c1y - y) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(ex - c2x, ey - c2y)) * scale)
        for (let s = 1; s <= steps; s++) {
          const t = s / steps
          const u = 1 - t
          current.push(
            at(
              u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex,
              u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey,
            ),
          )
        }
        x = ex
        y = ey
        break
      }
      case "Z":
      case "z":
        if (current.length > 2) polygons.push(current)
        current = []
        command = ""
        break
      default:
        // Relative commands are not used by the glyph data; skip the token.
        i++
    }
  }
  if (current.length > 2) polygons.push(current)
  return polygons
}
