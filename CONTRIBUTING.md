# Contributing

Thanks for helping with SkyLearn. The conventions for code, content and tests are in [CLAUDE.md](CLAUDE.md), which people and coding agents both follow. This file covers the pull request itself.

## Pull requests

- Branch from `dev` and open the pull request into `dev`. `main` only receives releases.
- One change per pull request: one feature, one fix, one new pack. Unrelated changes go in separate pull requests, so each gets its own line in the release notes.
- Run `pnpm validate` and `pnpm build` before opening it.
- Give it one changelog label, like `changelog: feature` or `changelog: fix`. Maintainers set it if you cannot.
- The labels, the lines of the description (`Issue: #123` instead of `Fixes #123`, `Reported-by: @login`, `Advisory: GHSA-…`) and the `## Changelog` and `## Breaking changes` sections are described in [Skyfay Workflows' AGENTS.md](https://github.com/Skyfay/Workflows/blob/v1/AGENTS.md), the release rules every Skyfay repository shares. SkyLearn adds two labels: `changelog: content` for new or changed learning content and `changelog: design` for a visible change to look or layout.

## Pull request titles

The title is copied into the release notes, so it describes the change for someone who uses the app. It has two parts, `<scope>: <Text>`, like `learning: Show the due forecast on the overview`. The scope tells which part of the app changed and groups the lines of the notes, the label says what kind of change it is (feature, fix, ...).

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

The scope `deps` belongs to `changelog: dependencies` only: dependencies are updated together once a month (see AGENTS.md).

Pick the scope where a user notices the change. When it touches several, take the main one, or split the pull request. The list lives in [`.github/release.json`](.github/release.json), a new scope is added there. The internal scopes are shared by every repository that uses [Skyfay Workflows](https://github.com/Skyfay/Workflows).

### The text

- Imperative English starting with a capital letter, like a commit subject: "Add …", "Show …", "Fix …", "Let …".
- Say what a user notices, in the words of the app (topic, pack, map, statistics, sign-in), not how it is built (files, functions, workflows, libraries).
- No type prefix (`feat:`), no tag in brackets, no full stop. The `Changelog` check refuses these and unknown scopes. Keep it short where you can, a longer title is fine when the change needs it.
- For a fix, name what was wrong from the user's side.
- If one line cannot say it, keep the title short and add a `## Changelog` section with one bullet per change to the description. Its bullets replace the title in the notes and may start with a scope of their own.
- Pull requests labelled `changelog: internal` do not appear in the notes. Their titles only need to be clear to the people reading the history.

| Instead of | Write |
| :--- | :--- |
| `feat: periodic table` | `packs: Add a chemistry topic with the periodic table` |
| Refactor map hit testing | `learning: Make the dots of small countries easier to tap on the map` |
| Fix bug in stats.ts | `stats: Fix the due forecast counting cards twice` |
| Update de.json | `app: Translate the statistics page into German` |
| Bump vitest | `deps: Update dependencies` (with `changelog: dependencies`, once a month for all of them) |

Maintainers adjust the title or add the `## Changelog` section of a contributor's pull request before merging it.

## Release pull requests

A release is a pull request from `dev` into `main`, opened by the release bot and titled `Release vX.Y.Z` with the version it releases. Maintainers handle it. How it works is in [AGENTS.md](https://github.com/Skyfay/Workflows/blob/v1/AGENTS.md) and [the release guide](docs/developer-guide/releases.md).
