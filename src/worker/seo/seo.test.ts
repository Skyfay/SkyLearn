import { describe, expect, it } from "vitest"
import type { Instance } from "@shared/instance"
import { headTags, previewImage } from "./head"
import routeTree from "../../client/routeTree.gen.ts?raw"
import { collectionTitle, describePage, type ContentIndex, type SeoSettings } from "./pages"
import { robotsTxt, sitemapXml, topicPages, type SitemapSource } from "./sitemap"

const instance = (overrides: Partial<Instance> = {}) =>
  ({ name: "SkyLearn", logoUrl: null, landingPage: true, guestMode: true, privacyUrl: null, imprintUrl: null, ...overrides }) as Instance
const settings = (overrides: Partial<SeoSettings> = {}): SeoSettings => ({ origin: "https://learn.example", indexing: true, ogImage: null, ...overrides })
const content: ContentIndex = {
  packs: [
    { id: "flags-europe", collection: "geography", title: { en: "Flags of Europe", de: "Flaggen Europas" }, itemCount: 46 },
    { id: "greek-gods", collection: "mythology", title: { en: "Greek gods", de: "Griechische Götter" }, itemCount: 12 },
  ],
}
const page = (href: string, inst = instance(), set = settings()) => describePage(new URL(href, "https://learn.example"), inst, set, content)

describe("describePage", () => {
  it("indexes the start page, the topics and a pack in both languages", () => {
    expect(page("/")).toMatchObject({ status: 200, index: true, locale: "en", title: "SkyLearn: learn countries, flags, capitals and more" })
    expect(page("/de/topics/")).toMatchObject({ index: true, locale: "de", path: "/topics", title: "Themen · SkyLearn" })
    const pack = page("/de/topics/flags-europe?exercise=flag-to-name")
    expect(pack).toMatchObject({ index: true, path: "/topics/flags-europe", title: "Flaggen Europas · SkyLearn" })
    expect(pack.description).toContain("46 Karten")
    expect(pack.breadcrumbs.map((crumb) => crumb.path)).toEqual(["/topics", "/collections/geography", "/topics/flags-europe"])
    expect(page("/collections/mythology")).toMatchObject({ index: true, title: "Mythology · SkyLearn" })
  })

  it("keeps account, session, admin and sign-in pages out of the index", () => {
    for (const path of ["/login", "/recover", "/welcome", "/dashboard", "/me", "/settings", "/stats", "/learn", "/learn/flags-europe", "/admin", "/admin/users/abc", "/de/settings"]) {
      expect(page(path), path).toMatchObject({ status: 200, index: false })
    }
  })

  it("answers 404 for unknown pages, packs and collections", () => {
    for (const path of ["/nope", "/topics/nope", "/collections/nope", "/de/admin/nope"]) expect(page(path), path).toMatchObject({ status: 404, index: false })
  })

  it("follows the instance: no start page, legal pages elsewhere, indexing off", () => {
    expect(page("/", instance({ landingPage: false }))).toMatchObject({ status: 200, index: false })
    expect(page("/privacy").index).toBe(true)
    expect(page("/privacy", instance({ privacyUrl: "https://example.org/privacy" })).index).toBe(false)
    expect(page("/topics", instance(), settings({ indexing: false })).index).toBe(false)
    for (const path of ["/topics", "/de/topics/flags-europe", "/collections/mythology"]) {
      expect(page(path, instance({ guestMode: false })), path).toMatchObject({ status: 200, index: false })
    }
  })

  it("knows every route of the SPA", () => {
    const block = /fullPaths:([\s\S]*?)fileRoutesByTo/.exec(routeTree)?.[1] ?? ""
    const paths = [...block.matchAll(/'([^']+)'/g)].map((match) => match[1].replace(/\$packId/, "flags-europe").replace(/\$[a-zA-Z]+/, "geography"))
    expect(paths.length).toBeGreaterThan(10)
    for (const route of paths.filter((path) => !path.startsWith("/user/"))) expect(page(route).status, route).toBe(200)
  })

  it("shows a public profile and answers 404 for any other name", () => {
    const profile = { username: "ada", indexable: false, image: "/api/users/ada/og.png?lang=en&v=1" }
    expect(page("/user/ada")).toMatchObject({ status: 404, index: false })
    expect(describePage(new URL("https://learn.example/user/ada"), instance(), settings(), content, profile)).toMatchObject({ status: 200, index: false, type: "profile" })
    expect(describePage(new URL("https://learn.example/user/ada"), instance(), settings(), content, { ...profile, indexable: true }).index).toBe(true)
    expect(describePage(new URL("https://learn.example/user/ada"), instance(), settings({ indexing: false }), content, { ...profile, indexable: true }).index).toBe(false)
  })

  it("names collections like the client", () => {
    expect(collectionTitle("geography", "de")).toBe("Geografie")
    expect(collectionTitle("unknown-one", "en")).toBe("unknown-one")
  })
})

describe("headTags", () => {
  it("writes canonical, hreflang, Open Graph and breadcrumbs for a public page", () => {
    const html = headTags(page("/de/topics/flags-europe"), instance(), settings())
    expect(html).toContain('<link rel="canonical" href="https://learn.example/de/topics/flags-europe">')
    expect(html).toContain('<link rel="alternate" hreflang="en" href="https://learn.example/topics/flags-europe">')
    expect(html).toContain('<link rel="alternate" hreflang="x-default" href="https://learn.example/topics/flags-europe">')
    expect(html).toContain('<meta property="og:image" content="https://learn.example/og.png">')
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">')
    expect(html).toContain('"@type":"BreadcrumbList"')
    expect(html).not.toContain("noindex")
  })

  it("marks private pages noindex without canonical or structured data", () => {
    const html = headTags(page("/dashboard"), instance(), settings())
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).not.toContain("canonical")
    expect(html).not.toContain("ld+json")
  })

  it("describes the app on the start page and escapes what the instance sets", () => {
    const html = headTags(page("/", instance({ name: 'A "</script>' })), instance({ name: 'A "</script>' }), settings())
    expect(html).toContain('"@type":"WebApplication"')
    expect(html).not.toContain('A "</script>')
    expect(html).not.toContain('A \\"</script>')
    expect(html).toContain("\\u003c/script>")
    expect(html).toContain('content="A &#34;&#60;/script&#62;"')
  })

  it("shows the SkyLearn card only while the instance keeps name and logo", () => {
    expect(previewImage(instance(), settings())).toMatchObject({ url: "https://learn.example/og.png", large: true })
    expect(previewImage(instance({ name: "MyLearn" }), settings())).toEqual({ url: "https://learn.example/icons/icon-512.png", large: false })
    expect(previewImage(instance({ logoUrl: "/brand/logo?v=1" }), settings())).toEqual({ url: "https://learn.example/brand/logo?v=1", large: false })
    expect(previewImage(instance({ name: "MyLearn" }), settings({ ogImage: "/og-custom.png" }))).toEqual({ url: "https://learn.example/og-custom.png", large: true })
  })
})

describe("robots.txt and sitemap.xml", () => {
  const env = {} as Env
  const fixed: SitemapSource[] = [() => [{ path: "/" }, { path: "/topics/flags-europe" }]]

  it("lists each page in every language with its alternates", async () => {
    const xml = await sitemapXml({ env, instance: instance(), content }, settings(), fixed)
    expect(xml.match(/<loc>/g)).toHaveLength(4)
    expect(xml).toContain("<loc>https://learn.example/de/</loc>")
    expect(xml).toContain("<loc>https://learn.example/de/topics/flags-europe</loc>")
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://learn.example/topics/flags-europe"/>')
  })

  it("lists the topic pages only while guests may open them", () => {
    expect(topicPages({ env, instance: instance(), content })).toHaveLength(5)
    expect(topicPages({ env, instance: instance({ guestMode: false }), content })).toEqual([])
  })

  it("points robots.txt at the sitemap, or shuts everything when indexing is off", () => {
    expect(robotsTxt(settings())).toBe("User-agent: *\nDisallow: /api/\n\nSitemap: https://learn.example/sitemap.xml\n")
    expect(robotsTxt(settings({ indexing: false }))).toBe("User-agent: *\nDisallow: /\n")
  })
})
