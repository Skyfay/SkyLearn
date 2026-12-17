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
| `pnpm validate` | Content check, lint, type check and unit tests. CI runs the same plus the build. |
| `pnpm build` | Production build into `dist/`. |
| `pnpm e2e` | Playwright tests against a production build, with its own database and an OpenID Connect stand-in. |
| `pnpm db:migrate:local` | Apply new migrations to the local database. |
| `pnpm db:diff <name>` | Write the next migration from `prisma/schema.prisma`. |
| `pnpm content:update` | After changing `content/`: update the content lock and the JSON schemas. |

## Local settings

`.dev.vars` holds the local values of variables and secrets and overrides `wrangler.jsonc`. To try your instance's look, set `APP_NAME`, `ACCENT_COLOR` or `LANDING_PAGE` there. The [configuration reference](/self-hosting/configuration) lists everything.

## Layout

```
src/client/     React app: routes, components, design tokens (styles.css)
src/worker/     Hono API, Better Auth, database access, mail, notifications
src/shared/     Code for both sides: i18n, content schemas, exercises, instance settings
messages/       UI texts (en.json is the source, de.json the German translation)
content/        Learning content as JSON: datasets and packs
prisma/         Database schema; migrations/ holds the SQL
e2e/            Playwright tests
docs/           This site
```
