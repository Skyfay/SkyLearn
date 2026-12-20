# Releases

A release is a version tag on `main` with its notes on GitHub and in `docs/changelog.md`. The notes come from the pull requests merged since the last tag, so nobody writes them from scratch, and the release is published only once its Docker image exists, as in DBackup and SkySend.

## How a release happens

1. Every pull request gets one **changelog label** when it is opened. A check (`.github/workflows/changelog-label.yml`) fails while it has none. Pull requests between `dev` and `main` need none.
2. **Prepare the release** on `dev`: `pnpm release:preview` shows the version and notes, `pnpm release:prepare` writes them. `auto` (the default) takes the step the changelog labels of the merged pull requests ask for; `patch`, `minor`, `major` or an exact version like `2.0.0` or `2.0.0-beta.1` overrule it (`pnpm release:prepare minor`). It sets the version in `package.json` and `docs/package.json` and puts the notes on top of [`docs/changelog.md`](../../docs/changelog.md), dated today (Europe/Zurich). Commit that to `dev`, through a pull request or directly as the owner, and edit the block there if a line should read differently. The app compiles the version in (admin area), and the release pull request's check fails while `package.json` is not above the last tag or `docs/changelog.md` has no block for it.
3. **Merge the release pull request** (`dev` → `main`). `.github/workflows/release.yml` sees a version without a tag and builds the Docker image for linux/amd64 and linux/arm64, starts it once, pushes `skyfay/skylearn:vX.Y.Z` with its other tags to Docker Hub and ghcr.io and updates the Docker Hub description. **Only then** does it publish the GitHub release: the tag on the merged commit, the version's block of `docs/changelog.md` as the text. Notifications and webhooks about the release therefore always find the image.
4. If a step fails, nothing is published. Fix the cause and re-run the failed jobs, or *Actions > Release > Run workflow* on `main`. A push to `main` whose version already has its tag does nothing.

Nothing writes to `dev` or `main` from a workflow, so the branch rulesets need no exception for GitHub Actions.

## The first release

As long as the repository has no `v*` tag, `release:prepare` does not list pull requests. It keeps the version in `package.json` and takes the overview in [`.github/initial-release.md`](../../.github/initial-release.md). Every later release lists the pull requests merged since the tag before it.

## Labels

GitHub shares one set of labels between issues and pull requests. The changelog labels all start with `changelog: `, and only those count, so labels for issues (like `bug` or `more votes needed`) never change the notes.

The sections, their order, the version step each asks for and the label colours are in [`.github/changelog.json`](../../.github/changelog.json):

| Label | Section | Version |
| :--- | :--- | :--- |
| `changelog: breaking` | ⚠️ Breaking Changes | major |
| `changelog: security` | 🔒 Security | patch |
| `changelog: feature` | ✨ Features | minor |
| `changelog: content` | 📚 Content | minor |
| `changelog: design` | 🎨 Design | minor |
| `changelog: fix` | 🐛 Bug Fixes | patch |
| `changelog: performance` | ⚡ Performance | patch |
| `changelog: translations` | 🌐 Translations | patch |
| `changelog: docs` | 📝 Documentation | patch |
| `changelog: internal` | not listed | none |

- One change per pull request. With two labels the first one in this table wins.
- `changelog: internal` is for CI, tests, refactoring and follow-up fixes to work that was not released yet, so nothing appears twice.
- The largest step of the listed pull requests sets the next version. With only internal work there is nothing to release.
- A pull request merged without a label lands under *Other Changes* and counts as a patch.

## The line in the notes

The pull request title is the line in the notes, so it is written for the people who use the app, not for the people who read the code. It starts with a scope, `learning: Show the due forecast`: the notes turn it into `- **learning**: Show the due forecast` and group the lines of each section by scope, in the order of `scopes` in `.github/changelog.json`. [CONTRIBUTING.md](../../CONTRIBUTING.md#pull-request-titles) lists the scopes and has the rules and examples. The `Changelog label` check refuses what a machine can tell: no or an unknown scope, an internal scope (`ci`, `tests`, ...) without `changelog: internal`, a lower-case text, a tag in brackets, a full stop at the end, more than 90 characters.

When the title does not fit, or one pull request has several changes, a section in its description replaces it:

```markdown
## Changelog

- Show the gems of a topic on its page.
- account: Keep the theme with the account.
```

A line ends like in DBackup and SkySend: first the issue the pull request closes (`Fixes #88` in the description or a linked issue), then the thanks with the pull request, for example `- **self-hosting**: Cap the storage ([#88](…)) Thanks @MicLieg ([#118](…))`. A line with neither links its pull request. The thanks go to everyone outside `maintainers` in the config (and the repository owner) who helped: the author, the authors and `Co-authored-by` co-authors of its commits (when the address is a GitHub noreply address), and the people named in a `Reported-by: @login` line of the description, for example whoever reported a security issue. Bots are never thanked. The maintainer fixes the title or adds the section before merging a pull request from someone else.

## Before updating

A change that someone running an instance must act on (a renamed variable, a migration that cannot be undone, a dropped setting) gets a section in its description:

```markdown
## Before updating

Rename `SKYAUTH_CLIENT_SECRET` to `OIDC_CLIENT_SECRET_SKYAUTH` before you deploy.
```

`## Upgrade notes` works too. Its text goes above the first section of the release as a quote, `> ⚠️ **Breaking:** …` for a pull request labelled `changelog: breaking` (listed first) and `> ⚠️ **Before updating:** …` for any other. The label check refuses `changelog: breaking` without the section.

## Commands

```bash
pnpm release:preview             # the version and notes the next release would get, printed only (needs gh logged in)
pnpm release:prepare [auto|patch|minor|major|x.y.z]   # sets the version and adds the notes to docs/changelog.md
pnpm release:labels              # creates or updates the labels of the config in the GitHub repository
pnpm exec vitest run scripts/release
```

`cli.ts` holds what talks to git and GitHub, `notes.ts` the pure rules with their tests in `notes.test.ts`.
