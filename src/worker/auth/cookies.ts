/**
 * Cookie names and attributes. On https every auth cookie is a `__Host-` cookie (Secure, Path=/, no
 * Domain), so no other subdomain of the site can set or shadow it. Better Auth knows only the
 * `__Secure-` prefix, so its own prefixing stays off and the name and Secure come from here.
 */
export function authCookieOptions(appUrl: URL) {
  const secure = appUrl.protocol === "https:"
  return {
    useSecureCookies: false,
    cookiePrefix: secure ? "__Host-better-auth" : "better-auth",
    defaultCookieAttributes: secure ? { secure: true, path: "/" } : {},
  }
}
