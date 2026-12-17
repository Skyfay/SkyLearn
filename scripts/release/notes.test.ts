import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  UNRELEASED_LINE,
  bumpOf,
  changelogSection,
  coAuthors,
  loginFromEmail,
  reportedBy,
  thanksOf,
  dateIn,
  entriesOf,
  labelProblem,
  mergedPullRequests,
  notices,
  beforeUpdating,
  nextVersion,
  dockerSection,
  renderBody,
  renderChangelogPage,
  renderInitialBody,
  sections,
  stampBody,
  titleProblem,
  type ChangelogConfig,
  type PullRequest,
} from "./notes"

const config = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "../../.github/changelog.json"), "utf8"),
) as ChangelogConfig
const repo = "Skyfay/SkyLearn"

function pr(number: number, title: string, labels: string[], extra: Partial<PullRequest> = {}): PullRequest {
  const prefixed = labels.map((l) => (l.startsWith("area:") ? l : `changelog: ${l}`))
  return { number, title, body: null, labels: prefixed, author: "Skyfay", contributors: [], issues: [], headRef: `skyfay/b${number}`, baseRef: "dev", ...extra }
}

describe("mergedPullRequests", () => {
  it("reads merge commits of pull requests oldest first and skips other merges", () => {
    expect(
      mergedPullRequests([
        "Merge pull request #40 from Skyfay/dev",
        "Merge remote-tracking branch 'origin/dev' into skyfay/x",
        "Merge pull request #35 from Skyfay/skyfay/turnstile-switch",
        "Merge pull request #34 from Skyfay/skyfay/account-menu",
        "Merge pull request #34 from Skyfay/skyfay/account-menu",
      ]),
    ).toEqual([34, 35, 40])
  })
})

describe("labels", () => {
  it("accepts only prefixed changelog labels, issue labels do not count", () => {
    expect(labelProblem(["changelog: feature"], config)).toBeNull()
    expect(labelProblem(["changelog: internal", "area:web"], config)).toBeNull()
    expect(labelProblem(["feature", "bug", "more votes needed"], config)).toContain("changelog: feature")
  })

  it("every label in the config is unique", () => {
    const names = [...config.categories.map((c) => c.label), ...config.hidden.map((h) => h.label)]
    expect(new Set(names).size).toBe(names.length)
    expect(names.every((n) => n.startsWith("changelog: "))).toBe(true)
  })
})

describe("changelogSection", () => {
  it("takes the bullets under ## Changelog up to the next heading, without comments", () => {
    const body = "Intro\n\n## Changelog\n<!-- one line per change -->\n- First line\n* Second line\n\nnot a bullet\n## Tests\n- not this"
    expect(changelogSection(body)).toEqual(["First line", "Second line"])
  })

  it("is empty without the section or with only the template comment", () => {
    expect(changelogSection("## Summary\n- a")).toEqual([])
    expect(changelogSection("## Changelog\n<!-- - example -->\n")).toEqual([])
    expect(changelogSection(null)).toEqual([])
  })
})

describe("entriesOf", () => {
  it("uses the title, adds area, link and thanks an outside author", () => {
    expect(entriesOf(pr(31, "Add a space collection", ["content", "area:web"], { author: "someone" }), config, repo, "Skyfay")).toEqual([
      "- **web**: Add a space collection Thanks @someone ([#31](https://github.com/Skyfay/SkyLearn/pull/31))",
    ])
  })

  it("prefers the changelog section of the body and does not thank the owner or bots", () => {
    const body = "## Changelog\n- One\n- Two"
    expect(entriesOf(pr(5, "Title", ["fix"], { body }), config, repo, "skyfay")).toEqual([
      "- One ([#5](https://github.com/Skyfay/SkyLearn/pull/5))",
      "- Two ([#5](https://github.com/Skyfay/SkyLearn/pull/5))",
    ])
    expect(entriesOf(pr(6, "Bump deps", ["fix"], { author: "renovate[bot]" }), config, repo, "Skyfay")[0]).not.toContain("Thanks")
  })
})

describe("sections and versions", () => {
  const prs = [
    pr(1, "Fix the map", ["fix"]),
    pr(2, "Add flags", ["feature"]),
    pr(3, "Tidy CI", ["internal"]),
    pr(4, "Something", []),
    pr(5, "Release", [], { headRef: "dev", baseRef: "main" }),
    pr(6, "Harden sign-in", ["security", "fix"]),
  ]

  it("orders sections by the config, hides internal and release pull requests, puts unlabeled last", () => {
    const list = sections(prs, config, repo, "Skyfay")
    expect(list.map((s) => s.title)).toEqual(["🔒 Security", "✨ Features", "🐛 Bug Fixes", "Other Changes"])
    expect(list.flatMap((s) => s.entries).join("\n")).not.toMatch(/Tidy CI|Release/)
  })

  it("takes the largest bump, nothing when only internal work was merged", () => {
    expect(bumpOf(sections(prs, config, repo, "Skyfay"))).toBe("minor")
    expect(bumpOf(sections([pr(1, "a", ["fix"])], config, repo, "Skyfay"))).toBe("patch")
    expect(bumpOf(sections([pr(1, "a", ["breaking"]), pr(2, "b", ["fix"])], config, repo, "Skyfay"))).toBe("major")
    expect(bumpOf(sections([pr(3, "Tidy CI", ["internal"])], config, repo, "Skyfay"))).toBeNull()
  })

  it("sorts entries by area, then by number", () => {
    const list = sections([pr(9, "b", ["fix", "area:web"]), pr(2, "a", ["fix", "area:server"]), pr(1, "c", ["fix", "area:web"])], config, repo, "Skyfay")
    expect(list[0].entries.map((e) => e.slice(0, 14))).toEqual(["- **server**: ", "- **web**: c (", "- **web**: b ("])
  })

  it("counts versions up", () => {
    expect(nextVersion("v0.3.1", "patch")).toBe("0.3.2")
    expect(nextVersion("0.3.1", "minor")).toBe("0.4.0")
    expect(nextVersion("v1.2.3", "major")).toBe("2.0.0")
    expect(() => nextVersion("latest", "patch")).toThrow()
  })
})

describe("release body", () => {
  it("starts with the placeholder until publishing stamps the date", () => {
    const body = renderBody(sections([pr(2, "Add flags", ["feature"])], config, repo, "Skyfay"), "v0.2.0")
    expect(body).toBe(`${UNRELEASED_LINE}\n\n### ✨ Features\n\n- Add flags ([#2](https://github.com/Skyfay/SkyLearn/pull/2))\n\n${dockerSection("v0.2.0")}\n`)
    expect(stampBody(body, "2026-12-17").split("\n")[0]).toBe("*Released: 2026-12-17*")
  })

  it("dates in the configured time zone", () => {
    expect(dateIn("Europe/Zurich", new Date("2026-12-17T23:30:00Z"))).toBe("2026-12-18")
  })
})

describe("titleProblem", () => {
  it("accepts a plain imperative title", () => {
    expect(titleProblem("Show the release date in the notes")).toBeNull()
    expect(titleProblem("Add flag packs: Europe and Asia")).toBeNull()
  })

  it("refuses type prefixes, bracket tags, a full stop and long titles", () => {
    expect(titleProblem("feat: add flags")).toContain("prefix")
    expect(titleProblem("fix(web)!: map")).toContain("prefix")
    expect(titleProblem("[WIP] Add flags")).toContain("brackets")
    expect(titleProblem("Add flags.")).toContain("full stop")
    expect(titleProblem("A".repeat(91))).toContain("90")
  })
})

describe("Docker section", () => {
  it("names the image, its other tags and the platforms like DBackup and SkySend", () => {
    expect(dockerSection("v1.4.2")).toBe(
      "### 🐳 Docker\n\n- **Image**: `skyfay/skylearn:v1.4.2`\n- **Also tagged as**: `latest`, `v1`\n- **Platforms**: linux/amd64, linux/arm64",
    )
    expect(dockerSection("0.3.0")).toContain("`skyfay/skylearn:v0.3.0`")
    expect(dockerSection("0.3.0")).toContain("- **Also tagged as**: `latest`\n")
  })
})

describe("first release", () => {
  it("is the placeholder line and the overview", () => {
    expect(renderInitialBody("First version.\n\n", "v0.1.0")).toBe(`${UNRELEASED_LINE}\n\nFirst version.\n\n${dockerSection("v0.1.0")}\n`)
  })
})

describe("thanks", () => {
  it("thanks commit authors, co-authors and reporters once, never maintainers or bots", () => {
    const body = "Fixes the leak.\n\nReported-by: @simonerni, @Skyfay\n<!-- Reported-by: @hidden -->"
    const p = pr(7, "Close the leak", ["security"], { body, contributors: ["MicLieg", "skyfay", "dependabot[bot]", "micLieg"] })
    expect(thanksOf(p, config, "Skyfay")).toEqual(["MicLieg", "simonerni"])
    expect(entriesOf(p, config, repo, "Skyfay")[0]).toMatch(/ Thanks @MicLieg, @simonerni \(\[#7\]\(https:\/\/github.com\/Skyfay\/SkyLearn\/pull\/7\)\)$/)
  })

  it("reads logins from Reported-by lines and GitHub noreply co-authors", () => {
    expect(reportedBy("reported-by: @a-b\nReported-by: someone without at")).toEqual(["a-b"])
    expect(loginFromEmail("12345+MicLieg@users.noreply.github.com")).toBe("MicLieg")
    expect(loginFromEmail("someone@example.com")).toBeNull()
    expect(coAuthors("Fix it\n\nCo-authored-by: Mic <1+MicLieg@users.noreply.github.com>\nCo-authored-by: X <x@example.com>")).toEqual(["MicLieg"])
  })
})

describe("lines like DBackup and SkySend", () => {
  const issue = { number: 88, url: "https://github.com/Skyfay/SkyLearn/issues/88" }

  it("links the closed issue first and the pull request with the thanks", () => {
    const outside = pr(118, "Cap the storage", ["feature", "area:server"], { author: "MicLieg", issues: [issue] })
    expect(entriesOf(outside, config, repo, "Skyfay")).toEqual([
      "- **server**: Cap the storage ([#88](https://github.com/Skyfay/SkyLearn/issues/88)) Thanks @MicLieg ([#118](https://github.com/Skyfay/SkyLearn/pull/118))",
    ])
    expect(entriesOf(pr(119, "Render HTML in notes", ["feature"], { issues: [issue] }), config, repo, "Skyfay")).toEqual([
      "- Render HTML in notes ([#88](https://github.com/Skyfay/SkyLearn/issues/88))",
    ])
  })
})

describe("before updating", () => {
  const breaking = "Intro\n\n## Before updating\n\nRename `A` to `B`\nin your vars.\n\n## Testing\n- e2e"

  it("reads the section as one paragraph, also as Upgrade notes", () => {
    expect(beforeUpdating(breaking)).toBe("Rename `A` to `B` in your vars.")
    expect(beforeUpdating("### Upgrade notes\nBack up first.")).toBe("Back up first.")
    expect(beforeUpdating("## Before updating\n<!-- nothing yet -->\n")).toBeNull()
  })

  it("puts breaking notices first and asks breaking pull requests for the section", () => {
    const prs = [pr(1, "a", ["feature"], { body: "## Before updating\nMigrate once." }), pr(2, "b", ["breaking"], { body: breaking })]
    expect(notices(prs)).toEqual(["> ⚠️ **Breaking:** Rename `A` to `B` in your vars.", "> ⚠️ **Before updating:** Migrate once."])
    expect(labelProblem(["changelog: breaking"], config, "no section")).toContain("Before updating")
    expect(labelProblem(["changelog: breaking"], config, breaking)).toBeNull()
  })

  it("stands between the date and the first section", () => {
    const body = renderBody(sections([pr(2, "Add flags", ["feature"])], config, repo, "Skyfay"), "v0.2.0", ["> ⚠️ **Before updating:** Back up."])
    expect(body.split("\n").slice(0, 5)).toEqual([UNRELEASED_LINE, "", "> ⚠️ **Before updating:** Back up.", "", "### ✨ Features"])
  })
})

describe("changelog page", () => {
  it("lists releases newest first with the title after the tag, inside v-pre", () => {
    const page = renderChangelogPage([
      { tag: "v0.2.0", name: "v0.2.0 - Space & Chemistry", body: "*Released: 2026-12-20*\n\n### ✨ Features\n\n- {{ x }}" },
      { tag: "v0.1.0", name: "v0.1.0", body: "*Released: 2026-12-18*" },
    ])
    expect(page).toContain("::: v-pre\n\n## v0.2.0 - Space & Chemistry\n\n*Released: 2026-12-20*")
    expect(page.indexOf("## v0.2.0")).toBeLessThan(page.indexOf("## v0.1.0"))
    expect(page).toContain("## v0.1.0\n")
    expect(page.trimEnd().endsWith(":::")).toBe(true)
    expect(renderChangelogPage([])).toContain("No release yet.")
    expect(renderChangelogPage([{ tag: "v1.0.0", name: null, body: "- Allow <details> and `<kbd>`" }])).toContain("- Allow &lt;details> and `<kbd>`")
  })
})
