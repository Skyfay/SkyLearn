import { queryOptions } from "@tanstack/react-query"
import type { LegalKind, LegalLink, LegalLinks, LegalPage } from "@shared/legal"
import { apiFetch, type ApiError } from "./api"

// The instance's privacy policy and imprint: an external link (PRIVACY_URL, IMPRINT_URL, or one admins
// set) or the page admins wrote (/privacy, /imprint).

export const legalLinksQuery = queryOptions({
  queryKey: ["legal"],
  queryFn: async (): Promise<LegalLinks | null> => (await apiFetch<LegalLinks>("/api/legal")).data,
  staleTime: 5 * 60_000,
})

export function legalPageQuery(kind: LegalKind, locale: string) {
  return queryOptions({
    queryKey: ["legal", kind, locale],
    queryFn: async (): Promise<LegalPage | null> => {
      const { data, error } = await apiFetch<LegalPage>(`/api/legal/${kind}?locale=${encodeURIComponent(locale)}`)
      if (error?.status === 404) return null
      if (error) throw error
      return data
    },
  })
}

/** Where a page's link goes: the external URL, our own route, or nowhere (null). */
export function legalHref(links: LegalLinks | null | undefined, kind: LegalKind): { external: string } | { route: `/${LegalKind}` } | null {
  const entry = links?.[kind]
  if (!entry) return null
  if (entry.url) return { external: entry.url }
  return entry.locales.length ? { route: `/${kind}` } : null
}

export const adminLegalQuery = queryOptions({
  queryKey: ["admin", "legal"],
  queryFn: async () => {
    const { data, error } = await apiFetch<{ pages: LegalPage[]; links: LegalLink[] }>("/api/admin/legal")
    if (error) throw error
    return data
  },
  retry: false,
})

export async function saveLegalPage(kind: LegalKind, locale: string, body: string): Promise<ApiError | null> {
  const { error } = await apiFetch<{ ok: true }>(`/api/admin/legal/${kind}/${locale}`, { body: { body } })
  return error
}

/** Links a page elsewhere; an empty URL removes the link. */
export async function saveLegalLink(kind: LegalKind, url: string): Promise<ApiError | null> {
  const { error } = await apiFetch<{ ok: true }>(`/api/admin/legal/${kind}/link`, { body: { url } })
  return error
}
