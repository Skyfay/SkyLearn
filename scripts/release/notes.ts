// Pure parts of the release notes: which pull requests count, how they read, the next version and
// the release body. Everything that talks to git or GitHub is in cli.ts.

export type Bump = "major" | "minor" | "patch"

export type Category = {
  label: string
  title: string
  bump: Bump
  color: string
  description: string
}

export type ChangelogConfig = {
  categories: Category[]
  hidden: { label: string; color: string; description: string }[]
  unlabeled: { title: string; bump: Bump }
  areaPrefix: string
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
  headRef: string
  baseRef: string
}

/** Branches whose pull requests are releases or syncs, never changes of their own. */
export const LONG_LIVED_BRANCHES = ["dev", "main"]

/** The first line of every release body until it is published. */
export const UNRELEASED_LINE = "*Not released yet: publishing the release sets the date.*"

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

/** The message of the label check, or null when the labels are fine. */
export function labelProblem(labels: string[], config: ChangelogConfig): string | null {
  if (sectionOf(labels, config) !== "unlabeled") return null
  const names = [...config.categories.map((c) => c.label), ...config.hidden.map((h) => h.label)]
  return `Add one changelog label to this pull request: ${names.join(", ")}. See scripts/release/README.md.`
}

/**
 * The bullet lines of a `## Changelog` section in the pull request body, without their bullet.
 * Empty when there is no such section or it holds no bullets.
 */
export function changelogSection(body: string | null): string[] {
  if (!body) return []
  const lines = body.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)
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

/** `Reported-by: @a, @b` lines in the pull request body (for example a security report), as logins. */
export function reportedBy(body: string | null): string[] {
  if (!body) return []
  const text = body.replace(/<!--[\s\S]*?-->/g, "")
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

/** The changelog lines of one pull request, with its area, link and thanks. */
export function entriesOf(pr: PullRequest, config: ChangelogConfig, repo: string, owner: string): string[] {
  const areas = pr.labels.filter((l) => l.startsWith(config.areaPrefix)).map((l) => l.slice(config.areaPrefix.length))
  const prefix = areas.length ? `**${areas.join(", ")}**: ` : ""
  const link = `([#${pr.number}](https://github.com/${repo}/pull/${pr.number}))`
  const people = thanksOf(pr, config, owner)
  const thanks = people.length ? ` Thanks ${people.map((p) => `@${p}`).join(", ")}` : ""
  const texts = changelogSection(pr.body)
  return (texts.length ? texts : [pr.title.trim()]).map((text) => `- ${prefix}${text} ${link}${thanks}`)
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
  const area = (pr: PullRequest) => pr.labels.find((l) => l.startsWith(config.areaPrefix)) ?? ""
  return [...byTitle.values()]
    .filter((s) => s.prs.length)
    .map((s) => ({
      title: s.title,
      bump: s.bump,
      entries: [...s.prs]
        .sort((a, b) => area(a).localeCompare(area(b)) || a.number - b.number)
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

/** The Docker image of a release on Docker Hub (.github/workflows/docker.yml); also on ghcr.io/skyfay/skylearn. */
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
export function renderBody(list: Section[], version: string, date: string | null = null): string {
  const out = [date ? releasedLine(date) : UNRELEASED_LINE, ""]
  for (const s of list) out.push(`### ${s.title}`, "", ...s.entries, "")
  out.push(dockerSection(version))
  return out.join("\n").trimEnd() + "\n"
}

/** The body of the first release: the date line, a hand-written overview and the Docker section. */
export function renderInitialBody(overview: string, version: string): string {
  return `${UNRELEASED_LINE}\n\n${overview.trim()}\n\n${dockerSection(version)}\n`
}

/**
 * The message of the title check, or null when the title can be a line in the release notes.
 * Only what a machine can tell: no type prefix like `feat:`, no full stop, no ticket in brackets.
 */
export function titleProblem(title: string): string | null {
  const t = title.trim()
  if (/^[\w-]+(\([^)]*\))?!?:\s/.test(t)) return "Write the title without a type prefix like `feat:` or `fix(web):`; the label says the kind of change."
  if (/^\[[^\]]*\]/.test(t)) return "Write the title without a tag in brackets at the start."
  if (/[.]$/.test(t)) return "Write the title without a full stop at the end."
  if (t.length > 90) return "Keep the title under 90 characters; longer explanations go in a `## Changelog` section of the description."
  return null
}

export function releasedLine(date: string): string {
  return `*Released: ${date}*`
}

/** The body after publishing: the date instead of the placeholder. */
export function stampBody(body: string, date: string): string {
  return body.replace(UNRELEASED_LINE, releasedLine(date))
}

/** The calendar date of `now` in the time zone, as YYYY-MM-DD. */
export function dateIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}
