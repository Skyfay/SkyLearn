# Updates

SkyLearn is released from its `main` branch: every release is a merge into `main` and a tag like `v1.4.0` with notes on [GitHub Releases](https://github.com/Skyfay/SkyLearn/releases). Your fork takes over a release by merging it into its own `main`. Workers Builds then applies the new migrations and deploys.

::: tip Read the release notes first
Changes that need something from operators, a new variable or a new secret, are listed under **⚠️ Breaking Changes** at the top of the release notes.
:::

## On GitHub

Open your fork and use **Sync fork → Update branch**. That merges upstream `main`, which always is the latest release, into your `main`.

If GitHub reports a conflict, it is almost always `wrangler.jsonc`: the release changed a line you changed too. Take the release over on the command line instead.

## On the command line

```bash
git fetch upstream --tags
git merge v1.4.0          # the release you want
git push
```

When `wrangler.jsonc` conflicts, keep your values (domain, database id, vars) and take over what the release added, typically a new variable with its comment. Then `git add wrangler.jsonc`, `git commit` and push.

## Automatically

A scheduled GitHub Actions workflow in your fork can merge the latest release on its own. This is optional. It is only safe while you read the release notes of what it merges.

```yaml
# .github/workflows/sync-upstream.yml
name: Sync upstream release
on:
  schedule:
    - cron: "0 4 * * 1" # Mondays, 04:00 UTC
  workflow_dispatch:
permissions:
  contents: write
jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - run: |
          git config user.name "github-actions"
          git config user.email "github-actions@users.noreply.github.com"
          git remote add upstream https://github.com/Skyfay/SkyLearn.git
          git fetch upstream --tags
          latest=$(git tag --list 'v*' --sort=-v:refname | head -n 1)
          git merge --no-edit "$latest"
          git push
```

A conflict makes the run fail, and nothing is pushed: resolve it on the command line as above.

## Database migrations

Migrations are SQL files in `migrations/` and only ever added, never changed. The deploy command (`pnpm db:migrate:remote && pnpm exec wrangler deploy`) applies the new ones before the new Worker goes live. Releases keep schema changes backward compatible, so the running version keeps working while the migration runs.

Skipping releases is fine: merging a later release brings all migrations in between.
