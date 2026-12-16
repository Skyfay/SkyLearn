/** IPv4 as is; IPv6 by its /64, since one connection usually holds a whole /64. */
export function limiterKey(ip: string | undefined): string {
  if (!ip) return "local"
  if (!ip.includes(":")) return ip
  // An IPv4 address written as IPv6 (::ffff:192.0.2.1) is the same client as the IPv4 address.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip)
  if (mapped) return mapped[1]
  const [head, tail = ""] = ip.split("::")
  const left = head ? head.split(":") : []
  const right = tail ? tail.split(":") : []
  const groups = ip.includes("::") ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`
}
