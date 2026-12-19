import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import {
  UNRELEASED_LINE,
  bumpOf,
  coAuthors,
  dateIn,
  isChange,
  labelProblem,
  mergedPullRequests,
  notices,
  nextVersion,
  compareVersions,
  VERSION,
  releaseVersion,
  resolveVersion,
  withVersion,
  renderBody,
  renderChangelogPage,
  renderInitialBody,
  sections,
  stampBody,
  titleProblem,
  type ChangelogConfig,
  type PullRequest,
} from "./notes.ts"

// node scripts/release/cli.ts draft [--dry-run] | publish | check-pr | labels
// Runs in GitHub Actions (.github/workflows/release-*.yml, changelog-label.yml) and locally with a
// logged-in GitHub CLI. See README.md beside this file.

const root = path.resolve(import.meta.dirname, "../..")
const config = JSON.parse(fs.readFileSync(path.join(root, ".github/changelog.json"), "utf8")) as ChangelogConfig

function run(cmd: string, args: string[], input?: string, quiet = false): string {
  return execFileSync(cmd, args, { cwd: root, encoding: "utf8", input, stdio: ["pipe", "pipe", quiet ? "ignore" : "inherit"] }).trim()
}

function gh<T>(args: string[], body?: unknown): T {
  const out = run("gh", ["api", ...args, ...(body === undefined ? [] : ["--input", "-"])], body === undefined ? undefined : JSON.stringify(body))
  return (out ? JSON.parse(out) : null) as T
}

function repository(): string {
  return process.env.GITHUB_REPOSITORY ?? run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"])
}

function summary(text: string): void {
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
}

function event<T>(): T {
  const file = process.env.GITHUB_EVENT_PATH
  if (!file) throw new Error("GITHUB_EVENT_PATH is not set: this command runs in GitHub Actions.")
  return JSON.parse(fs.readFileSync(file, "utf8")) as T
}

type ApiRelease = { id: number; draft: boolean; body: string | null; tag_name: string; name: string | null }
type ApiCommit = { author: { login: string } | null; commit: { message: string } }
type ApiPull = {
  number: number
  title: string
  body: string | null
  labels: { name: string }[]
  user: { login: string; type: string }
  head: { ref: string }
  base: { ref: string }
}

/** The issues a pull request closes, from GitHub's closing references (`Fixes #12` and the sidebar). */
function closingIssues(n: number): { number: number; url: string }[] {
  const out = run("gh", ["pr", "view", String(n), "--repo", repository(), "--json", "closingIssuesReferences", "--jq", ".closingIssuesReferences"])
  return (JSON.parse(out || "[]") as { number: number; url: string }[]).map((i) => ({ number: i.number, url: i.url }))
}

/** The highest `v*` tag of the repository, wherever it sits (dev does not contain main's merge commits). */
function lastTag(): string | null {
  const tags = run("git", ["tag", "--list", "v[0-9]*"]).split("\n").filter((t) => VERSION.test(t.replace(/^v/, "")))
  return tags.sort(compareVersions).at(-1) ?? null
}

/** The pull requests merged into HEAD since the tag, oldest first. */
function pullRequestsSince(repo: string, tag: string): PullRequest[] {
  const subjects = run("git", ["log", "--merges", "--format=%s", `${tag}..HEAD`]).split("\n")
  return mergedPullRequests(subjects).map((n) => {
    const pr = gh<ApiPull>([`repos/${repo}/pulls/${n}`])
    return {
      number: pr.number,
      title: pr.title,
      body: pr.body,
      labels: pr.labels.map((l) => l.name),
      author: pr.user.type === "Bot" && !pr.user.login.endsWith("[bot]") ? `${pr.user.login}[bot]` : pr.user.login,
      contributors: gh<ApiCommit[]>([`repos/${repo}/pulls/${n}/commits?per_page=100`]).flatMap((c) => [
        ...(c.author?.login ? [c.author.login] : []),
        ...coAuthors(c.commit.message),
      ]),
      issues: closingIssues(n),
      headRef: pr.head.ref,
      baseRef: pr.base.ref,
    }
  })
}

/** Creates or updates the draft release from the pull requests merged into HEAD since the last tag. */
function draft(dryRun: boolean): void {
  const repo = repository()
  const owner = repo.split("/")[0]
  const tag = lastTag()
  const ours = dryRun ? [] : gh<ApiRelease[]>([`repos/${repo}/releases?per_page=100`]).filter((r) => r.draft && r.body?.includes(UNRELEASED_LINE))
  const save = (version: string, body: string) => {
    if (dryRun) return console.log(`\n${body}`)
    const release = { tag_name: version, target_commitish: "main", name: version, body, draft: true }
    const [first, ...rest] = ours
    if (first) gh(["-X", "PATCH", `repos/${repo}/releases/${first.id}`], release)
    else gh(["-X", "POST", `repos/${repo}/releases`], release)
    for (const r of rest) gh(["-X", "DELETE", `repos/${repo}/releases/${r.id}`])
  }

  // Without a tag this is the first release: the version in package.json and the overview in
  // .github/initial-release.md instead of every pull request merged so far.
  if (!tag) {
    const version = `v${packageVersion()}`
    summary(`Draft ${version}: the first release, notes from .github/initial-release.md.`)
    return save(version, renderInitialBody(fs.readFileSync(path.join(root, ".github/initial-release.md"), "utf8"), version))
  }

  const prs = pullRequestsSince(repo, tag)
  const list = sections(prs, config, repo, owner)
  const bump = bumpOf(list)
  if (!bump) {
    summary(`Nothing to release since ${tag}: no pull request with a changelog label.`)
    for (const r of ours) if (!dryRun) gh(["-X", "DELETE", `repos/${repo}/releases/${r.id}`])
    return
  }

  const version = `v${releaseVersion(packageVersion(), tag, bump)}`
  const unlabeled = prs.filter((pr) => isChange(pr) && labelProblem(pr.labels, config))
  summary(`Draft ${version} (${bump}) from ${prs.length} pull requests since ${tag}.`)
  if (unlabeled.length) summary(`Without a changelog label: ${unlabeled.map((pr) => pr.number).sort((a, b) => a - b).map((n) => `#${n}`).join(", ")}`)
  save(version, renderBody(list, version, notices(prs)))
}

/** The files that carry the version of SkyLearn. */
const VERSION_FILES = ["package.json", "docs/package.json"]

function packageVersion(): string {
  return (JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }).version
}

/**
 * Sets the version of the next release in every file of VERSION_FILES: an exact version, patch,
 * minor or major from the current one, or `auto`, the step the labels of the pull requests merged
 * since the last tag ask for. Without `--write` it only prints the version.
 */
function setVersion(wanted: string | undefined, write: boolean): void {
  const current = packageVersion()
  let version: string
  if (!wanted || wanted === "auto") {
    const tag = lastTag()
    if (!tag) version = current
    else {
      const repo = repository()
      const bump = bumpOf(sections(pullRequestsSince(repo, tag), config, repo, repo.split("/")[0]))
      if (!bump) return summary(`Nothing to release since ${tag}: the version stays ${current}.`)
      version = nextVersion(tag, bump)
      summary(`The pull requests since ${tag} ask for a ${bump} release.`)
    }
  } else version = resolveVersion(wanted, current)

  const tag = lastTag()
  if (tag && compareVersions(version, tag) <= 0) {
    console.error(`::error::${version} is not above the last release ${tag}.`)
    process.exit(1)
  }
  if (!write) return console.log(version)
  for (const file of VERSION_FILES) {
    const full = path.join(root, file)
    fs.writeFileSync(full, withVersion(fs.readFileSync(full, "utf8"), version))
  }
  summary(`Set the version to ${version} (was ${current}) in ${VERSION_FILES.join(", ")}.`)
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`)
}

/**
 * After publishing: the release date replaces the placeholder, the title follows a changed tag, and
 * docs/changelog.md on dev and main gets the release.
 */
function publish(): void {
  const repo = repository()
  const { release } = event<{ release: ApiRelease }>()
  if (release.body?.includes(UNRELEASED_LINE)) {
    const name = !release.name || /^v\d/.test(release.name) ? release.tag_name : release.name
    gh(["-X", "PATCH", `repos/${repo}/releases/${release.id}`], { name, body: stampBody(release.body, dateIn(config.timeZone)) })
    console.log(`Stamped ${release.tag_name}.`)
  } else console.log("Not a generated release, its text stays as it is.")
  docsChangelog(true, `Add ${release.tag_name} to the changelog`)
}

const CHANGELOG_PAGE = "docs/changelog.md"

/** Writes the published releases into docs/changelog.md on dev and main, or prints the page. */
function docsChangelog(write: boolean, message = "Update the changelog from the releases"): void {
  const repo = repository()
  const releases = gh<(ApiRelease & { published_at: string | null })[]>([`repos/${repo}/releases?per_page=100`])
    .filter((r) => !r.draft && r.published_at)
    .sort((a, b) => b.published_at!.localeCompare(a.published_at!))
    .map((r) => ({ tag: r.tag_name, name: r.name, body: r.body }))
  const page = renderChangelogPage(releases)
  if (!write) return console.log(page)

  // Both branches get the same file, so the next release pull request merges it without a conflict;
  // main serves the documentation, dev keeps it for the next release.
  for (const branch of ["dev", "main"]) {
    let sha: string | undefined
    try {
      const file = gh<{ sha: string; content: string }>([`repos/${repo}/contents/${CHANGELOG_PAGE}?ref=${branch}`])
      if (Buffer.from(file.content, "base64").toString("utf8") === page) {
        console.log(`${CHANGELOG_PAGE} on ${branch} is up to date.`)
        continue
      }
      sha = file.sha
    } catch {
      // The page does not exist on this branch yet.
    }
    try {
      gh(["-X", "PUT", `repos/${repo}/contents/${CHANGELOG_PAGE}`], { message, branch, sha, content: Buffer.from(page).toString("base64") })
      summary(`Wrote ${CHANGELOG_PAGE} on ${branch}.`)
    } catch {
      summary(`Could not write ${CHANGELOG_PAGE} on ${branch} (branch protection?). Run Actions > Release draft > Run workflow with "changelog" once it is allowed.`)
      process.exitCode = 1
    }
  }
}

/** Fails a pull request without a changelog label. Releases and syncs between dev and main need none. */
function checkPr(): void {
  const { pull_request: pr } = event<{ pull_request: ApiPull }>()
  if (pr.head.ref === "dev" && pr.base.ref === "main") return checkReleasePr()
  if (["dev", "main"].includes(pr.head.ref)) return console.log("Sync pull request: no label or title rules.")
  const problems = [labelProblem(pr.labels.map((l) => l.name), config, pr.body ?? ""), titleProblem(pr.title, pr.labels.map((l) => l.name), config)].filter(Boolean)
  for (const problem of problems) console.error(`::error::${problem}`)
  if (problems.length) process.exit(1)
  console.log("Changelog label and title are fine.")
}

/** A release pull request needs a version above the last tag, so the build and the draft agree. */
function checkReleasePr(): void {
  const tag = lastTag()
  const version = packageVersion()
  if (tag && compareVersions(version, tag) <= 0) {
    console.error(`::error::package.json still says ${version}, the last release is ${tag}. Run Actions > Set version (or pnpm version:set auto) on dev first.`)
    process.exit(1)
  }
  console.log(`Release pull request for v${version}.`)
}

/** Creates or updates the labels of the config in the repository. */
function labels(): void {
  const repo = repository()
  for (const l of [...config.categories, ...config.hidden]) {
    run("gh", ["label", "create", l.label, "--repo", repo, "--color", l.color, "--description", l.description, "--force"])
    console.log(`label ${l.label}`)
  }
}

const command = process.argv[2]
if (command === "draft") draft(process.argv.includes("--dry-run"))
else if (command === "publish") publish()
else if (command === "check-pr") checkPr()
else if (command === "labels") labels()
else if (command === "version") setVersion(process.argv[3], process.argv.includes("--write"))
else if (command === "changelog") docsChangelog(process.argv.includes("--write"))
else {
  console.error("usage: node scripts/release/cli.ts draft [--dry-run] | publish | check-pr | labels | changelog [--write] | version [x.y.z|patch|minor|major|auto] [--write]")
  process.exit(2)
}
