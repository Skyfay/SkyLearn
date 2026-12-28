// Runs the release tool of Skyfay Workflows (https://github.com/Skyfay/Workflows) in this repository, at the ref the
// release workflow calls, so the local commands and GitHub Actions use the same version:
//
//   pnpm release:preview [auto|patch|minor|major|x.y.z] [--beta]   the next version, title and notes
//   pnpm release:prepare [auto|patch|minor|major|x.y.z] [--beta]   sets that version in the version files
//   pnpm release:labels                                            creates the changelog labels
//
// The repository is checked out once per ref under ~/.cache/skyfay-workflows (not in node_modules,
// where Node does not run TypeScript). WORKFLOWS_DIR runs a local checkout instead. Needs git and a
// logged-in GitHub CLI.

import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const REPOSITORY = "https://github.com/Skyfay/Workflows.git"

/** The ref of the release workflow (`uses: Skyfay/Workflows/.github/workflows/release.yml@<ref>`). */
function workflowRef(): string {
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/release.yml"), "utf8")
  const ref = /Skyfay\/Workflows\/\.github\/workflows\/release\.yml@([\w./-]+)/.exec(workflow)?.[1]
  if (!ref) throw new Error(".github/workflows/release.yml does not call the release workflow of Skyfay/Workflows.")
  return ref
}

function git(dir: string, args: string[]): void {
  execFileSync("git", ["-C", dir, ...args], { stdio: ["ignore", "ignore", "inherit"] })
}

/** A checkout of Skyfay/Workflows at `ref`: a commit is fetched once, a tag or branch on every run (they move). */
function checkout(ref: string): string {
  const cache = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"), "skyfay-workflows")
  const dir = path.join(cache, ref.replace(/[^\w.-]/g, "_"))
  const isCommit = /^[0-9a-f]{40}$/.test(ref)
  if (fs.existsSync(path.join(dir, ".git")) && isCommit) return dir
  if (!fs.existsSync(path.join(dir, ".git"))) {
    fs.mkdirSync(cache, { recursive: true })
    execFileSync("git", ["clone", "--quiet", "--filter=blob:none", "--no-checkout", REPOSITORY, dir], { stdio: ["ignore", "ignore", "inherit"] })
  }
  git(dir, ["fetch", "--quiet", "--force", "--tags", "origin", isCommit ? ref : `+refs/heads/*:refs/remotes/origin/*`])
  const target = isCommit ? ref : tryResolve(dir, `refs/tags/${ref}`) ?? tryResolve(dir, `refs/remotes/origin/${ref}`) ?? ref
  git(dir, ["checkout", "--quiet", "--force", "--detach", target])
  return dir
}

function tryResolve(dir: string, ref: string): string | null {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { encoding: "utf8" }).trim() || null
  } catch {
    return null
  }
}

const dir = process.env.WORKFLOWS_DIR ? path.resolve(process.env.WORKFLOWS_DIR) : checkout(workflowRef())
const result = spawnSync(process.execPath, [path.join(dir, "release-tool/src/cli.ts"), ...process.argv.slice(2)], { cwd: root, stdio: "inherit" })
process.exit(result.status ?? 1)
