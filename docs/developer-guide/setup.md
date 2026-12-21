# Local setup

You need Node 24 and pnpm 10. Nothing else: the Worker runs locally in workerd, with a local D1 database.

```bash
git clone https://github.com/Skyfay/SkyLearn.git
cd SkyLearn
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

The app runs on [http://localhost:5173](http://localhost:5173). Mails are not sent: with the default mail provider their content, including codes, is printed in the terminal. To try another provider, set `MAIL_PROVIDER` and its settings in `.dev.vars`.

## Commands

| Command | What it does |
| :--- | :--- |
| `pnpm dev` | App, Worker and local D1 with hot reload. |
| `pnpm validate` | Content check, lint, type check and unit tests. CI runs the same plus the build, the Playwright tests and the docs build on every pull request. |
| `pnpm build` | Production build into `dist/`. |
| `pnpm build:server` | After `pnpm build`: the Node server of the Docker image into `dist/server/index.mjs`; `pnpm start` runs it. |
| `pnpm e2e` | Playwright tests against a production build on port 5174, with their own database and stand-ins for OpenID Connect, push and mail. `SKYLEARN_E2E_TARGET=node` or `docker` runs them against the Node server or the image. |
| `pnpm db:migrate:local` | Apply new migrations to the local database. |
| `pnpm db:diff <name>` | Write the next migration from `prisma/schema.prisma`. |
| `pnpm content:update` | After changing `content/`: update the content lock and the JSON schemas. |
| `pnpm cf-typegen` | After changing `wrangler.jsonc`: regenerate the Worker's types. |
| `pnpm vapid:generate` | Print a Web Push key pair. |
| `pnpm maps:build` | Cut the maps in `content/maps/` again from their sources (only when a map changes). |

## Local settings

`.dev.vars` holds the local values of variables and secrets and overrides `wrangler.jsonc`. To try your instance's look, set `APP_NAME`, `ACCENT_COLOR` or `LANDING_PAGE` there. The [configuration reference](/self-hosting/configuration) lists everything.

## Layout

```
src/client/     React app: routes, components, design tokens (styles.css)
src/worker/     Hono API, Better Auth, database access, mail, notifications
src/node/       Node server of the Docker image: runs the Worker with D1 on a SQLite file
src/shared/     Code for both sides: i18n, content schemas, exercises, instance settings
messages/       UI texts (en.json is the source, de.json the German translation)
content/        Learning content as JSON: datasets and packs
prisma/         Database schema; the SQL migrations are in migrations/
public/         Static files: icons, the service worker
scripts/        Content build, maps, release tooling
e2e/            Playwright tests
docs/           This site
```
