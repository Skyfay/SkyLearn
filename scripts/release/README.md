# Releases

A release is a version tag on `main` with its notes on GitHub. The notes come from the pull requests merged since the last tag, so nobody writes changelog files or tags by hand.

## How a release happens

1. Every pull request gets one **changelog label** when it is opened. A check (`.github/workflows/changelog-label.yml`) fails while it has none. Pull requests between `dev` and `main` need none.
2. Merging into `main` (the release pull request from `dev`) starts `.github/workflows/release-draft.yml`. It writes a **draft release** under *Releases*: title and tag are the next version, the body lists the changes by section.
3. The owner opens the draft in GitHub, changes the version or text if wanted, and presses **Publish**. That creates the tag on `main`, and the workflow replaces the placeholder line with the release date (Europe/Zurich).

Nothing runs on the owner's machine. If a label of a merged pull request changes later, *Actions > Release draft > Run workflow* rewrites the draft.

## Labels

The sections, their order, the version step each asks for and the label colours are in [`.github/changelog.json`](../../.github/changelog.json):

| Label | Section | Version |
| :--- | :--- | :--- |
| `breaking` | ⚠️ Breaking Changes | major |
| `security` | 🔒 Security | patch |
| `feature` | ✨ Features | minor |
| `content` | 📚 Content | minor |
| `design` | 🎨 Design | minor |
| `fix` | 🐛 Bug Fixes | patch |
| `performance` | ⚡ Performance | patch |
| `translations` | 🌐 Translations | patch |
| `docs` | 📝 Documentation | patch |
| `internal` | not listed | none |

- One change per pull request. With two labels the first one in this table wins.
- `internal` is for CI, tests, refactoring and follow-up fixes to work that was not released yet, so nothing appears twice.
- The largest step of the listed pull requests sets the next version. With only `internal` work there is no draft. The first release uses the version in `package.json` as it is.
- An optional `area:<name>` label puts `**<name>**:` in front of the line and groups the lines of a section by it.
- Pull requests merged without a label (the ones before this system) land under *Other Changes* and count as a patch.

## The line in the notes

The pull request title is the line, so it reads like a change a user notices: imperative English, no type prefix. When the title does not fit, or one pull request has several changes, a section in its description replaces it:

```markdown
## Changelog

- Show the release date in the notes.
- Group the lines of a section by area.
```

Every line gets a link to its pull request. Pull requests by someone other than the repository owner get `Thanks @author`.

## Commands

```bash
pnpm release:preview   # the draft the workflow would write for HEAD, printed only (needs gh logged in)
pnpm release:labels    # creates or updates the labels of the config in the GitHub repository
pnpm exec vitest run scripts/release
```

`cli.ts` holds what talks to git and GitHub, `notes.ts` the pure rules with their tests in `notes.test.ts`.
