// Which push subscriptions SkyLearn accepts, and whether Web Push is set up. No translations
// here, so the API routes and unit tests can use it without the message bundle.

/** Push services of the browsers; a subscription to any other host is refused. */
const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"]

export function pushConfigured(env: Env): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
}

/**
 * Whether an endpoint is a browser push service. Only https, only known hosts, so the Worker never
 * posts to an address a user made up. A local test instance (APP_URL on localhost) also accepts
 * a push service on localhost, for the end-to-end tests.
 */
export function isPushEndpoint(endpoint: string, env: Pick<Env, "APP_URL">): boolean {
  if (endpoint.length > 1024) return false
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.username || url.password) return false
  const local = (host: string) => host === "localhost" || host === "127.0.0.1"
  if (local(new URL(env.APP_URL).hostname) && local(url.hostname)) return url.protocol === "http:" || url.protocol === "https:"
  if (url.protocol !== "https:" || url.port) return false
  const host = url.hostname.toLowerCase()
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
}
