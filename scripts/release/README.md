# Releases

A release is a version tag on `main` with its notes on GitHub. The notes come from the pull requests merged since the last tag, so nobody writes changelog files or tags by hand.

## How a release happens

1. Every pull request gets one **changelog label** when it is opened. A check (`.github/workflows/changelog-label.yml`) fails while it has none. Pull requests between `dev` and `main` need none.
2. Merging into `main` (the release pull request from `dev`) starts `.github/workflows/release-draft.yml`. It writes a **draft release** under *Releases*: title and tag are the next version, the body lists the changes by section and ends with a "🐳 Docker" section: the image `skyfay/skylearn:vX.Y.Z`, its other tags and the platforms, as in DBackup and SkySend. Publishing the release also builds and pushes that image (`.github/workflows/docker.yml`).
3. The owner opens the draft in GitHub, changes the version or text if wanted, and presses **Publish**. That creates the tag on `main`, and the workflow replaces the placeholder line with the release date (Europe/Zurich).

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
- An optional `area:<name>` label puts `**<name>**:` in front of the line and groups the lines of a section by it.
- A pull request merged without a label lands under *Other Changes* and counts as a patch.

## The first release

As long as the repository has no `v*` tag, the draft does not list pull requests. It takes the version in `package.json` and the overview in [`.github/initial-release.md`](../../.github/initial-release.md); edit that file to change the notes of the first release. Every later release lists the pull requests merged since the tag before it.

## The line in the notes

The pull request title is the line in the notes, so it is written for the people who use the app, not for the people who read the code. [CONTRIBUTING.md](../../CONTRIBUTING.md#pull-request-titles) has the rules and examples. The `Changelog label` check refuses what a machine can tell: a type prefix (`feat:`), a tag in brackets, a full stop at the end, more than 90 characters.

When the title does not fit, or one pull request has several changes, a section in its description replaces it:

```markdown
## Changelog

- Show the release date in the notes.
- Group the lines of a section by area.
```

Every line gets a link to its pull request and thanks everyone outside `maintainers` in the config (and the repository owner) who helped: the author, the authors and `Co-authored-by` co-authors of its commits (when the address is a GitHub noreply address), and the people named in a `Reported-by: @login` line of the description, for example whoever reported a security issue. Bots are never thanked. The maintainer fixes the title or adds the section before merging a pull request from someone else.

## Commands

```bash
pnpm release:preview   # the draft the workflow would write for HEAD, printed only (needs gh logged in)
pnpm release:labels    # creates or updates the labels of the config in the GitHub repository
pnpm exec vitest run scripts/release
```

`cli.ts` holds what talks to git and GitHub, `notes.ts` the pure rules with their tests in `notes.test.ts`.
