import { DEFAULT_APP_NAME, type Instance } from "@shared/instance"
import { localizedHref, locales, type PageMeta, type SeoSettings } from "./pages"

// The tags seo/pages.ts decides on, as HTML for the end of <head>: description, robots, canonical
// and hreflang, Open Graph and Twitter cards, and JSON-LD for the start page and the topics.

/** The link preview image: OG_IMAGE_URL, else the SkyLearn card while the instance keeps name and
 * logo (another name must not show up as "SkyLearn"), else the instance's logo or icon as a small card. */
export function previewImage(instance: Instance, settings: SeoSettings): { url: string; large: boolean; width?: number; height?: number } {
  const absolute = (href: string) => new URL(href, settings.origin).href
  if (settings.ogImage) return { url: absolute(settings.ogImage), large: true }
  if (instance.name === DEFAULT_APP_NAME && !instance.logoUrl) return { url: absolute("/og.png"), large: true, width: 1200, height: 630 }
  return { url: absolute(instance.logoUrl ?? "/icons/icon-512.png"), large: false }
}

export function headTags(page: PageMeta, instance: Instance, settings: SeoSettings): string {
  const tags: string[] = [meta("name", "description", page.description)]
  const url = localizedHref(settings.origin, page.path, page.locale)
  if (!page.index) tags.push(meta("name", "robots", "noindex"))
  else {
    tags.push(link("canonical", url))
    for (const locale of locales) tags.push(link("alternate", localizedHref(settings.origin, page.path, locale), locale))
    tags.push(link("alternate", localizedHref(settings.origin, page.path, "en"), "x-default"))
  }

  const image = page.image ? { ...page.image, large: true } : previewImage(instance, settings)
  tags.push(
    meta("property", "og:type", page.type ?? "website"),
    meta("property", "og:site_name", instance.name),
    meta("property", "og:title", page.title),
    meta("property", "og:description", page.description),
    meta("property", "og:url", url),
    meta("property", "og:image", image.url),
  )
  if (image.width && image.height) tags.push(meta("property", "og:image:width", String(image.width)), meta("property", "og:image:height", String(image.height)))
  tags.push(meta("name", "twitter:card", image.large ? "summary_large_image" : "summary"))

  if (page.index) {
    for (const data of structuredData(page, instance, settings, url)) {
      // A data block, not a script: the CSP does not apply. "<" is escaped so no text can close the tag.
      tags.push(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`)
    }
  }
  return tags.join("")
}

function structuredData(page: PageMeta, instance: Instance, settings: SeoSettings, url: string): object[] {
  const home = localizedHref(settings.origin, "/", page.locale)
  const result: object[] = []
  if (page.path === "/") {
    result.push(
      { "@context": "https://schema.org", "@type": "WebSite", name: instance.name, url: home, inLanguage: page.locale },
      {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: instance.name,
        url: home,
        description: page.description,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Any",
        browserRequirements: "Requires JavaScript",
        inLanguage: [...locales],
        isAccessibleForFree: true,
        image: previewImage(instance, settings).url,
      },
    )
  }
  if (page.breadcrumbs.length > 1) {
    result.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: page.breadcrumbs.map((crumb, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: crumb.name,
        item: i === page.breadcrumbs.length - 1 ? url : localizedHref(settings.origin, crumb.path, page.locale),
      })),
    })
  }
  return result
}

function meta(key: "name" | "property", name: string, content: string): string {
  return `<meta ${key}="${name}" content="${escapeAttribute(content)}">`
}

function link(rel: string, href: string, hreflang?: string): string {
  return `<link rel="${rel}"${hreflang ? ` hreflang="${hreflang}"` : ""} href="${escapeAttribute(href)}">`
}

export function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}
