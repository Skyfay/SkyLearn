import { describe, expect, it } from "vitest"
import type { Instance } from "@shared/instance"
import { renderPage } from "./html"

const page = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" href="/favicon.ico" sizes="32x32" />
    <link rel="icon" type="image/svg+xml" href="/icon.svg" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
    <title>SkyLearn</title>
  </head>
</html>`

const instance = (overrides: Partial<Instance>) => ({ name: "SkyLearn", logoUrl: null, accent: "ultramarine", ...overrides }) as Instance

describe("renderPage", () => {
  it("writes accent, settings and name into the page", () => {
    const html = renderPage(page, instance({ name: "Learn <&> Co", accent: "#123456" }))
    expect(html).toContain('<html lang="en" class="dark" data-accent="custom">')
    expect(html).toMatch(/<head><meta name="skylearn-instance" content="\{&#34;name&#34;:&#34;Learn &#60;&#38;&#62; Co&#34;/)
    expect(html).toContain("<title>Learn &#60;&#38;&#62; Co</title>")
    expect(html).toContain('href="/favicon.ico"')
  })

  it("points the icons at the instance's logo", () => {
    const html = renderPage(page, instance({ logoUrl: "/brand/logo?v=1" }))
    expect(html.match(/<link rel="(icon|apple-touch-icon)"[^>]*>/g)).toEqual([
      '<link rel="icon" href="/brand/logo?v=1" />',
      '<link rel="icon" href="/brand/logo?v=1" />',
      '<link rel="apple-touch-icon" href="/brand/logo?v=1" />',
    ])
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />')
  })

  it("writes the page's language, title and head tags", () => {
    const html = renderPage(page, instance({}), { locale: "de", title: "Themen · $& SkyLearn", head: '<meta name="description" content="$1">' })
    expect(html).toContain('<html class="dark" data-accent="ultramarine" lang="de">')
    expect(html).toContain("<title>Themen · $&#38; SkyLearn</title>")
    expect(html).toContain('<meta name="description" content="$1"></head>')
  })
})
