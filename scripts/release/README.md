# Releases

A release is a version tag on `main` with its notes on GitHub. The notes come from the pull requests merged since the last tag, so nobody writes changelog files or tags by hand.

## How a release happens

1. Every pull request gets one **changelog label** when it is opened. A check (`.github/workflows/changelog-label.yml`) fails while it has none. Pull requests between `dev` and `main` need none.
2. **Set the version** on `dev` before the release pull request: *Actions > Set version > Run workflow*. `auto` (the default) takes the step the changelog labels of the merged pull requests ask for; `patch`, `minor`, `major` or an exact version like `2.0.0` or `2.0.0-beta.1` overrule it. It writes the version into `package.json` and `docs/package.json` and commits it to `dev`, like `version:bump` in DBackup and SkySend. Locally, `pnpm version:set <version|auto> --write` does the same. The app compiles the version in (admin area), so it has to be set before `main` is built; the release pull request's check fails while `package.json` is not above the last tag.
3. Merging into `main` (the release pull request from `dev`) starts `.github/workflows/release-draft.yml`. It writes a **draft release** under *Releases*: title and tag are the version in `package.json` (or, if nobody set one above the last tag, the last tag raised by the labels), the body lists the changes by section and ends with a "🐳 Docker" section: the image `skyfay/skylearn:vX.Y.Z`, its other tags and the platforms, as in DBackup and SkySend. Publishing the release also builds and pushes that image (`.github/workflows/release.yml`); `release-published.yml` stamps the date and writes `docs/changelog.md`.
4. The owner opens the draft in GitHub, changes the version or text if wanted, and presses **Publish**. That creates the tag on `main`; the workflow replaces the placeholder line with the release date (Europe/Zurich) and writes every published release into [`docs/changelog.md`](../../docs/changelog.md) on `dev` and `main`, the changelog page of the documentation. That page is generated: change a release on GitHub and run *Actions > Release published > Run workflow* instead of editing it.

Nothing runs on the owner's machine. If a label of a merged pull request changes later, *Actions > Release draft > Run workflow* rewrites the draft.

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
- The largest step of the listed pull requests sets the next version. With only internal work there is no draft.
- A pull request merged without a label lands under *Other Changes* and counts as a patch.

## The first release

As long as the repository has no `v*` tag, the draft does not list pull requests. It takes the version in `package.json` and the overview in [`.github/initial-release.md`](../../.github/initial-release.md); edit that file to change the notes of the first release. Every later release lists the pull requests merged since the tag before it.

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
pnpm release:preview   # the draft the workflow would write for HEAD, printed only (needs gh logged in)
pnpm version:set auto --write   # sets the next version in package.json and docs/package.json (without --write it only prints it)
pnpm release:labels    # creates or updates the labels of the config in the GitHub repository
node scripts/release/cli.ts changelog   # prints docs/changelog.md as the published releases make it
pnpm exec vitest run scripts/release
```

`cli.ts` holds what talks to git and GitHub, `notes.ts` the pure rules with their tests in `notes.test.ts`.
