# SkyLearn

A learning app for phone and desktop at skylearn.app. It shows how well you know something (countries, flags, Greek gods, Roman numerals, times tables, ...) and plans reviews with spaced repetition (FSRS). One Cloudflare Worker serves the React SPA, the learning content as static files and the Hono API with Better Auth; D1 is the only database. The repository is private for now and will be opened once the app is stable, so work as if it were public already.

## Sources of truth

The code and this file describe what is built. Design tokens live in `src/client/styles.css`, the content format in `content/README.md`, the release process in `docs/developer-guide/releases.md` and the README of [SkyBot](https://github.com/Skyfay/SkyBot), whose release tool and workflows this repository calls. The VitePress site in `docs/` documents the app for operators and contributors (self-hosting, every variable and secret): a change to a setting, a secret or the deploy updates its page in the same pull request.

## Rules

1. **English everywhere** in the repository: code, comments, commits, pull requests, issues, README and docs. German appears only in German language files: `messages/de.json` and, later, `content/datasets/*/i18n/de.json`. German UI text uses "du" and Swiss spelling (ss, never ß).
2. **pnpm 10 and Node 24.** Never npm or yarn. One package, no monorepo tool; the documentation site in `docs/` is a separate project with its own `package.json` and lockfile.
3. **Every UI string is a Paraglide message** in `messages/en.json` (source, required) and `messages/de.json` with the same keys (a test checks it). Import them as `m` from `@/paraglide/messages.js`. Routes are canonical English paths (`/learn`); Paraglide adds the locale prefix (`/de/learn`), so never build localized URLs by hand. The list of locales lives only in `project.inlang/settings.json` (`src/shared/i18n.ts` reads it).
4. **Colours only as tokens.** Use the Tailwind classes of the tokens in `src/client/styles.css` (`bg-card`, `text-muted-foreground`, `text-brand-text`, `bg-brand-soft`, `border-brand-line`, `shadow-card`, ...), never hex values in components. Dark is the default theme, light must work too.
5. **shadcn/ui on Base UI** lives in `src/client/components/ui/` and is generated (`pnpm dlx shadcn add <name>`); keep edits there small. After adding a component, fix its `cn` import to `@/lib/utils` if the CLI wrote `from "cn"`, and do not keep a `cn` package in `package.json`. Base UI buttons that render a link need `nativeButton={false}`. Icons come from `lucide-react`.
6. **Database access only under `src/worker/db/`**, through `env.DB` (the D1 API) or Prisma. SQL must run on SQLite in D1 and in `node:sqlite` (the Docker image gives the Worker the D1 API on a SQLite file, `src/node/d1.ts`). Create a Prisma client per request (`createPrisma(env)`); D1 has no transactions, use `env.DB.batch()` where atomicity matters (a real transaction in the image).
7. **Migrations are new files.** Change `prisma/schema.prisma`, run `pnpm db:diff <name>` (writes `migrations/000N_<name>.sql`), review it, apply with `pnpm db:migrate:local`. Never edit an applied migration. Keep changes backward compatible: add a column first, remove the old one in a later release.
8. **Content is code**: datasets and packs are JSON files under `content/` (format in `content/README.md`), checked by the Zod schemas in `src/shared/content/` on every build and in CI. Item keys and exercise IDs are stable forever; progress hangs on `dataset_id + item_key + exercise_id`. A key or ID that disappears must be listed in `content/renames.json` (renamed or removed); the check compares against `content/content-lock.json`. After any content change run `pnpm content:update` and commit the lock and `content/schemas/` with it. Exercise modules exist only through `src/shared/exercises/registry.ts`.
9. **Mail goes through `sendMail()`** in `src/worker/mail/send-mail.ts` only. The provider comes from `MAIL_PROVIDER` (`src/worker/mail/config.ts`): `cloudflare` (Email Service binding `EMAIL`, the default), `smtp`, `resend`, `postmark`, `brevo` or `none`; a new provider is a `MailProviderFactory` in `src/worker/mail/providers/` plus its id in `MAIL_PROVIDERS`. With `none` nothing is sent and registration skips the email code (`/account/register`), so code paths that need mail must check `emailCodesEnabled()`. Sender `MAIL_FROM`, Reply-To `MAIL_REPLY_TO`. `pnpm dev` only logs mails.
10. **Notifications go through `notify()`** in `src/worker/notifications/service.ts` only: it applies the user's preferences per type and channel and the quiet hours, then hands the notice to every channel in `channels/index.ts` (in-app inbox, Web Push). A new type needs an id in `src/shared/notifications.ts`, defaults there and its texts (`notify_<type>_*`); a new channel (email, ...) is a provider implementing `Channel` plus its id in `CHANNELS`. Texts are never stored, only type and parameters. Push goes only to known push-service hosts (`push-endpoint.ts`).
11. **Nothing operator-specific in code or messages.** An instance's name, logo, accent colour, start page, footer links and notes come from the vars read by `readInstance()` in `src/shared/instance.ts`; the Worker writes them into index.html (`src/worker/html.ts`) and the SPA reads them from `@/lib/instance`. Messages that name the instance or its OpenID Connect sign-in use `{app}` and `{provider}` (pass `brand`); "SkyLearn" appears literally only where the open-source project itself is meant (open-source section, source link). The "Source code" link (`SOURCE_CODE` in `src/shared/open-source.ts`) is not configurable.
12. **No secrets in the repository.** Worker secrets (`BETTER_AUTH_SECRET`, `VAPID_PRIVATE_KEY`, the OpenID Connect client secrets `OIDC_CLIENT_SECRET_<ID>`, the mail provider's `SMTP_PASSWORD` or `MAIL_API_KEY`) are set with `wrangler secret put`; local values go in `.dev.vars` (copy `.dev.vars.example`).
13. **`dev` deploys the test instance, `main` production**, both through Cloudflare Workers Builds. Work on a feature branch from `origin/dev`, run `pnpm validate` and `pnpm build`, push the branch and open a pull request into `dev`; it goes live on dev.skylearn.app once merged. A release is a pull request from `dev` into `main`. The owner merges every pull request with a merge commit (no squash). Commit subjects are imperative English without a type prefix. Commits and pull requests carry no AI attribution: no `Co-Authored-By` trailer, no "Generated with" line, no "Requested by", project thread or session links.
14. **Releases come from pull requests** (`docs/developer-guide/releases.md`, rules in SkyBot's README). Give every pull request exactly one changelog label (`changelog: feature`, `changelog: improvement`, `changelog: content`, `changelog: fix`, `changelog: security`, ...; SkyBot's shared ones plus those in `.github/release.json`) or `changelog: internal` (CI, tests, tooling, refactoring, follow-ups to unreleased work, dependency updates with the scope `deps`; Dependabot pull requests count as internal without a label). A dependency update that fixes a vulnerability is `changelog: security` with a user-facing scope and the advisory in the title (`self-hosting: Update sharp to fix CVE-2026-1234`); one operators notice (a new Node version in the image, a raised minimum version) is `changelog: improvement`, or `changelog: breaking` when they must act. Labels without the prefix belong to issues and do not count. Name reporters with `Reported-by: @login`, closed issues with `Fixes #N` and fixed security advisories with `Advisory: GHSA-…` in the description; the notes thank them and outside authors and link the issue automatically. What operators must do on updating goes in a `## Breaking changes` section (required with `changelog: breaking`); it lands at the top of the release. The title becomes the line in the release notes: `<scope>: <Text>` with a scope from `.github/release.json` (`learning: Show the due forecast`), the text written as the change a user of the app notices, following "Pull request titles" in `CONTRIBUTING.md`, or add a `## Changelog` section with bullets to the description. One change per pull request. `changelog: breaking` is a minor step; a major version only when the owner asks for it. Before the release pull request, `pnpm release:prepare` on `dev` sets the version (`pnpm release:preview` shows version, title and notes first). The release pull request is titled `Release vX.Y.Z - <subtitle>`, the subtitle becomes the release title (`Release vX.Y.Z` alone takes the automatic one from the feature titles). Merging it into `main` builds and pushes the Docker image and only then publishes the GitHub release with the tag and notes computed from the merged pull requests (`release.yml`). GitHub Releases are the only changelog; the docs page loads them in the browser. Never tag, publish a release or write release notes by hand.

## Commands

```bash
pnpm dev                 # SPA + Worker (workerd) + local D1 on http://localhost:5173
pnpm db:migrate:local    # apply migrations to the local D1 (needed once before pnpm dev)
pnpm validate            # content check, lint, typecheck, tests (CI runs the same plus the build; pnpm e2e runs in CI only on dev, main or by hand)
pnpm content:update      # after changing content/: raise dataset versions in content-lock.json, regenerate content/schemas/
pnpm e2e                 # Playwright tests against a production build (own server on :5174, SKYLEARN_E2E_PORT moves it; own D1, OpenID Connect stand-in)
pnpm build               # production build into dist/ (CLOUDFLARE_ENV=dev for the test instance)
pnpm build:server        # after pnpm build: the Node server of the Docker image into dist/server/index.mjs (pnpm start runs it)
pnpm db:diff <name>      # next migration from prisma/schema.prisma
pnpm cf-typegen          # regenerate src/worker/worker-configuration.d.ts after changing wrangler.jsonc
pnpm maps:build          # cut content/maps/ from Natural Earth and geoBoundaries again (only when a map changes; commit the result)
pnpm vapid:generate      # a VAPID key pair for Web Push (once per Worker; a new pair drops every subscription)
pnpm release:preview     # the version, title and notes the next release would get (needs gh)
pnpm release:prepare     # sets that version in package.json and docs/package.json (auto; or patch, minor, major, x.y.z; --beta)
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
src/node/                 Node server of the Docker image: runs the Worker with D1 on SQLite, static files, rate limits and the cron (Dockerfile, compose.yaml)
src/worker/mail/          sendMail() and the translated mail templates
src/worker/notifications/ notify(), channels (in-app, push), the daily reminder of the cron, /api/notifications
public/sw.js              service worker: shows push messages (no offline cache yet)
src/shared/               code for both sides: i18n, content schemas and checks, exercise registry, later FSRS config, awards
messages/                 UI translations (Paraglide)
content/                  learning content (datasets and packs); scripts/content/ builds it into public/content/, public/flags/, public/images/ and public/figures/ (not committed)
prisma/schema.prisma      database schema; migrations/ holds the SQL Wrangler applies
brand/                    logo sources (logo, the reduced mark used only for the favicon, wordmarks); favicons and PWA icons are in public/
docs/                     documentation site (VitePress, own package: cd docs && pnpm install && pnpm dev)
e2e/                      Playwright tests; server.mjs starts the app, one more instance per other mail provider and the stand-ins (OpenID Connect, push, SMTP, mail API), fixtures.ts holds the helpers
```

## Design

Graphite surfaces with a single accent, indigo: `#6366f1` in the logo, `#5b5ef0` (dark) and `#4f46e5` (light) behind white text. Font Geist, numbers and small labels in Geist Mono (self-hosted via Fontsource, no Google Fonts). Cards have a 16 px radius, a 1 px border and the `shadow-card` highlight; dotted backgrounds (`--dots`) mark hero cards and empty states.

- **Desktop:** sidebar 264 px, collapsible to a 68 px icon rail (button top left, Ctrl/⌘+B). Order: main menu (Overview, Learn today, Statistics), "Topics" with the packs, the account card at the bottom. Settings are no sidebar entry: the account card opens a popover with the settings pages, theme, language, the admin dashboard (admins) and sign-out. Top bar 60 px with breadcrumb, language, theme toggle and "Start session". Content column at most 1180 px.
- **Phone:** header with logo, theme and language; bottom tab bar (Overview, Topics, raised Learn button, Statistics, Me). "Topics" is its own page (`/topics`: search, filter chips, collections; a collection shows a kind selector and a list with progress rings), "Me" (`/me`) holds what the account popover holds. Touch targets at least 44 px.
- **Gem badges:** five tiers stored as `1` to `5`, shown as Topaz (≥ 50 %), Emerald (≥ 70 %), Amethyst (≥ 80 %), Ruby (≥ 90 %), Diamond (100 %), each with its own colour and cut.
- **Progress colours:** new grey, learning orange, consolidated yellow, mastered green.

## Stack notes

- `@cloudflare/vite-plugin` stays on 1.x with `wrangler.jsonc`: 2.0 (December 2026) replaces it with `cloudflare.config.ts` and the new `cf` CLI. Move with `cf migrate` once that settles.
- `prisma`, `@prisma/client` and `@prisma/adapter-d1` are pinned to exactly 7.10.1 (npm `latest` points to 8.0 RC). `prisma.config.ts` names a scratch SQLite file only because the CLI needs a datasource; the Worker uses the D1 binding.
- TypeScript stays on 6.0 until `typescript-eslint` supports 7.
- The Docker image runs the Worker unchanged on Node (`src/node/server.ts`, bundled by `vite.server.config.ts` into one file without node_modules). Only Worker APIs that `src/node/platform.ts` provides work there: `env.DB`, `env.ASSETS`, the rate limiters, `cloudflare:sockets` (`src/node/sockets.ts`), `waitUntil` and the cron. No `HTMLRewriter`, KV, R2 or other bindings without adding them there first. Its settings are environment variables with the names of `wrangler.jsonc`'s vars and secrets; unset ones are empty. `SKYLEARN_E2E_TARGET=node` or `docker` runs `pnpm e2e` against it.
- Production and the test instance are separate Workers (the default environment and `env.dev` in `wrangler.jsonc`) with their own D1 and secrets, because preview versions of one Worker would share the production database.

## Auth

Better Auth with SkyLearn's own plugin (`src/worker/auth/skylearn-plugin.ts`). The invariants below are security rules; keep them when changing anything in auth.

- **Allowlist:** every request to `/api/auth/*` passes `checkEndpoint()` in `src/worker/auth/policy.ts`. An endpoint that is not listed (also one a new plugin brings) is refused, so add it there with its access level, freshness and allowed body keys.
- **Restricted sessions:** a new session takes its restriction from the account in `databaseHooks.session.create.before`, whatever the sign-in method: `setup` until the account has a username and a method, `recovery` while `user.recovery_started_at` is set. Restricted sessions reach only the setup endpoints.
- **Email code:** it only creates accounts or resumes an unfinished setup, and resuming removes everything added before. It never signs in a finished account; that refusal sits at session creation and answers like a wrong code.
- **Without mail** (`MAIL_PROVIDER` none) `/account/register` takes the place of the email code (Turnstile, per-IP and per-address limits): it creates the account or resumes an unfinished setup exactly like the code, and refuses a finished account with `EMAIL_IN_USE`. That answer reveals that the address has an account, which is unavoidable without a mail that could tell the owner privately; the email-code endpoints answer 404 there.
- **Recovery:** a valid recovery code removes every old sign-in method, two-factor, remembered device and session at once (`startRecovery()`); finish-setup ends the recovery.
- **Auth epoch:** recovery and an email-code resume raise `user.auth_epoch` in the same batch that removes the methods. A request pins the epoch of its account before any credential is checked (current session, email, passkey id or two-factor challenge); a session it writes under an older epoch is deleted again, a method it stores under an older epoch is removed together with every session (`evictStaleWrites()`), and a session from an older epoch is refused on use. Auth requests run to the end even if the client disconnects (`waitUntil` in `app.ts`), so that clean-up is never skipped. Hooks see Better Auth path templates (`/callback/:id`), not concrete paths. New session-creating or method-storing paths need the same fence.
- **Credential changes** (passkey replaces password, password change, two-factor off) also delete the two-factor "remember this device" rows.
- **OpenID Connect providers** come only from the operator's config (`OIDC_PROVIDERS` plus one secret `OIDC_CLIENT_SECRET_<ID>` each, read by `src/worker/auth/oidc.ts`, documented in `docs/self-hosting/oidc.md`); no provider is built in. Redirect URI `<APP_URL>/api/auth/callback/<id>`, PKCE on, and the policy accepts only configured ids. A provider's email is never trusted (Pocket ID, for one, lets users change it without confirming): providers never create accounts (`disableSignUp`), they are linked only on request while signed in, and sign-in finds the account only through the provider id and the provider's user id (`sub`). The error for "not linked" and "no account" is the same (`provider_not_linked`), so it reveals no addresses. A provider id is stored on every link, so it never changes once users have linked it.
- **Tests:** every account feature has a Playwright test in `e2e/` (passkeys through a virtual authenticator, codes read from the logged mails, two OpenID Connect providers against the stand-in in `e2e/server.mjs`). A change to sign-in, setup, recovery or settings comes with its test.
- **Admins:** `role = 'admin'`, handed out by admins in the admin area; `ADMIN_USER_IDS` (comma-separated) is only an optional fallback and normally empty. The account menu shows "Admin dashboard" to admins. The admin API (`src/worker/admin/routes.ts`, not Better Auth's admin endpoints) checks the role on every request, refuses password admins without the authenticator app, needs a fresh sign-in for role changes and deletion, never acts on the caller or on another admin (ban, delete), and writes every action to `admin_audit_log` in the same D1 batch. Admins see sign-in data and totals, never single answers. An account gets the role when it is created only while no account has it and no other account has finished its setup (`grantAdminToFirstUser()`); migration `0011_first_admin` gave it to the oldest finished account of instances that had none. The last account with the role can neither lose it nor delete itself (`LAST_ADMIN`). Admins may take reserved usernames.
- **Secrets:** the Worker refuses to start auth with a `BETTER_AUTH_SECRET` shorter than 32 characters. Turnstile is off unless `TURNSTILE_ENABLED` is `"true"`; once on, it refuses to start without both keys. Cloudflare's Turnstile test keys are accepted only when `APP_URL` is localhost.

## Deploy setup

Each Worker needs the secrets `BETTER_AUTH_SECRET` and `VAPID_PRIVATE_KEY` (with the matching `VAPID_PUBLIC_KEY` var in `wrangler.jsonc`), `OIDC_CLIENT_SECRET_<ID>` for each OpenID Connect provider it lists, `TURNSTILE_SECRET_KEY` when Turnstile is on, and `SMTP_PASSWORD` or `MAIL_API_KEY` when its mail provider needs one. Cloudflare Workers Builds builds `main` with `pnpm build` and deploys with `pnpm db:migrate:remote && pnpm exec wrangler deploy`; the test instance builds `dev` with `CLOUDFLARE_ENV=dev pnpm build` and deploys with `pnpm db:migrate:remote:dev && pnpm exec wrangler deploy`.

## Keeping this file useful

Rules and facts a reader cannot get from the code, short and concrete, for everyone who works on the repository. No links to private documents or designs and no facts about the maintainers' own accounts or infrastructure; those belong outside the repository. No histories, nothing a file or `git log` already shows. When a rule changes, edit it in place.
