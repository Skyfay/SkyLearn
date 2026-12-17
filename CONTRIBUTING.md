# Contributing

Thanks for helping with SkyLearn. The conventions for code, content and tests are in [CLAUDE.md](CLAUDE.md), which people and coding agents both follow. This file covers the pull request itself.

## Pull requests

- Branch from `dev` and open the pull request into `dev`. `main` only receives releases.
- One change per pull request: one feature, one fix, one new pack. Unrelated changes go in separate pull requests, so each gets its own line in the release notes.
- Run `pnpm validate` and `pnpm build` before opening it.
- Give it one changelog label, like `changelog: feature` or `changelog: fix` (see [scripts/release/README.md](scripts/release/README.md)). Maintainers set it if you cannot.
- If someone reported the problem, add a line `Reported-by: @login` to the description; the release notes thank them together with you.
- If it closes an issue, write `Fixes #123` in the description; the release notes link the issue.
- If people running an instance must do something before or after updating, describe it in a `## Before updating` section. A pull request labelled `changelog: breaking` needs one; it appears at the top of the release.

## Pull request titles

The title is copied into the release notes as it is, so it describes the change for someone who uses the app.

- Imperative English in sentence case, like a commit subject: "Add …", "Show …", "Fix …", "Let …".
- Say what a user notices, in the words of the app (topic, pack, map, statistics, sign-in), not how it is built (files, functions, workflows, libraries).
- No type prefix (`feat:`), no tag in brackets, no full stop, at most 90 characters. The `Changelog label` check refuses these.
- For a fix, name what was wrong from the user's side.
- If one line cannot say it, keep the title short and add a `## Changelog` section with one bullet per change to the description; its bullets replace the title in the notes.
- Pull requests labelled `changelog: internal` do not appear in the notes. Their titles only need to be clear to the people reading the history.

| Instead of | Write |
| :--- | :--- |
| `feat: periodic table` | Add a chemistry topic with the periodic table |
| Refactor map hit testing | Make the dots of small countries easier to tap on the map |
| Fix bug in stats.ts | Fix the due forecast counting cards twice |
| Update de.json | Translate the statistics page into German |
| Add PackStartDialog component | Start every learning mode from one dialog on the topic page |

Maintainers adjust the title or add the `## Changelog` section of a contributor's pull request before merging it.
