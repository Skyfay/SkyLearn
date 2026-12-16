// Rejects passwords that appear in known data breaches (Have I Been Pwned, k-anonymity API):
// only the first 5 hex characters of the password's SHA-1 leave the Worker, and padding hides
// the size of the answer. If the service is unreachable the check is skipped (logged), so an
// outage there does not block sign-ups.

const RANGE_URL = "https://api.pwnedpasswords.com/range/"
const TIMEOUT_MS = 3000

export async function isPwnedPassword(password: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password))
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase()
  const prefix = hex.slice(0, 5)
  const suffix = hex.slice(5)
  try {
    const response = await fetcher(RANGE_URL + prefix, {
      headers: { "Add-Padding": "true", "User-Agent": "SkyLearn" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const body = await response.text()
    for (const line of body.split("\n")) {
      const [candidate, count] = line.trim().split(":")
      if (candidate === suffix && Number(count) > 0) return true
    }
    return false
  } catch (error) {
    console.warn("Pwned password check skipped:", error instanceof Error ? error.message : error)
    return false
  }
}
