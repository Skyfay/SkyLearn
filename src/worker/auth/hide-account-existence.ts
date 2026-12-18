const REVEALING = new Set(["account_not_linked", "signup_disabled"])

/**
 * A failed provider callback says "account_not_linked" when some account has the email the
 * provider sent and "signup_disabled" when none has. Providers may hand out emails nobody
 * confirmed, so both become one code, or the redirect would tell which addresses are registered.
 * Every "error" parameter counts: the error URL a client passes may already carry one, and Better
 * Auth then appends its own after it.
 */
export function hideAccountExistence(response: Response): Response {
  const location = response.headers.get("Location")
  if (!location || response.status < 300 || response.status >= 400) return response
  const url = new URL(location, "http://placeholder")
  if (!url.searchParams.getAll("error").some((error) => REVEALING.has(error))) return response
  url.searchParams.delete("error")
  url.searchParams.delete("error_description")
  url.searchParams.set("error", "provider_not_linked")
  const headers = new Headers(response.headers)
  headers.set("Location", location.startsWith("/") ? url.pathname + url.search + url.hash : url.toString())
  return new Response(response.body, { status: response.status, headers })
}
