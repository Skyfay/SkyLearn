// Renders brand/og-image.html into public/og.png (1200 × 630), the link preview of instances that
// keep the SkyLearn name and logo (src/worker/seo/head.ts). Run after changing the page or the logo.

import path from "node:path"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"

const root = path.resolve(import.meta.dirname, "../..")
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.goto(pathToFileURL(path.join(root, "brand/og-image.html")).href)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(root, "public/og.png"), type: "png" })
  console.log("Wrote public/og.png")
} finally {
  await browser.close()
}
