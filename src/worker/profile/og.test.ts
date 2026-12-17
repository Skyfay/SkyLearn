import { describe, expect, it } from "vitest"
import { ACCENT_DARK } from "@shared/instance"
import { fit, measure, OG_HEIGHT, OG_WIDTH, renderProfileImage } from "./og"

const facts = {
  username: "skyfay",
  app: "SkyLearn",
  host: "skylearn.app",
  tagline: "learns with SkyLearn",
  stats: [
    { value: "6", label: "day streak" },
    { value: "38/46", label: "Countries of Europe" },
    { value: "6", label: "gems" },
  ],
}

describe("profile link preview", () => {
  it("is a 1200 × 630 PNG", async () => {
    const png = await renderProfileImage(facts, ACCENT_DARK.indigo)
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    const view = new DataView(png.buffer, png.byteOffset)
    expect(view.getUint32(16)).toBe(OG_WIDTH)
    expect(view.getUint32(20)).toBe(OG_HEIGHT)
    // The image data inflates to one filter byte plus RGB per row.
    const idat = png.indexOf(0x49, 33) // "I" of IDAT
    const length = view.getUint32(idat - 4)
    const stream = new Blob([png.slice(idat + 4, idat + 4 + length)]).stream().pipeThrough(new DecompressionStream("deflate"))
    const raw = new Uint8Array(await new Response(stream).arrayBuffer())
    expect(raw.length).toBe((OG_WIDTH * 3 + 1) * OG_HEIGHT)
  })

  it("draws text from the glyphs and shortens what does not fit", () => {
    expect(measure("skyfay", 64, 600)).toBeGreaterThan(100)
    const long = fit("a-very-long-username-indeed", 64, 600, 300)
    expect(long.endsWith("…")).toBe(true)
    expect(measure(long, 64, 600)).toBeLessThanOrEqual(300)
  })
})
