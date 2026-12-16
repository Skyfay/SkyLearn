import { describe, expect, it } from "vitest"
import { limiterKey } from "./limiter-key"

describe("limiterKey", () => {
  it("keeps IPv4 addresses", () => {
    expect(limiterKey("203.0.113.7")).toBe("203.0.113.7")
  })
  it("groups IPv6 addresses by /64", () => {
    expect(limiterKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64")
    expect(limiterKey("2001:DB8:1:2::1")).toBe("2001:db8:1:2::/64")
    expect(limiterKey("2001:db8::1")).toBe("2001:db8:0:0::/64")
    expect(limiterKey("2001:0db8:0001:0002::ffff")).toBe("2001:db8:1:2::/64")
  })
  it("treats IPv4-mapped IPv6 as IPv4", () => {
    expect(limiterKey("::ffff:203.0.113.7")).toBe("203.0.113.7")
    expect(limiterKey("::FFFF:203.0.113.7")).toBe("203.0.113.7")
  })
  it("falls back for a missing header", () => {
    expect(limiterKey(undefined)).toBe("local")
  })
})
