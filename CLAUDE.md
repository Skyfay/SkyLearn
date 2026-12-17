# SkyLearn

A mobile-first learning app at skylearn.app. It shows how well you know something (countries, flags, Greek gods, Roman numerals, times tables, ...) and plans reviews with spaced repetition (FSRS). One Cloudflare Worker serves the React SPA, the learning content as static files and the Hono API with Better Auth; D1 is the only database. The repository is private for now and will be opened once the app is stable, so work as if it were public already.

## Sources of truth

| Topic | Where |
| :--- | :--- |
| Architecture, data model, auth flows, learning logic, first packs | Architecture document (Claude Doc, German, internal): https://claude.ai/artifact/D92rkdwmK2pTjsGiKDWTQR |
| Look and layout of every screen | Design canvas "SkyLearn Design-System", round 3: https://claude.ai/artifact/LWw7RSdr8aBE58B9wBkAfn |
| Design tokens in code | `src/client/styles.css` |

When this file and the architecture document disagree, the code and this file win for what is built, the document for what is planned.

## Rules

1. **English everywhere** in the repository: code, comments, commits, pull requests, issues, README and docs. German appears only in German language files: `messages/de.json` and, later, `content/datasets/*/i18n/de.json`. German UI text uses "du" and Swiss spelling (ss, never ß).
2. **pnpm 10 and Node 24.** Never npm or yarn. One package, no monorepo tool.
3. **Every UI string is a Paraglide message** in `messages/en.json` (source, required) and `messages/de.json` with the same keys (a test checks it). Import them as `m` from `@/paraglide/messages.js`. Routes are canonical English paths (`/learn`); Paraglide adds the locale prefix (`/de/learn`), so never build localized URLs by hand. The list of locales lives only in `project.inlang/settings.json` (`src/shared/i18n.ts` reads it).
4. **Colours only as tokens.** Use the Tailwind classes of the tokens in `src/client/styles.css` (`bg-card`, `text-muted-foreground`, `text-brand-text`, `bg-brand-soft`, `border-brand-line`, `shadow-card`, ...), never hex values in components. Dark is the default theme, light must work too.
5. **shadcn/ui on Base UI** lives in `src/client/components/ui/` and is generated (`pnpm dlx shadcn add <name>`); keep edits there small. After adding a component, fix its `cn` import to `@/lib/utils` if the CLI wrote `from "cn"`, and do not keep a `cn` package in `package.json`. Base UI buttons that render a link need `nativeButton={false}`. Icons come from `lucide-react`.
6. **Database access only under `src/worker/db/`**, and SQLite-specific SQL only in the session upload (`saveSession()`, planned), so a later PostgreSQL/Docker build stays possible. Create a Prisma client per request (`createPrisma(env)`); D1 has no transactions, use `env.DB.batch()` where atomicity matters.
7. **Migrations are new files.** Change `prisma/schema.prisma`, run `pnpm db:diff <name>` (writes `migrations/000N_<name>.sql`), review it, apply with `pnpm db:migrate:local`. Never edit an applied migration. Keep changes backward compatible: add a column first, remove the old one in a later release.
8. **Content is code**: datasets and packs are JSON files under `content/` (format in `content/README.md`), checked by the Zod schemas in `src/shared/content/` on every build and in CI. Item keys and exercise IDs are stable forever; progress hangs on `dataset_id + item_key + exercise_id`. A key or ID that disappears must be listed in `content/renames.json` (renamed or removed); the check compares against `content/content-lock.json`. After any content change run `pnpm content:update` and commit the lock and `content/schemas/` with it. Exercise modules exist only through `src/shared/exercises/registry.ts`.
9. **Mail goes through `sendMail()`** in `src/worker/mail/send-mail.ts` only (Cloudflare Email Service binding `EMAIL`). Sender `no-reply@mail.skylearn.app`, Reply-To `support@skylearn.app`. `pnpm dev` only logs mails.
10. **Notifications go through `notify()`** in `src/worker/notifications/service.ts` only: it applies the user's preferences per type and channel and the quiet hours, then hands the notice to every channel in `channels/index.ts` (in-app inbox, Web Push). A new type needs an id in `src/shared/notifications.ts`, defaults there and its texts (`notify_<type>_*`); a new channel (email, ...) is a provider implementing `Channel` plus its id in `CHANNELS`. Texts are never stored, only type and parameters. Push goes only to known push-service hosts (`push-endpoint.ts`).
11. **No secrets in the repository.** Worker secrets (`BETTER_AUTH_SECRET`, `VAPID_PRIVATE_KEY`, the SkyAuth client secret) are set with `wrangler secret put`; local values go in `.dev.vars` (copy `.dev.vars.example`).
12. **`dev` deploys the test instance, `main` production**, both through Cloudflare Workers Builds. Work on a feature branch with a name of the form `skyfay/<topic>` (never `claude/...`) from `origin/dev`, run `pnpm validate` and `pnpm build`, push the branch and open a pull request into `dev`; it goes live on dev.skylearn.app once merged. A release is a pull request from `dev` into `main`. The owner merges every pull request with a merge commit (no squash). Commit subjects are imperative English without a type prefix. Commits and pull requests carry no AI attribution: no `Co-Authored-By` trailer, no "Generated with" line, no "Requested by", project thread or session links.
13. **Releases come from pull requests** (`scripts/release/README.md`). Give every pull request exactly one changelog label from `.github/changelog.json` (`changelog: feature`, `changelog: content`, `changelog: fix`, `changelog: security`, ...) or `changelog: internal` (CI, tests, tooling, refactoring, follow-ups to unreleased work); labels without the prefix belong to issues and do not count. Name reporters with `Reported-by: @login` in the description; the notes thank them and outside authors automatically. The title becomes the line in the release notes: write it as the change a user of the app notices, following "Pull request titles" in `CONTRIBUTING.md`, or add a `## Changelog` section with bullets to the description. One change per pull request. Merging into `main` updates a draft release; the owner publishes it in GitHub, which creates the tag. Never tag or write release notes by hand.

## Commands

```bash
pnpm dev                 # SPA + Worker (workerd) + local D1 on http://localhost:5173
pnpm db:migrate:local    # apply migrations to the local D1 (needed once before pnpm dev)
pnpm validate            # content check, lint, typecheck, tests (CI runs the same plus the build; pnpm e2e runs in CI only on dev, main or by hand)
pnpm content:update      # after changing content/: raise dataset versions in content-lock.json, regenerate content/schemas/
pnpm e2e                 # Playwright tests against a production build (own server on :5174, SKYLEARN_E2E_PORT moves it; own D1, SkyAuth stand-in)
pnpm build               # production build into dist/ (CLOUDFLARE_ENV=dev for the test instance)
pnpm db:diff <name>      # next migration from prisma/schema.prisma
pnpm cf-typegen          # regenerate src/worker/worker-configuration.d.ts after changing wrangler.jsonc
pnpm maps:build          # cut content/maps/ from Natural Earth again (only when a map changes; commit the result)
pnpm vapid:generate      # a VAPID key pair for Web Push (once per Worker; a new pair drops every subscription)
pnpm release:preview     # the release notes the next draft would get (needs gh)
```

`pnpm install` runs `pnpm generate` (Prisma client and Paraglide messages); both outputs, `src/worker/db/generated/` and `src/client/paraglide/`, are not committed. `src/client/routeTree.gen.ts` is generated by the router plugin during `pnpm dev`/`build` and is committed, so the type check works on a fresh checkout.

## Layout

```
src/client/routes/        TanStack Router file routes; _app.tsx is the sidebar layout of the app pages
src/client/components/    layout/ (sidebar, top bar, mobile tab bar), ui/ (shadcn, generated)
src/client/styles.css     Tailwind 4 setup and the design tokens
src/worker/app.ts         Hono app under /api: per-request Prisma + Better Auth, /api/auth/*, /api/health
src/worker/auth.ts        Better Auth config (plugins are added feature by feature)
src/worker/db/            Prisma client factory; all database access goes here
src/worker/mail/          sendMail() and the translated mail templates
src/worker/notifications/ notify(), channels (in-app, push), the daily reminder of the cron, /api/notifications
public/sw.js              service worker: shows push messages (no offline cache yet)
src/shared/               code for both sides: i18n, content schemas and checks, exercise registry, later FSRS config, awards
messages/                 UI translations (Paraglide)
content/                  learning content (datasets and packs); scripts/content/ builds it into public/content/ and public/flags/ (not committed)
prisma/schema.prisma      database schema; migrations/ holds the SQL Wrangler applies
brand/                    logo sources (glyph, app icon, wordmarks); favicons and PWA icons are in public/
e2e/                      Playwright tests; server.mjs starts the app and the SkyAuth stand-in, fixtures.ts holds the helpers
```

## Design

From the design canvas, round 3: graphite surfaces with a single accent, ultramarine (`#4d5eff` dark, `#3d4bff` light). Font Geist, numbers and small labels in Geist Mono (self-hosted via Fontsource, no Google Fonts). Cards have a 16 px radius, a 1 px border and the `shadow-card` highlight; dotted backgrounds (`--dots`) mark hero cards and empty states.

- **Desktop:** sidebar 264 px, collapsible to a 68 px icon rail (button top left, Ctrl/⌘+B). Order: main menu (Overview, Learn today, Statistics), "Topics" with the packs, the account card at the bottom. Settings are no sidebar entry: the account card opens a popover with the settings pages, theme, language, the admin dashboard (admins) and sign-out. Top bar 60 px with breadcrumb, language, theme toggle and "Start session". Content column at most 1180 px.
- **Phone:** header with logo, theme and language; bottom tab bar (Overview, Topics, raised Learn button, Statistics, Me). "Topics" is its own page (`/topics`: search, filter chips, collections; a collection shows a kind selector and a list with progress rings), "Me" (`/me`) holds what the account popover holds. Touch targets at least 44 px.
- **Gem badges:** five tiers stored as `1` to `5`, shown as Topaz (≥ 50 %), Emerald (≥ 70 %), Amethyst (≥ 80 %), Ruby (≥ 90 %), Diamond (100 %), each with its own colour and cut (design variant A2).
- **Progress colours:** new grey, learning orange, consolidated yellow, mastered green.

## Stack notes

- `@cloudflare/vite-plugin` stays on 1.x with `wrangler.jsonc`: 2.0 (December 2026) replaces it with `cloudflare.config.ts` and the new `cf` CLI. Move with `cf migrate` once that settles.
- `prisma`, `@prisma/client` and `@prisma/adapter-d1` are pinned to exactly 7.10.1 (npm `latest` points to 8.0 RC). `prisma.config.ts` names a scratch SQLite file only because the CLI needs a datasource; the Worker uses the D1 binding.
- TypeScript stays on 6.0 until `typescript-eslint` supports 7.
- Production and the test instance are separate Workers (`skylearn` on skylearn.app, `skylearn-dev` on dev.skylearn.app via `env.dev`) with their own D1 and secrets, because preview versions of one Worker would share the production database. Keep Workers Builds preview versions (non-production branch builds) off for both.

## Auth

Better Auth with SkyLearn's own plugin (`src/worker/auth/skylearn-plugin.ts`). The invariants below are security rules; keep them when changing anything in auth.

- **Allowlist:** every request to `/api/auth/*` passes `checkEndpoint()` in `src/worker/auth/policy.ts`. An endpoint that is not listed (also one a new plugin brings) is refused, so add it there with its access level, freshness and allowed body keys.
- **Restricted sessions:** a new session takes its restriction from the account in `databaseHooks.session.create.before`, whatever the sign-in method: `setup` until the account has a username and a method, `recovery` while `user.recovery_started_at` is set. Restricted sessions reach only the setup endpoints.
- **Email code:** it only creates accounts or resumes an unfinished setup, and resuming removes everything added before. It never signs in a finished account; that refusal sits at session creation and answers like a wrong code.
- **Recovery:** a valid recovery code removes every old sign-in method, two-factor, remembered device and session at once (`startRecovery()`); finish-setup ends the recovery.
- **Auth epoch:** recovery and an email-code resume raise `user.auth_epoch` in the same batch that removes the methods. A request pins the epoch of its account before any credential is checked (current session, email, passkey id or two-factor challenge); a session it writes under an older epoch is deleted again, a method it stores under an older epoch is removed together with every session (`evictStaleWrites()`), and a session from an older epoch is refused on use. Auth requests run to the end even if the client disconnects (`waitUntil` in `app.ts`), so that clean-up is never skipped. Hooks see Better Auth path templates (`/callback/:id`), not concrete paths. New session-creating or method-storing paths need the same fence.
- **Credential changes** (passkey replaces password, password change, two-factor off) also delete the two-factor "remember this device" rows.
- **SkyAuth** (Pocket ID): redirect URI `https://skylearn.app/api/auth/callback/skyauth`, PKCE on. Pocket ID users can change their email without confirming it, so its email is never trusted: SkyAuth never creates accounts (`disableSignUp`), it is linked only on request while signed in, and sign-in finds the account only through the Pocket ID user id (`sub`). The error for "not linked" and "no account" is the same, so it reveals no addresses.
- **Tests:** every account feature has a Playwright test in `e2e/` (passkeys through a virtual authenticator, codes read from the logged mails, SkyAuth against the stand-in in `e2e/server.mjs`). A change to sign-in, setup, recovery or settings comes with its test.
- **Admins:** `role = 'admin'`, handed out by admins in the admin area; `ADMIN_USER_IDS` (comma-separated) is only an optional fallback and normally empty. The account menu shows "Admin dashboard" to admins. The admin API (`src/worker/admin/routes.ts`, not Better Auth's admin endpoints) checks the role on every request, refuses password admins without the authenticator app, needs a fresh sign-in for role changes and deletion, never acts on the caller or on another admin (ban, delete), and writes every action to `admin_audit_log` in the same D1 batch. Admins see sign-in data and totals, never single answers. An account gets the role when it is created only while no account has it and no other account has finished its setup (`grantAdminToFirstUser()`); migration `0011_first_admin` gave it to the oldest finished account of instances that had none. The last account with the role can neither lose it nor delete itself (`LAST_ADMIN`). Admins may take reserved usernames.
- **Secrets:** the Worker refuses to start auth with a `BETTER_AUTH_SECRET` shorter than 32 characters. Turnstile is off unless `TURNSTILE_ENABLED` is `"true"` (production on, test instance off); once on, it refuses to start without both keys. Cloudflare's Turnstile test keys are accepted only when `APP_URL` is localhost.

## Deploy setup

Both D1 databases exist with jurisdiction `eu` (data stays in the EU): `skylearn` for production, `skylearn-preview` for the test instance (created under that name). Any new database must be created the same way (`wrangler d1 create <name> --jurisdiction eu`). Each Worker has its own secrets `BETTER_AUTH_SECRET`, `VAPID_PRIVATE_KEY` (with the matching `VAPID_PUBLIC_KEY` var in `wrangler.jsonc`) and, once it has a Pocket ID client, `SKYAUTH_CLIENT_SECRET`; production also `TURNSTILE_SECRET_KEY`. Workers Builds: `skylearn` builds `main` with build command `pnpm build` and deploy command `pnpm db:migrate:remote && pnpm exec wrangler deploy`; `skylearn-dev` builds `dev` with build command `CLOUDFLARE_ENV=dev pnpm build` and deploy command `pnpm db:migrate:remote:dev && pnpm exec wrangler deploy`. dev.skylearn.app always stays behind Cloudflare Access.

## Keeping this file useful

Rules and facts a reader cannot get from the code, short and concrete. No histories, nothing a file or `git log` already shows. When a rule changes, edit it in place.
