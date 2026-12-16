// Recovery codes restore access without email: one code replaces every sign-in method of the
// account (see finishSetup in skylearn-plugin.ts). Ten codes, each used once.
//
// A code has 12 characters from a 32-letter alphabet (60 random bits), shown as xxxx-xxxx-xxxx.
// The database keeps only an HMAC keyed with BETTER_AUTH_SECRET, so a leaked table is useless
// without the Worker secret; at 60 bits a slow hash is not needed.

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz" // no i, l, o, u
export const RECOVERY_CODE_COUNT = 10
const CODE_LENGTH = 12

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
    // 256 is a multiple of 32, so taking the low five bits is unbiased.
    const raw = Array.from(bytes, (b) => ALPHABET[b & 31]).join("")
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`
  })
}

/** Accepts what people type: any case, spaces or dashes, and the look-alikes i/l → 1, o → 0. */
export function normalizeRecoveryCode(input: string): string | null {
  const code = input
    .toLowerCase()
    .replace(/[\s-]/g, "")
    .replace(/[il]/g, "1")
    .replace(/o/g, "0")
  if (code.length !== CODE_LENGTH) return null
  for (const ch of code) if (!ALPHABET.includes(ch)) return null
  return code
}

export async function hashRecoveryCode(secret: string, normalizedCode: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`recovery-code:${normalizedCode}`))
  return toHex(new Uint8Array(mac))
}

/** SHA-256 hex, used to key counters by email address without storing the address. */
export async function sha256Hex(value: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}
