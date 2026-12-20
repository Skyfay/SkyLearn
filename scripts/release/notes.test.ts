import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  addToChangelog,
  notesFromChangelog,
  bumpOf,
  changelogSection,
  compareVersions,
  resolveVersion,
  withVersion,
  coAuthors,
  loginFromEmail,
  reportedBy,
  thanksOf,
  dateIn,
  entriesOf,
  labelProblem,
  mergedPullRequests,
  notices,
  withoutComments,
  beforeUpdating,
  nextVersion,
  dockerSection,
  renderBody,
  renderInitialBody,
  sections,
  splitTitle,
  titleProblem,
  type ChangelogConfig,
  type PullRequest,
} from "./notes"

const config = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "../../.github/changelog.json"), "utf8"),
) as ChangelogConfig
const repo = "Skyfay/SkyLearn"

function pr(number: number, title: string, labels: string[], extra: Partial<PullRequest> = {}): PullRequest {
  const prefixed = labels.map((l) => (l.includes(" ") ? l : `changelog: ${l}`))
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
    expect(labelProblem(["changelog: internal", "good first issue"], config)).toBeNull()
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

describe("withoutComments", () => {
  it("removes comments, also one hidden inside another", () => {
    expect(withoutComments("a<!-- x -->b")).toBe("ab")
    expect(withoutComments("a<!<!-- x -->-- y -->b")).toBe("ab")
  })
})

describe("entriesOf", () => {
  it("uses the title, adds scope, link and thanks an outside author", () => {
    expect(entriesOf(pr(31, "packs: Add a space collection", ["content"], { author: "someone" }), config, repo, "Skyfay")).toEqual([
      "- **packs**: Add a space collection Thanks @someone ([#31](https://github.com/Skyfay/SkyLearn/pull/31))",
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

  it("groups entries by scope in config order, then by number", () => {
    const list = sections([pr(9, "stats: B", ["fix"]), pr(2, "account: A", ["fix"]), pr(1, "learning: C", ["fix"]), pr(3, "stats: D", ["fix"])], config, repo, "Skyfay")
    expect(list[0].entries.map((e) => e.split(" (")[0])).toEqual(["- **learning**: C", "- **stats**: D", "- **stats**: B", "- **account**: A"])
  })

  it("counts versions up", () => {
    expect(nextVersion("v0.3.1", "patch")).toBe("0.3.2")
    expect(nextVersion("0.3.1", "minor")).toBe("0.4.0")
    expect(nextVersion("v1.2.3", "major")).toBe("2.0.0")
    expect(() => nextVersion("latest", "patch")).toThrow()
  })
})

describe("release body", () => {
  it("starts with the date of the release", () => {
    const body = renderBody(sections([pr(2, "Add flags", ["feature"])], config, repo, "Skyfay"), "v0.2.0", "2026-12-17")
    expect(body).toBe(`*Released: 2026-12-17*\n\n### ✨ Features\n\n- Add flags ([#2](https://github.com/Skyfay/SkyLearn/pull/2))\n\n${dockerSection("v0.2.0")}\n`)
  })

  it("dates in the configured time zone", () => {
    expect(dateIn("Europe/Zurich", new Date("2026-12-17T23:30:00Z"))).toBe("2026-12-18")
  })
})

describe("scopes in titles", () => {
  const feature = ["changelog: feature"]
  const internal = ["changelog: internal"]

  it("accepts a known scope with a capitalised text", () => {
    expect(titleProblem("learning: Show the due forecast", feature, config)).toBeNull()
    expect(titleProblem("self-hosting: Add flag packs: Europe and Asia", feature, config)).toBeNull()
    expect(titleProblem("ci: Split the workflows", internal, config)).toBeNull()
    expect(titleProblem("learning: Tidy the session code", internal, config)).toBeNull()
  })

  it("refuses titles without or with an unknown scope, and internal scopes on visible changes", () => {
    expect(titleProblem("Show the due forecast", feature, config)).toContain("Start the title with a scope")
    expect(titleProblem("feat: Add flags", feature, config)).toContain("Unknown scope `feat`")
    expect(titleProblem("fix(web)!: Map", feature, config)).toContain("Start the title with a scope")
    expect(titleProblem("ci: Split the workflows", feature, config)).toContain("only for pull requests labelled changelog: internal")
  })

  it("refuses a lower-case text, bracket tags, a full stop and long titles", () => {
    expect(titleProblem("learning: show it", feature, config)).toContain("capital")
    expect(titleProblem("learning: [WIP] Add flags", feature, config)).toContain("brackets")
    expect(titleProblem("packs: Add flags.", feature, config)).toContain("full stop")
    expect(titleProblem(`packs: ${"A".repeat(90)}`, feature, config)).toContain("90")
  })

  it("splits the scope off and keeps unknown prefixes as text", () => {
    expect(splitTitle("stats: Show gems", config)).toEqual({ scope: "stats", text: "Show gems" })
    expect(splitTitle("Note: something", config)).toEqual({ scope: null, text: "Note: something" })
  })

  it("prefixes every line with the scope, a changelog line may bring its own", () => {
    const body = "## Changelog\n- Show gems\n- account: Keep the theme"
    expect(entriesOf(pr(5, "stats: Rework the page", ["feature"], { body }), config, repo, "Skyfay")).toEqual([
      "- **stats**: Show gems ([#5](https://github.com/Skyfay/SkyLearn/pull/5))",
      "- **account**: Keep the theme ([#5](https://github.com/Skyfay/SkyLearn/pull/5))",
    ])
  })

  it("every scope id is unique and a valid title prefix", () => {
    const ids = [...config.scopes, ...config.internalScopes].map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(splitTitle(`${id}: X`, config).scope).toBe(id)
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
  it("is the date line and the overview", () => {
    expect(renderInitialBody("First version.\n\n", "v0.1.0", "2026-12-20")).toBe(`*Released: 2026-12-20*\n\nFirst version.\n\n${dockerSection("v0.1.0")}\n`)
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
    const outside = pr(118, "self-hosting: Cap the storage", ["feature"], { author: "MicLieg", issues: [issue] })
    expect(entriesOf(outside, config, repo, "Skyfay")).toEqual([
      "- **self-hosting**: Cap the storage ([#88](https://github.com/Skyfay/SkyLearn/issues/88)) Thanks @MicLieg ([#118](https://github.com/Skyfay/SkyLearn/pull/118))",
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
    const body = renderBody(sections([pr(2, "Add flags", ["feature"])], config, repo, "Skyfay"), "v0.2.0", "2026-12-20", ["> ⚠️ **Before updating:** Back up."])
    expect(body.split("\n").slice(0, 5)).toEqual(["*Released: 2026-12-20*", "", "> ⚠️ **Before updating:** Back up.", "", "### ✨ Features"])
  })
})

describe("changelog page", () => {
  const empty = "---\noutline: [2, 2]\n---\n\n# Changelog\n\nAll notable changes.\n\nNo release yet.\n"

  it("puts a new release on top inside v-pre and replaces one of the same version", () => {
    let page = addToChangelog(empty, "v0.1.0", "*Released: 2026-12-18*\n\nFirst.\n")
    expect(page).not.toContain("No release yet.")
    page = addToChangelog(page, "v0.2.0", "*Released: 2026-12-19*\n\n### ✨ Features\n\n- {{ x }}\n")
    page = addToChangelog(page, "v0.2.0", "*Released: 2026-12-20*\n\n### ✨ Features\n\n- {{ y }}\n")
    expect(page).toContain("::: v-pre\n\n## v0.2.0\n\n*Released: 2026-12-20*")
    expect(page).not.toContain("{{ x }}")
    expect(page.indexOf("## v0.2.0")).toBeLessThan(page.indexOf("## v0.1.0"))
    expect(page.match(/## v0\.2\.0/g)).toHaveLength(1)
    expect(page.trimEnd().endsWith(":::")).toBe(true)
    expect(addToChangelog(empty, "v1.0.0", "- Allow <details> and `<kbd>`")).toContain("- Allow &lt;details> and `<kbd>`")
  })

  it("gives the notes of one release without heading and date, with < restored", () => {
    let page = addToChangelog(empty, "v0.1.0", "*Released: 2026-12-18*\n\nFirst.\n")
    page = addToChangelog(page, "v0.2.0", "*Released: 2026-12-19*\n\n- Allow <details> and `&lt;kbd>`\n")
    expect(notesFromChangelog(page, "v0.2.0")).toBe("- Allow <details> and `&lt;kbd>`\n")
    expect(notesFromChangelog(page, "v0.1.0")).toBe("First.\n")
    expect(notesFromChangelog(page, "v0.3.0")).toBeNull()
    expect(notesFromChangelog(empty, "v0.1.0")).toBeNull()
  })
})

describe("versions", () => {
  it("compares versions, a suffix before its release", () => {
    expect(compareVersions("1.0.0", "v0.9.9")).toBeGreaterThan(0)
    expect(compareVersions("1.0.0-beta.1", "1.0.0")).toBeLessThan(0)
    expect(compareVersions("v1.2.0", "1.2.0")).toBe(0)
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0)
  })

  it("resolves what set asks for and keeps the rest of package.json", () => {
    expect(resolveVersion("minor", "1.4.2")).toBe("1.5.0")
    expect(resolveVersion("v2.0.0-beta.1", "1.4.2")).toBe("2.0.0-beta.1")
    expect(() => resolveVersion("next", "1.4.2")).toThrow()
    expect(withVersion('{\n  "name": "x",\n  "version": "1.0.0",\n  "dependencies": { "a": "1.0.0" }\n}\n', "1.1.0")).toBe(
      '{\n  "name": "x",\n  "version": "1.1.0",\n  "dependencies": { "a": "1.0.0" }\n}\n',
    )
    expect(() => withVersion('{ "name": "x" }', "1.0.0")).toThrow()
  })
})
