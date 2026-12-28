# Contributing

Thanks for helping with SkyLearn. Contributions of all sizes are welcome: a fix, a translation, a new learning pack, a feature.

## Where things are written down

- **[CONTRIBUTING.md](https://github.com/Skyfay/SkyLearn/blob/dev/CONTRIBUTING.md)**: how a pull request should look, including its title and changelog label.
- **[CLAUDE.md](https://github.com/Skyfay/SkyLearn/blob/dev/CLAUDE.md)**: the rules for code, content, migrations, auth and tests, for people and coding agents alike. Read it before your first change.
- **[content/README.md](https://github.com/Skyfay/SkyLearn/blob/dev/content/README.md)**: the format of datasets and packs, for new learning content.

## The short version

1. Branch from `dev`, and open the pull request into `dev`. `main` only receives releases.
2. One change per pull request.
3. Run `pnpm validate` and `pnpm build` before you open it, and `pnpm e2e` when you touched sign-in, setup or settings (CI runs it on every pull request too).
4. Write the title as `<scope>: <Text>`, the change a user notices, like `learning: Show the due forecast`: it becomes the line in the release notes (scopes in CONTRIBUTING.md).

## Branches and releases

| Branch | Deploys to |
| :--- | :--- |
| `dev` | The test instance. Every merged pull request goes live there. |
| `main` | skylearn.app. A release is a pull request from `dev` into `main`. |

Release notes are written from the merged pull requests and their labels. Nobody writes release notes by hand: see [Releases](/developer-guide/releases).

## Next

- [Local setup](/developer-guide/setup): run the app on your machine.
- [Documentation](/developer-guide/docs): work on this site.
- [Releases](/developer-guide/releases): how a release is prepared and published.
