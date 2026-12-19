// Request bodies are read with a byte limit before anything parses them: the Workers runtime only
// caps a body at the plan's size (100 MB and more), and parsing JSON takes many times its size in
// memory, so a few megabytes sent before sign-in could exhaust an isolate.

/** The request's body if it stays within `max` bytes, else null; stops reading as soon as it is over. */
export async function readBoundedBody(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}
