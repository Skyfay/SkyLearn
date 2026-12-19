import { describe, expect, it } from "vitest"
import { browserOf, browserVersionOf, systemOf, systemVersionOf } from "./user-agent"

const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
const WIN_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86"
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"
const ANDROID_REDUCED = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
const LINUX_FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"

describe("user agents", () => {
  it("names browser and system", () => {
    expect([browserOf(MAC_CHROME), systemOf(MAC_CHROME)]).toEqual(["Chrome", "macOS"])
    expect([browserOf(WIN_EDGE), systemOf(WIN_EDGE)]).toEqual(["Edge", "Windows"])
    expect([browserOf(IPHONE), systemOf(IPHONE)]).toEqual(["Safari", "iOS"])
    expect([browserOf(LINUX_FIREFOX), systemOf(LINUX_FIREFOX)]).toEqual(["Firefox", "Linux"])
    expect([browserOf("curl/8.0"), systemOf("curl/8.0")]).toEqual([null, null])
  })

  it("reads the browser's major version", () => {
    expect(browserVersionOf(MAC_CHROME)).toBe("131")
    expect(browserVersionOf(WIN_EDGE)).toBe("131")
    expect(browserVersionOf(IPHONE)).toBe("18.2")
    expect(browserVersionOf(LINUX_FIREFOX)).toBe("133")
  })

  it("gives a system version only where browsers still report it", () => {
    expect(systemVersionOf(IPHONE)).toBe("18.2")
    expect(systemVersionOf(MAC_CHROME)).toBeNull()
    expect(systemVersionOf(WIN_EDGE)).toBeNull()
    expect(systemVersionOf(ANDROID_REDUCED)).toBeNull()
    expect(systemVersionOf("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36")).toBe("15")
  })
})
