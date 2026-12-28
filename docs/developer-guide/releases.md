# Releases

SkyLearn uses the shared release flow of [Skyfay Workflows](https://github.com/Skyfay/Workflows). The rules for pull requests and releases are in its [AGENTS.md](https://github.com/Skyfay/Workflows/blob/v1/AGENTS.md), its README covers versions, the configuration and the workflows. This page lists what is particular to SkyLearn.

## How a release happens

1. Every pull request into `dev` gets one changelog label and a title `<scope>: <Text>` ([CONTRIBUTING.md](https://github.com/Skyfay/SkyLearn/blob/dev/CONTRIBUTING.md)). The `Changelog` check refuses it otherwise.
2. After every merge into `dev`, the release bot (`.github/workflows/release-bot.yml`, a GitHub App) keeps the release preparation pull request `skyfay/release-next` → `dev` up to date: it sets the next version in `package.json` and `docs/package.json` and previews the notes in its description. The issues named in the `Issue: #N` lines of the pull requests merged since the last release get the label `status: next release`. The version is the step the labels ask for. The label `release: major`, `release: minor` or `release: patch` on that pull request overrules it, `release: beta` makes it a prerelease. When nothing is to release, the bot closes it.
3. Merging the preparation pull request makes the bot open the release pull request `dev` → `main`, titled `Release vX.Y.Z` with the version from `package.json`. The bot changes the title when the version on `dev` changes. A release has no subtitle, it is always named `vX.Y.Z`, and its annotated tag says `vX.Y.Z`, whatever the title says. Plain `Release` is accepted too, any other title fails the check. The bot shows the notes the release will get in one comment on the pull request and updates it after every merge into `dev`. The notes start with the alerts: the security notice when the release fixes a High or Critical advisory, then the breaking changes and update notes. Text written in its description (optional, Markdown, English) follows them, and then "What's Changed" with the sections of the pull requests.
4. Merging it runs `.github/workflows/release.yml`: it runs Validate (with the E2E tests) again on the merged commit, and only when it passes builds the Docker image for linux/amd64 and linux/arm64, starts it once, pushes `skyfay/skylearn` to Docker Hub and `ghcr.io/skyfay/skylearn` with its tags, updates the Docker Hub description and only then publishes the GitHub release with its tag. The bot then comments "Released in vX.Y.Z" on every pull request of the release and on the issues named in their `Issue: #N` lines and takes `status: next release` off those issues, unless a pull request merged into `dev` after the release names them again (issues are never closed automatically). If a step fails, nothing is published, fix the cause and re-run the failed jobs.

GitHub Releases are the only changelog. The [changelog](/changelog) page of this site loads them in the browser.

## Labels

| Label | Section | Version step |
| :--- | :--- | :--- |
| `changelog: breaking` | ⚠️ Breaking Changes | minor |
| `changelog: security` | 🔒 Security | patch |
| `changelog: feature` | ✨ Features | minor |
| `changelog: improvement` | 🚀 Improvements | minor |
| `changelog: content` | 📚 Content | minor |
| `changelog: design` | 🎨 Design | minor |
| `changelog: changed` | 🔄 Changed | minor |
| `changelog: removed` | 🗑 Removed | minor |
| `changelog: fix` | 🐛 Bug Fixes | patch |
| `changelog: performance` | ⚡ Performance | patch |
| `changelog: translations` | 🌐 Translations | patch |
| `changelog: docs` | 📝 Documentation | patch |
| `changelog: dependencies` | 📦 Dependencies | patch |
| `changelog: internal` | not listed | none |

`content` and `design` are SkyLearn's own, configured with the scopes in [`.github/release.json`](https://github.com/Skyfay/SkyLearn/blob/dev/.github/release.json), the rest are shared. `changed` is for existing behaviour that works differently now, `removed` for something that is gone. Dependencies are updated together about once a month in one pull request `deps: Update dependencies` with `changelog: dependencies`. A breaking change needs a `## Breaking changes` section in its description, which goes on top of the release. A major version is only ever chosen by hand (the label `release: major` on the preparation pull request).

## Prereleases

The label `release: beta` on the preparation pull request (or `pnpm release:prepare --beta`) sets the next `X.Y.Z-beta.N`, the release pull request into `main` then publishes it. Once a beta is released, the bot prepares the stable version. A beta is marked as a prerelease on GitHub and its image gets the tags `vX.Y.Z-beta.N` and `beta`, never `latest` or `vX`.

## The release bot

The bot is a GitHub App installed on the repository. It needs the repository variable `RELEASE_BOT_CLIENT_ID` (the app's client ID) and the secret `RELEASE_BOT_PRIVATE_KEY`, the permissions are listed in Skyfay Workflows' README. *Actions › Release bot › Run workflow* runs a dry run: it checks the installation and permissions and prints what the bot would do. The bot writes only to `skyfay/release-next`. Once someone else commits there, it leaves the branch alone and says in a comment which version it would set.

Without the bot, `pnpm release:prepare` sets the version by hand (see Commands), committed to `dev` in a pull request.

## Trying the release workflow

*Actions › Release › Run workflow* runs a dry run on any branch: it builds and smoke-tests the image, pushes and publishes nothing, and shows the notes, title and Docker tags in the run summary. With `tag` set to a published release, like `v1.0.0`, it computes that release's notes again, to compare them with what was published.

## Commands

```bash
pnpm release:preview [auto|patch|minor|major|x.y.z] [--beta]   # version, title and notes (needs gh)
pnpm release:prepare [auto|patch|minor|major|x.y.z] [--beta]   # sets the version
pnpm release:labels                                            # creates or updates the changelog: and release: labels in GitHub
```

They run Skyfay Workflows' release tool at the version the release workflow calls (`@v1`, `scripts/release.ts` checks it out under `~/.cache/skyfay-workflows` and updates it on every run). `WORKFLOWS_DIR=../Workflows pnpm release:preview` runs a local checkout of Skyfay Workflows instead.
