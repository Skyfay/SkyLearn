import { files } from "../../content"

/** The content comes with the app, so it works without a network. */
export async function getJson<T>(path: string): Promise<T> {
  const file = files[path]
  if (!file) throw new Error(`${path} is not part of the app`)
  return file() as T
}
