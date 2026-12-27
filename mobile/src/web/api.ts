/** The app does not talk to a server yet. */
export async function apiFetch(): Promise<never> {
  throw new Error("There is no server")
}
