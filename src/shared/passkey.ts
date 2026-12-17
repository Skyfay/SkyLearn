/** Longest passkey name the app stores; longer names are refused. */
export const PASSKEY_NAME_MAX_LENGTH = 64

/** A passkey name is optional; when given it must have visible text and fit the limit. */
export function isValidPasskeyName(value: unknown): boolean {
  if (value === undefined) return true
  return typeof value === "string" && value.trim().length > 0 && value.length <= PASSKEY_NAME_MAX_LENGTH
}
