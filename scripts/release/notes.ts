// Pure parts of the release notes: which pull requests count, how they read, the next version and
// the release body. Everything that talks to git or GitHub is in cli.ts.

export type Bump = "major" | "minor" | "patch"

/**
 * The pull request body without HTML comments (the template's hints). Repeated until nothing is
 * left, so a comment hidden inside another one (`<!-<!-- -->- -->`) cannot survive the removal.
 */
export function withoutComments(body: string): string {
  let text = body
  for (;;) {
    const next = text.replace(/<!--[\s\S]*?-->/g, "")
    if (next === text) return text
    text = next
  }
}


export type Category = {
  label: string
  title: string
  bump: Bump
  color: string
  description: string
}

export type Scope = { id: string; description: string }

export type ChangelogConfig = {
  categories: Category[]
  hidden: { label: string; color: string; description: string }[]
  unlabeled: { title: string; bump: Bump }
  /** The scopes a title starts with, in the order the notes group them. */
  scopes: Scope[]
  /** Scopes only for pull requests labelled `changelog: internal`. */
  internalScopes: Scope[]
  /** GitHub logins that are never thanked, besides the repository owner. */
  maintainers: string[]
  /** The time zone of the release date. */
  timeZone: string
}

export type PullRequest = {
  number: number
  title: string
  body: string | null
  labels: string[]
  author: string
  /** Logins of everyone who wrote a commit of the pull request, co-authors included. */
  contributors: string[]
  /** The issues the pull request closes (GitHub's closing references). */
  issues: { number: number; url: string }[]
  headRef: string
  baseRef: string
}

/** Branches whose pull requests are releases or syncs, never changes of their own. */
export const LONG_LIVED_BRANCHES = ["dev", "main"]

const MERGE_SUBJECT = /^Merge pull request #(\d+) from /

/** Pull request numbers from merge commit subjects, oldest first, each once. */
export function mergedPullRequests(subjectsNewestFirst: string[]): number[] {
  const numbers: number[] = []
  for (const subject of [...subjectsNewestFirst].reverse()) {
    const match = MERGE_SUBJECT.exec(subject)
    if (match && !numbers.includes(Number(match[1]))) numbers.push(Number(match[1]))
  }
  return numbers
}

/** True for a pull request that is a change of its own (not dev → main or a sync of main into dev). */
export function isChange(pr: PullRequest): boolean {
  return !LONG_LIVED_BRANCHES.includes(pr.headRef)
}

/** The section of a pull request: a category, "hidden" or "unlabeled". The first category in config order wins. */
export function sectionOf(labels: string[], config: ChangelogConfig): Category | "hidden" | "unlabeled" {
  const category = config.categories.find((c) => labels.includes(c.label))
  if (category) return category
  if (config.hidden.some((h) => labels.includes(h.label))) return "hidden"
  return "unlabeled"
}

/** The label that marks a change users or operators must act on; it needs a "Before updating" section. */
export const BREAKING_LABEL = "changelog: breaking"

/** The message of the label check, or null when the labels are fine. */
export function labelProblem(labels: string[], config: ChangelogConfig, body: string | null = null): string | null {
  if (sectionOf(labels, config) === "unlabeled") {
    const names = [...config.categories.map((c) => c.label), ...config.hidden.map((h) => h.label)]
    return `Add one changelog label to this pull request: ${names.join(", ")}. See scripts/release/README.md.`
  }
  if (labels.includes(BREAKING_LABEL) && body !== null && !beforeUpdating(body)) {
    return "A breaking change needs a `## Before updating` section in the description: what breaks and what to do before or after updating."
  }
  return null
}

/**
 * The bullet lines of a `## Changelog` section in the pull request body, without their bullet.
 * Empty when there is no such section or it holds no bullets.
 */
export function changelogSection(body: string | null): string[] {
  if (!body) return []
  const lines = withoutComments(body).split(/\r?\n/)
  const start = lines.findIndex((line) => /^#{2,6}\s+changelog\s*$/i.test(line.trim()))
  if (start < 0) return []
  const entries: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line.trim())) break
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line)
    if (bullet) entries.push(bullet[1].trim())
  }
  return entries
}

/** The lines under a heading of the description (`## <name>`), up to the next heading, without comments. */
function sectionLines(body: string | null, heading: RegExp): string[] | null {
  if (!body) return null
  const lines = withoutComments(body).split(/\r?\n/)
  const start = lines.findIndex((line) => {
    const m = /^#{2,6}\s+(.+?)\s*$/.exec(line.trim())
    return m !== null && heading.test(m[1])
  })
  if (start < 0) return null
  const end = lines.findIndex((line, i) => i > start && /^#{1,6}\s/.test(line.trim()))
  return lines.slice(start + 1, end < 0 ? undefined : end)
}

/**
 * The text of a `## Before updating` (or `## Upgrade notes`) section: what someone running an
 * instance must know or do for this release, as one paragraph. Null when there is none.
 */
export function beforeUpdating(body: string | null): string | null {
  const lines = sectionLines(body, /^(before updating|upgrade notes)$/i)
  const text = lines?.map((l) => l.trim()).filter(Boolean).join(" ").trim()
  return text ? text : null
}

/** The notices at the top of a release, as in DBackup and SkySend: breaking changes first. */
export function notices(prs: PullRequest[]): string[] {
  const out: { breaking: boolean; text: string }[] = []
  for (const pr of prs.filter(isChange)) {
    const text = beforeUpdating(pr.body)
    if (text) out.push({ breaking: pr.labels.includes(BREAKING_LABEL), text })
  }
  return [...out.filter((n) => n.breaking), ...out.filter((n) => !n.breaking)].map(
    (n) => `> ⚠️ **${n.breaking ? "Breaking" : "Before updating"}:** ${n.text}`,
  )
}

/** `Reported-by: @a, @b` lines in the pull request body (for example a security report), as logins. */
export function reportedBy(body: string | null): string[] {
  if (!body) return []
  const text = withoutComments(body)
  return [...text.matchAll(/^\s*reported-by:\s*(.+)$/gim)].flatMap((m) => [...m[1].matchAll(/@([\w-]+(?:\[bot\])?)/g)].map((u) => u[1]))
}

/** The GitHub login of a co-author from the noreply address GitHub gives every account, or null. */
export function loginFromEmail(email: string): string | null {
  return /^(?:\d+\+)?([\w-]+)@users\.noreply\.github\.com$/i.exec(email.trim())?.[1] ?? null
}

/** `Co-authored-by:` trailers of a commit message, as logins where the address tells. */
export function coAuthors(message: string): string[] {
  return [...message.matchAll(/^co-authored-by:.*<([^>]+)>\s*$/gim)].map((m) => loginFromEmail(m[1])).filter((l): l is string => l !== null)
}

/** Everyone to thank for a pull request: its author, commit authors, co-authors and reporters, without maintainers and bots. */
export function thanksOf(pr: PullRequest, config: ChangelogConfig, owner: string): string[] {
  const skip = new Set([owner, ...config.maintainers].map((l) => l.toLowerCase()))
  const seen = new Set<string>()
  const out: string[] = []
  for (const login of [pr.author, ...pr.contributors, ...reportedBy(pr.body)]) {
    const key = login.toLowerCase()
    if (skip.has(key) || key.endsWith("[bot]") || seen.has(key)) continue
    seen.add(key)
    out.push(login)
  }
  return out
}

const TITLE_SCOPE = /^([a-z][a-z0-9-]*):\s+(.*)$/

/** The scope and the text of a title like `learning: Show the forecast`; scope null without a known one. */
export function splitTitle(title: string, config: ChangelogConfig): { scope: string | null; text: string } {
  const t = title.trim()
  const m = TITLE_SCOPE.exec(t)
  const known = [...config.scopes, ...config.internalScopes].some((s) => s.id === m?.[1])
  return m && known ? { scope: m[1], text: m[2].trim() } : { scope: null, text: t }
}

/** The changelog lines of one pull request, with its scope, the issues it closes and the thanks. */
export function entriesOf(pr: PullRequest, config: ChangelogConfig, repo: string, owner: string): string[] {
  const { scope, text: title } = splitTitle(pr.title, config)
  const link = `([#${pr.number}](https://github.com/${repo}/pull/${pr.number}))`
  // As in DBackup and SkySend: the issue it closes, then the thanks with the pull request. A line
  // with neither links the pull request, so every line leads somewhere.
  const issues = pr.issues.map((i) => ` ([#${i.number}](${i.url}))`).join("")
  const people = thanksOf(pr, config, owner)
  const thanks = people.length ? ` Thanks ${people.map((p) => `@${p}`).join(", ")} ${link}` : ""
  const tail = issues || thanks ? `${issues}${thanks}` : ` ${link}`
  const lines = changelogSection(pr.body).map((line) => splitTitle(line, config))
  // A line of the `## Changelog` section may name its own scope; otherwise it takes the title's.
  return (lines.length ? lines : [{ scope: null, text: title }]).map((line) => {
    const s = line.scope ?? scope
    return `- ${s ? `**${s}**: ` : ""}${line.text}${tail}`
  })
}

type Section = { title: string; bump: Bump; entries: string[] }

/** The visible sections in config order, the unlabeled pull requests last. Empty sections are left out. */
export function sections(prs: PullRequest[], config: ChangelogConfig, repo: string, owner: string): Section[] {
  const byTitle = new Map<string, Section & { prs: PullRequest[] }>()
  const order = [...config.categories.map((c) => ({ title: c.title, bump: c.bump })), config.unlabeled]
  for (const s of order) byTitle.set(s.title, { ...s, entries: [], prs: [] })
  for (const pr of prs.filter(isChange)) {
    const section = sectionOf(pr.labels, config)
    if (section === "hidden") continue
    byTitle.get(section === "unlabeled" ? config.unlabeled.title : section.title)!.prs.push(pr)
  }
  // Grouped by scope in the order of the config, unknown scopes last.
  const scopeRank = (pr: PullRequest) => {
    const i = config.scopes.findIndex((s) => s.id === splitTitle(pr.title, config).scope)
    return i < 0 ? config.scopes.length : i
  }
  return [...byTitle.values()]
    .filter((s) => s.prs.length)
    .map((s) => ({
      title: s.title,
      bump: s.bump,
      entries: [...s.prs]
        .sort((a, b) => scopeRank(a) - scopeRank(b) || a.number - b.number)
        .flatMap((pr) => entriesOf(pr, config, repo, owner)),
    }))
}

const RANK: Record<Bump, number> = { patch: 0, minor: 1, major: 2 }

/** The largest bump the sections ask for, or null when there is nothing to release. */
export function bumpOf(list: Section[]): Bump | null {
  return list.reduce<Bump | null>((max, s) => (max === null || RANK[s.bump] > RANK[max] ? s.bump : max), null)
}

/** `0.3.1` + minor → `0.4.0`. Accepts a leading `v`, returns without it. */
export function nextVersion(current: string, bump: Bump): string {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(current)
  if (!match) throw new Error(`Not a version: ${current}`)
  const [major, minor, patch] = match.slice(1, 4).map(Number)
  if (bump === "major") return `${major + 1}.0.0`
  if (bump === "minor") return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

/** The Docker image of a release on Docker Hub (.github/workflows/release.yml); also on ghcr.io/skyfay/skylearn. */
export const DOCKER_IMAGE = "skyfay/skylearn"

/**
 * The Docker section at the end of every release body, as in DBackup and SkySend: the image of the
 * version, its other tags (`latest`, and `vN` from v1 on) and the platforms.
 */
export function dockerSection(version: string): string {
  const tag = version.startsWith("v") ? version : `v${version}`
  const major = /^v(\d+)\./.exec(tag)?.[1]
  const others = ["latest", ...(major && major !== "0" ? [`v${major}`] : [])].map((t) => `\`${t}\``).join(", ")
  return ["### 🐳 Docker", "", `- **Image**: \`${DOCKER_IMAGE}:${tag}\``, `- **Also tagged as**: ${others}`, "- **Platforms**: linux/amd64, linux/arm64"].join("\n")
}

/** The body of a release: the date line, the sections and the Docker section. The title of the release is its version. */
export function renderBody(list: Section[], version: string, date: string, notes: string[] = []): string {
  const out = [releasedLine(date), ""]
  for (const n of notes) out.push(n, "")
  for (const s of list) out.push(`### ${s.title}`, "", ...s.entries, "")
  out.push(dockerSection(version))
  return out.join("\n").trimEnd() + "\n"
}

/** The body of the first release: the date line, a hand-written overview and the Docker section. */
export function renderInitialBody(overview: string, version: string, date: string): string {
  return `${releasedLine(date)}\n\n${overview.trim()}\n\n${dockerSection(version)}\n`
}

/**
 * The message of the title check, or null when the title can be a line in the release notes:
 * `<scope>: <Text>` with a scope of the config (an internal one only with `changelog: internal`),
 * the text starting with a capital letter, no tag in brackets, no full stop, at most 90 characters.
 */
export function titleProblem(title: string, labels: string[], config: ChangelogConfig): string | null {
  const t = title.trim()
  const internal = sectionOf(labels, config) === "hidden"
  const allowed = internal ? [...config.scopes, ...config.internalScopes] : config.scopes
  const list = allowed.map((s) => s.id).join(", ")
  const m = TITLE_SCOPE.exec(t)
  if (!m) return `Start the title with a scope, like \`learning: Show the due forecast\`. Scopes: ${list}. See CONTRIBUTING.md.`
  if (!allowed.some((s) => s.id === m[1])) {
    const onlyInternal = config.internalScopes.some((s) => s.id === m[1])
    return onlyInternal
      ? `The scope \`${m[1]}\` is only for pull requests labelled changelog: internal. Scopes: ${list}.`
      : `Unknown scope \`${m[1]}\`. Scopes: ${list}. See CONTRIBUTING.md.`
  }
  const text = m[2].trim()
  if (/^\[[^\]]*\]/.test(text)) return "Write the title without a tag in brackets."
  if (!/^[A-Z0-9`]/.test(text)) return "Start the text after the scope with a capital letter, like `learning: Show ...`."
  if (/[.]$/.test(text)) return "Write the title without a full stop at the end."
  if (t.length > 90) return "Keep the title under 90 characters; longer explanations go in a `## Changelog` section of the description."
  return null
}

export function releasedLine(date: string): string {
  return `*Released: ${date}*`
}

/** The calendar date of `now` in the time zone, as YYYY-MM-DD. */
export function dateIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

/**
 * `<` outside code spans as `&lt;`: VitePress compiles a page as a Vue template, so a raw tag in a
 * release text (`<details>` without its end) would break the documentation build.
 */
export function escapeHtml(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => line.split("`").map((part, i) => (i % 2 ? part : part.replace(/</g, "&lt;"))).join("`"))
    .join("\n")
}

/** The top of docs/changelog.md, above the releases. */
export const CHANGELOG_HEADER = [
  "---",
  "outline: [2, 2]",
  "---",
  "",
  "# Changelog",
  "",
  "All notable changes to SkyLearn, newest first. Every release is also on [GitHub](https://github.com/Skyfay/SkyLearn/releases).",
  "",
].join("\n")

/** The release blocks of docs/changelog.md, newest first, each starting with its `## vX.Y.Z` heading. */
function changelogBlocks(page: string): string[] {
  const open = page.indexOf("::: v-pre\n")
  if (open < 0) return []
  const close = page.lastIndexOf("\n:::")
  const inner = page.slice(open + "::: v-pre\n".length, close > open ? close : undefined)
  return inner
    .split(/^(?=## )/m)
    .map((b) => b.trim())
    .filter((b) => b.startsWith("## "))
}

function blockTag(block: string): string {
  return block.split("\n")[0].slice(3).split(" ")[0]
}

/**
 * docs/changelog.md with the release on top, as in DBackup and SkySend; a block of the same version
 * is replaced, so preparing a release again is safe. `v-pre` keeps VitePress from reading `{{ }}` in
 * release text as Vue.
 */
export function addToChangelog(page: string, tag: string, body: string): string {
  const blocks = [`## ${tag}\n\n${escapeHtml(body.trim())}`, ...changelogBlocks(page).filter((b) => blockTag(b) !== tag)]
  return [CHANGELOG_HEADER, "::: v-pre", "", blocks.join("\n\n"), "", ":::", ""].join("\n")
}

/**
 * The notes of a release on GitHub: its block in docs/changelog.md without the heading and the date
 * line (GitHub shows both), with the escaped `<` back. Null when the page has no block for the tag.
 */
export function notesFromChangelog(page: string, tag: string): string | null {
  const block = changelogBlocks(page).find((b) => blockTag(b) === tag)
  if (!block) return null
  const lines = block.split("\n").slice(1).filter((l) => !/^\*Released: .*\*$/.test(l.trim()))
  const text = lines
    .join("\n")
    .trim()
    .split("\n")
    .map((line) => line.split("`").map((part, i) => (i % 2 ? part : part.replace(/&lt;/g, "<"))).join("`"))
    .join("\n")
  return `${text}\n`
}

/** A release version without `v`, optionally with a suffix like `-beta.1`. */
export const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/

/** Negative, zero or positive as `a` is below, equal to or above `b` (a suffix sorts before its release). */
export function compareVersions(a: string, b: string): number {
  const pa = VERSION.exec(a.replace(/^v/, ""))
  const pb = VERSION.exec(b.replace(/^v/, ""))
  if (!pa || !pb) throw new Error(`Not a version: ${pa ? b : a}`)
  for (let i = 1; i <= 3; i++) if (Number(pa[i]) !== Number(pb[i])) return Number(pa[i]) - Number(pb[i])
  const sa = a.includes("-") ? 0 : 1
  const sb = b.includes("-") ? 0 : 1
  return sa - sb
}

/** The version `release:prepare` asks for: an exact version, or patch/minor/major from the current one. */
export function resolveVersion(wanted: string, current: string): string {
  if (wanted === "patch" || wanted === "minor" || wanted === "major") return nextVersion(current, wanted)
  const v = wanted.replace(/^v/, "")
  if (!VERSION.test(v)) throw new Error(`Not a version: ${wanted} (use 1.2.3, patch, minor, major or auto)`)
  return v
}

/** package.json text with another version, the rest of the file as it was. */
export function withVersion(packageJson: string, version: string): string {
  if (!/"version":\s*"[^"]*"/.test(packageJson)) throw new Error("package.json has no version field")
  return packageJson.replace(/"version":\s*"[^"]*"/, `"version": "${version}"`)
}
