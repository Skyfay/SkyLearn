# Releases

SkyLearn uses the shared release flow of [SkyBot](https://github.com/Skyfay/SkyBot): its README has the full rules for labels, titles, versions and the workflows. This page lists what is particular to SkyLearn.

## How a release happens

1. Every pull request into `dev` gets one changelog label and a title `<scope>: <Text>` ([CONTRIBUTING.md](https://github.com/Skyfay/SkyLearn/blob/dev/CONTRIBUTING.md)). The `Changelog` check refuses it otherwise.
2. On `dev`, `pnpm release:preview` shows the next version, the suggested title and the notes. `pnpm release:prepare` sets the version in `package.json` and `docs/package.json`; commit that to `dev`. `auto` (the default) takes the step the labels ask for; `patch`, `minor`, `major`, an exact version or `--beta` overrule it.
3. Open the release pull request from `dev` into `main`, titled `Release - <subtitle>` (English). The subtitle becomes the release title `vX.Y.Z - <subtitle>`; the version comes from `package.json` and may be written in the title too (`Release v1.1.0 - …`), then it must match. Plain `Release` takes the automatic subtitle from short feature titles, or the version alone.
4. Merging it runs `.github/workflows/release.yml`: it runs Validate and the E2E tests again on the merged commit, and only when both pass builds the Docker image for linux/amd64 and linux/arm64, starts it once, pushes `skyfay/skylearn` to Docker Hub and `ghcr.io/skyfay/skylearn` with its tags, updates the Docker Hub description and only then publishes the GitHub release with its tag. If a step fails, nothing is published; fix the cause and re-run the failed jobs.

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
| `changelog: fix` | 🐛 Bug Fixes | patch |
| `changelog: performance` | ⚡ Performance | patch |
| `changelog: translations` | 🌐 Translations | patch |
| `changelog: docs` | 📝 Documentation | patch |
| `changelog: internal` | not listed | none |

`content` and `design` are SkyLearn's own, configured with the scopes in [`.github/release.json`](https://github.com/Skyfay/SkyLearn/blob/dev/.github/release.json); the rest are shared. A breaking change needs a `## Breaking changes` section in its description, which goes on top of the release. A major version is only ever chosen by hand (`pnpm release:prepare major`).

## Prereleases

`pnpm release:prepare --beta` sets the next `X.Y.Z-beta.N`. A beta is marked as a prerelease on GitHub and its image gets the tags `vX.Y.Z-beta.N` and `beta`, never `latest` or `vX`.

## Trying the release workflow

*Actions › Release › Run workflow* runs a dry run on any branch: it builds and smoke-tests the image, pushes and publishes nothing, and shows the notes, title and Docker tags in the run summary. With `tag` set to a published release, like `v1.0.0`, it computes that release's notes again, to compare them with what was published.

## Commands

```bash
pnpm release:preview [auto|patch|minor|major|x.y.z] [--beta]   # version, title and notes (needs gh)
pnpm release:prepare [auto|patch|minor|major|x.y.z] [--beta]   # sets the version
pnpm release:labels                                            # creates or updates the labels in GitHub
```

They run SkyBot's release tool at the version the release workflow calls (`@v1`; `scripts/release.ts` checks it out under `~/.cache/skybot` and updates it on every run). `SKYBOT_DIR=../SkyBot pnpm release:preview` runs a local checkout of SkyBot instead.
