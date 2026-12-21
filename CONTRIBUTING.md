# Contributing

Thanks for helping with SkyLearn. The conventions for code, content and tests are in [CLAUDE.md](CLAUDE.md), which people and coding agents both follow. This file covers the pull request itself.

## Pull requests

- Branch from `dev` and open the pull request into `dev`. `main` only receives releases.
- One change per pull request: one feature, one fix, one new pack. Unrelated changes go in separate pull requests, so each gets its own line in the release notes.
- Run `pnpm validate` and `pnpm build` before opening it.
- Give it one changelog label, like `changelog: feature` or `changelog: fix` (the labels are listed in [the release guide](docs/developer-guide/releases.md)). Maintainers set it if you cannot.
- If someone reported the problem, add a line `Reported-by: @login` to the description; the release notes thank them together with you.
- If it belongs to an issue, write a line `Issue: #123` (several: `Issue: #12, #15`) in the description; the release notes link the issue and it gets a "Released in" comment. Never use `Fixes #123` or another closing keyword (the check refuses it): issues are closed by hand.
- If it fixes a vulnerability reported through a security advisory, add a line `Advisory: GHSA-xxxx-xxxx-xxxx`; the release notes link the advisory and thank everyone it credits. If the release cannot read the advisory yet (a draft), it says so in the run summary: then add `Reported-by: @login` as well.
- If people running an instance must do something before or after updating, describe it in a `## Breaking changes` section. A pull request labelled `changelog: breaking` needs one; it appears at the top of the release.

## Pull request titles

The title is copied into the release notes, so it describes the change for someone who uses the app. It has two parts, `<scope>: <Text>`, like `learning: Show the due forecast on the overview`. The scope tells which part of the app changed and groups the lines of the notes; the label says what kind of change it is (feature, fix, ...).

### Scopes

| Scope | What it covers |
| :--- | :--- |
| `learning` | Learning sessions, exercises, answers, spaced repetition, Learn today |
| `topics` | Topic, collection and topic list pages |
| `packs` | Learning content: datasets, packs, maps, flags and pictures |
| `stats` | Overview, statistics, gems and personal bests |
| `account` | Sign-up, sign-in, passkeys, two-factor, recovery and the settings |
| `notifications` | Inbox, Web Push and reminders |
| `admin` | Admin area |
| `app` | What spans the app: layout, navigation, theme, languages, start and legal pages, installing it |
| `self-hosting` | Configuration, Docker image, deploy, mail and OpenID Connect for operators |
| `docs` | Documentation site |

Only with the label `changelog: internal`, for changes nobody using the app notices:

| Scope | What it covers |
| :--- | :--- |
| `ci` | GitHub Actions |
| `tests` | Unit and end-to-end tests |
| `release` | Release notes and tooling |
| `repo` | README, CLAUDE.md, CONTRIBUTING and other repository files |
| `refactor` | Code changes nobody notices |

The scope `deps` belongs to `changelog: dependencies` only (see Dependency updates below).

Pick the scope where a user notices the change. When it touches several, take the main one, or split the pull request. The list lives in [`.github/release.json`](.github/release.json); a new scope is added there. The internal scopes are shared by every repository that uses [SkyBot](https://github.com/Skyfay/SkyBot).

### The text

- Imperative English starting with a capital letter, like a commit subject: "Add …", "Show …", "Fix …", "Let …".
- Say what a user notices, in the words of the app (topic, pack, map, statistics, sign-in), not how it is built (files, functions, workflows, libraries).
- No type prefix (`feat:`), no tag in brackets, no full stop. The `Changelog` check refuses these and unknown scopes. Keep it short where you can; a longer title is fine when the change needs it.
- For a fix, name what was wrong from the user's side.
- If one line cannot say it, keep the title short and add a `## Changelog` section with one bullet per change to the description; its bullets replace the title in the notes and may start with a scope of their own.
- Pull requests labelled `changelog: internal` do not appear in the notes. Their titles only need to be clear to the people reading the history.

| Instead of | Write |
| :--- | :--- |
| `feat: periodic table` | `packs: Add a chemistry topic with the periodic table` |
| Refactor map hit testing | `learning: Make the dots of small countries easier to tap on the map` |
| Fix bug in stats.ts | `stats: Fix the due forecast counting cards twice` |
| Update de.json | `app: Translate the statistics page into German` |
| Bump vitest | `deps: Update dependencies` (with `changelog: dependencies`, once a month for all of them) |

Maintainers adjust the title or add the `## Changelog` section of a contributor's pull request before merging it.

### Dependency updates

Dependencies are updated together, about once a month, in one pull request `deps: Update dependencies` labelled `changelog: dependencies`. It appears as a line under 📦 Dependencies in the notes and is a patch step. Two exceptions:

- An update that fixes a security vulnerability gets `changelog: security`, a user-facing scope and the advisory in the title, like `self-hosting: Update sharp to fix CVE-2026-1234`.
- An update operators notice (a new Node version in the Docker image, a raised minimum version of a runtime) gets `changelog: improvement`, or `changelog: breaking` with a `## Breaking changes` section when operators must act.

## Release pull requests

A release is a pull request from `dev` into `main`. The release bot opens it once a maintainer merges the bot's preparation pull request (`skyfay/release-next`), which sets the version; do not commit to that branch. Its title is `Release - <subtitle>`, like `Release - New topics and constellations`: the subtitle, in English, becomes the heading on top of the release notes and the message of the release tag, `vX.Y.Z - <subtitle>`. The release itself is always named `vX.Y.Z`. The version comes from `package.json`; writing it in the title is optional (`Release v1.1.0 - …`), and then it must match. Plain `Release` takes the automatic subtitle from short feature titles (`pnpm release:preview` shows it), or the version alone. Its description is optional: text written there (Markdown, English) appears at the top of the release notes, under the subtitle and above "What's Changed". See [the release guide](docs/developer-guide/releases.md).
