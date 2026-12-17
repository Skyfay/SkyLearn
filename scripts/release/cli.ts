import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import {
  UNRELEASED_LINE,
  bumpOf,
  dateIn,
  isChange,
  labelProblem,
  mergedPullRequests,
  nextVersion,
  renderBody,
  sections,
  stampBody,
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
type ApiPull = {
  number: number
  title: string
  body: string | null
  labels: { name: string }[]
  user: { login: string; type: string }
  head: { ref: string }
  base: { ref: string }
}

function lastTag(): string | null {
  try {
    return run("git", ["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "HEAD"], undefined, true)
  } catch {
    return null
  }
}

/** Creates or updates the draft release from the pull requests merged into HEAD since the last tag. */
function draft(dryRun: boolean): void {
  const repo = repository()
  const owner = repo.split("/")[0]
  const tag = lastTag()
  const subjects = run("git", ["log", "--merges", "--format=%s", ...(tag ? [`${tag}..HEAD`] : ["HEAD"])]).split("\n")
  const prs: PullRequest[] = mergedPullRequests(subjects).map((n) => {
    const pr = gh<ApiPull>([`repos/${repo}/pulls/${n}`])
    return {
      number: pr.number,
      title: pr.title,
      body: pr.body,
      labels: pr.labels.map((l) => l.name),
      author: pr.user.login,
      authorIsBot: pr.user.type === "Bot",
      headRef: pr.head.ref,
      baseRef: pr.base.ref,
    }
  })
  const list = sections(prs, config, repo, owner)
  const bump = bumpOf(list)
  const ours = dryRun ? [] : gh<ApiRelease[]>([`repos/${repo}/releases?per_page=100`]).filter((r) => r.draft && r.body?.includes(UNRELEASED_LINE))

  if (!bump) {
    summary(`Nothing to release since ${tag ?? "the start"}: no pull request with a changelog label.`)
    for (const r of ours) if (!dryRun) gh(["-X", "DELETE", `repos/${repo}/releases/${r.id}`])
    return
  }

  // The first release takes the version in package.json as it is.
  const current = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version as string
  const version = `v${tag ? nextVersion(tag, bump) : current}`
  const body = renderBody(list)
  const unlabeled = prs.filter((pr) => isChange(pr) && labelProblem(pr.labels, config))
  summary(`Draft ${version} (${bump}) from ${prs.length} pull requests since ${tag ?? "the start"}.`)
  if (unlabeled.length) summary(`Without a changelog label: ${unlabeled.map((pr) => pr.number).sort((a, b) => a - b).map((n) => `#${n}`).join(", ")}`)
  if (dryRun) {
    console.log(`\n${body}`)
    return
  }

  const release = { tag_name: version, target_commitish: "main", name: version, body, draft: true }
  const [first, ...rest] = ours
  if (first) gh(["-X", "PATCH", `repos/${repo}/releases/${first.id}`], release)
  else gh(["-X", "POST", `repos/${repo}/releases`], release)
  for (const r of rest) gh(["-X", "DELETE", `repos/${repo}/releases/${r.id}`])
}

/** After publishing: the release date replaces the placeholder, the title follows a changed tag. */
function publish(): void {
  const repo = repository()
  const { release } = event<{ release: ApiRelease }>()
  if (!release.body?.includes(UNRELEASED_LINE)) return console.log("Not a generated release, left as it is.")
  const name = !release.name || /^v\d/.test(release.name) ? release.tag_name : release.name
  gh(["-X", "PATCH", `repos/${repo}/releases/${release.id}`], { name, body: stampBody(release.body, dateIn(config.timeZone)) })
  console.log(`Stamped ${release.tag_name}.`)
}

/** Fails a pull request without a changelog label. Releases and syncs between dev and main need none. */
function checkPr(): void {
  const { pull_request: pr } = event<{ pull_request: ApiPull }>()
  if (["dev", "main"].includes(pr.head.ref)) return console.log("Release or sync pull request: no label needed.")
  const problem = labelProblem(pr.labels.map((l) => l.name), config)
  if (problem) {
    console.error(`::error::${problem}`)
    process.exit(1)
  }
  console.log("Changelog label present.")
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
else {
  console.error("usage: node scripts/release/cli.ts draft [--dry-run] | publish | check-pr | labels")
  process.exit(2)
}
