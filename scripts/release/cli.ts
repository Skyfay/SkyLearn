import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import {
  addToChangelog,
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
  notesFromChangelog,
  resolveVersion,
  withVersion,
  renderBody,
  renderInitialBody,
  sections,
  titleProblem,
  type ChangelogConfig,
  type PullRequest,
} from "./notes.ts"

// node scripts/release/cli.ts prepare [auto|patch|minor|major|x.y.z] [--write] | release-info | check-pr | labels
// prepare runs locally with a logged-in GitHub CLI, the rest in GitHub Actions (release.yml,
// changelog-label.yml). See README.md beside this file.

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

/** The files that carry the version of SkyLearn. */
const VERSION_FILES = ["package.json", "docs/package.json"]

function packageVersion(): string {
  return (JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }).version
}

const CHANGELOG_PAGE = "docs/changelog.md"

function readChangelog(): string {
  return fs.readFileSync(path.join(root, CHANGELOG_PAGE), "utf8")
}

/**
 * Prepares the next release on dev, before the release pull request: the version in every file of
 * VERSION_FILES and its notes on top of docs/changelog.md. `auto` (the default) takes the step the
 * changelog labels of the pull requests merged since the last tag ask for; patch, minor, major or an
 * exact version overrule it. The first release (no tag yet) takes the version in package.json and
 * the overview in .github/initial-release.md. Without `--write` it only prints the notes.
 */
function prepare(wanted: string | undefined, write: boolean): void {
  const current = packageVersion()
  const tag = lastTag()
  const date = dateIn(config.timeZone)
  let version: string
  let body: string
  if (!tag) {
    version = !wanted || wanted === "auto" ? current : resolveVersion(wanted, current)
    body = renderInitialBody(fs.readFileSync(path.join(root, ".github/initial-release.md"), "utf8"), version, date)
    summary(`v${version}: the first release, notes from .github/initial-release.md.`)
  } else {
    const repo = repository()
    const prs = pullRequestsSince(repo, tag)
    const list = sections(prs, config, repo, repo.split("/")[0])
    const bump = bumpOf(list)
    if (!bump && (!wanted || wanted === "auto")) return summary(`Nothing to release since ${tag}: no pull request with a changelog label.`)
    version = !wanted || wanted === "auto" ? nextVersion(tag, bump!) : resolveVersion(wanted, tag.replace(/^v/, ""))
    if (compareVersions(version, tag) <= 0) {
      console.error(`::error::${version} is not above the last release ${tag}.`)
      process.exit(1)
    }
    body = renderBody(list, version, date, notices(prs))
    const unlabeled = prs.filter((pr) => isChange(pr) && labelProblem(pr.labels, config))
    summary(`v${version}${bump ? ` (${bump})` : ""} from ${prs.length} pull requests since ${tag}.`)
    if (unlabeled.length) summary(`Without a changelog label: ${unlabeled.map((pr) => pr.number).sort((a, b) => a - b).map((n) => `#${n}`).join(", ")}`)
  }

  if (!write) return console.log(`\n${body}`)
  for (const file of VERSION_FILES) {
    const full = path.join(root, file)
    fs.writeFileSync(full, withVersion(fs.readFileSync(full, "utf8"), version))
  }
  fs.writeFileSync(path.join(root, CHANGELOG_PAGE), addToChangelog(readChangelog(), `v${version}`, body))
  summary(`Set the version to ${version} (was ${current}) in ${VERSION_FILES.join(", ")} and added v${version} to ${CHANGELOG_PAGE}.`)
}

/**
 * After a push to main: whether HEAD is a release still to publish. It is when package.json names a
 * version without a tag yet; its notes come from docs/changelog.md and go to release-notes.md (the
 * release body). Writes `release`, `tag` and `prerelease` to GITHUB_OUTPUT.
 */
function releaseInfo(): void {
  const tag = `v${packageVersion()}`
  const output = (values: Record<string, string>) => {
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(""))
  }
  if (run("git", ["tag", "--list", tag])) {
    summary(`${tag} is released already: nothing to publish.`)
    return output({ release: "false" })
  }
  const notes = notesFromChangelog(readChangelog(), tag)
  if (!notes) {
    console.error(`::error::${CHANGELOG_PAGE} has no block for ${tag}. Run pnpm release:prepare on dev first.`)
    process.exit(1)
  }
  fs.writeFileSync(path.join(root, "release-notes.md"), notes)
  summary(`Releasing ${tag}.`)
  output({ release: "true", tag, prerelease: String(tag.includes("-")) })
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

/** A release pull request needs a version above the last tag and its notes in docs/changelog.md. */
function checkReleasePr(): void {
  const tag = lastTag()
  const version = packageVersion()
  if (tag && compareVersions(version, tag) <= 0) {
    console.error(`::error::package.json still says ${version}, the last release is ${tag}. Run pnpm release:prepare on dev first.`)
    process.exit(1)
  }
  if (!notesFromChangelog(readChangelog(), `v${version}`)) {
    console.error(`::error::${CHANGELOG_PAGE} has no block for v${version}. Run pnpm release:prepare on dev first.`)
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
if (command === "prepare") prepare(process.argv.slice(3).find((a) => !a.startsWith("--")), process.argv.includes("--write"))
else if (command === "release-info") releaseInfo()
else if (command === "check-pr") checkPr()
else if (command === "labels") labels()
else {
  console.error("usage: node scripts/release/cli.ts prepare [auto|patch|minor|major|x.y.z] [--write] | release-info | check-pr | labels")
  process.exit(2)
}
