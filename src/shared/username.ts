// Usernames are public handles (the public profile at /user/<name>, later shared packs). Login never uses them.
// Stored lower case, so uniqueness is case-insensitive: "Manu" and "manu" are the same name.

export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 20
/** Days between two username changes once setup is complete. */
export const USERNAME_CHANGE_INTERVAL_DAYS = 30

// Letters and digits, single "_" or "-" between them (not at the start or end, never two in a row).
const USERNAME_PATTERN = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/

// Names that could pass for the service, its staff or a route. Admins may still take them.
const RESERVED = new Set([
  "about", "abuse", "account", "accounts", "admin", "administrator", "anonymous", "anthropic", "api", "app", "auth",
  "billing", "blog", "claude", "contact", "dashboard", "default", "delete", "everyone", "guest", "help", "home",
  "info", "learn", "legal", "login", "logout", "mail", "me", "mod", "moderator", "new", "no_reply",
  "noreply", "null", "official", "owner", "postmaster", "privacy", "profile", "register", "root",
  "security", "settings", "signin", "signout", "signup", "sky", "skyauth", "staff", "stats",
  "status", "support", "system", "team", "terms", "test", "undefined", "user", "users", "webmaster",
  "welcome", "www",
])
const RESERVED_PARTS = ["skylearn", "admin", "support"]

export type UsernameProblem = "too_short" | "too_long" | "invalid_characters" | "reserved"

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase()
}

/**
 * Checks a normalized username; null means it may be used (uniqueness is checked by the database).
 * Admins may take reserved names.
 */
export function checkUsername(username: string, { allowReserved = false } = {}): UsernameProblem | null {
  if (username.length < USERNAME_MIN_LENGTH) return "too_short"
  if (username.length > USERNAME_MAX_LENGTH) return "too_long"
  if (!USERNAME_PATTERN.test(username)) return "invalid_characters"
  if (!allowReserved && (RESERVED.has(username) || RESERVED_PARTS.some((part) => username.includes(part)))) return "reserved"
  return null
}

/** When the next change is allowed, or null if it is allowed now. */
export function nextUsernameChange(changedAt: Date | null, now = new Date()): Date | null {
  if (!changedAt) return null
  const next = new Date(changedAt.getTime() + USERNAME_CHANGE_INTERVAL_DAYS * 86_400_000)
  return next > now ? next : null
}
