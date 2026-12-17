// A mail as the app writes it (Mail) and as a provider sends it (Envelope), plus the RFC 5322 text
// that SMTP needs. Pure, without Worker APIs.

export interface Mail {
  to: string
  subject: string
  text: string
  html?: string
}

/** A mail with its sender, ready for a provider. */
export interface Envelope extends Mail {
  from: { email: string; name: string }
  replyTo: string | null
}

/** Header text without characters that could break a header (line breaks, control characters). */
export function cleanHeaderText(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim()
}

/** A sender's display name: clean header text of at most 64 characters. */
export function cleanDisplayName(name: string): string {
  return cleanHeaderText(name).slice(0, 64)
}

/** "Name <address>" for APIs that take one string; the name is quoted when it needs to be. */
export function formatAddress(email: string, name: string): string {
  const clean = cleanDisplayName(name)
  if (!clean) return email
  const plain = /^[\p{L}\p{N} !#$%&'*+\-/=?^_`{|}~]+$/u.test(clean)
  return `${plain ? clean : `"${clean.replace(/["\\]/g, (ch) => `\\${ch}`)}"`} <${email}>`
}

const encoder = new TextEncoder()

function base64(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** A header value as an RFC 2047 encoded word when it is not plain printable ASCII. */
export function encodeHeader(value: string): string {
   
  if (/^[\x20-\x7e]*$/.test(value)) return value
  // Encoded words are limited to 75 characters; split on whole characters (not inside a UTF-8 sequence).
  const words: string[] = []
  let chunk = ""
  for (const ch of value) {
    if (encoder.encode(chunk + ch).length > 45) {
      words.push(chunk)
      chunk = ""
    }
    chunk += ch
  }
  if (chunk) words.push(chunk)
  return words.map((word) => `=?UTF-8?B?${base64(encoder.encode(word))}?=`).join("\r\n ")
}

function mimeAddress(email: string, name: string): string {
  const clean = cleanDisplayName(name)
  if (!clean) return `<${email}>`
   
  const ascii = /^[\x20-\x7e]*$/.test(clean)
  return `${ascii ? `"${clean.replace(/["\\]/g, (ch) => `\\${ch}`)}"` : encodeHeader(clean)} <${email}>`
}

/** Base64 body in lines of 76 characters. */
function base64Body(value: string): string {
  return base64(encoder.encode(value)).replace(/.{1,76}/g, "$&\r\n")
}

export interface MimeOptions {
  /** For Date and Message-ID; defaults to now and a random id. */
  date?: Date
  messageId?: string
  boundary?: string
}

/** The complete message (headers and body, CRLF line ends) for SMTP's DATA command. */
export function buildMime(envelope: Envelope, options: MimeOptions = {}): string {
  const domain = envelope.from.email.split("@")[1]
  const id = options.messageId ?? `${crypto.randomUUID()}@${domain}`
  const boundary = options.boundary ?? `=_${crypto.randomUUID().replaceAll("-", "")}`
  const headers = [
    `From: ${mimeAddress(envelope.from.email, envelope.from.name)}`,
    `To: <${envelope.to}>`,
    ...(envelope.replyTo ? [`Reply-To: <${envelope.replyTo}>`] : []),
    `Subject: ${encodeHeader(cleanHeaderText(envelope.subject) || "(no subject)")}`,
    `Date: ${(options.date ?? new Date()).toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${id}>`,
    "MIME-Version: 1.0",
  ]
  const part = (type: string, body: string) =>
    [`Content-Type: ${type}; charset=UTF-8`, "Content-Transfer-Encoding: base64", "", base64Body(body)].join("\r\n")
  if (!envelope.html) return [...headers, part("text/plain", envelope.text)].join("\r\n")
  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    part("text/plain", envelope.text),
    `--${boundary}`,
    part("text/html", envelope.html),
    `--${boundary}--`,
    "",
  ].join("\r\n")
}
