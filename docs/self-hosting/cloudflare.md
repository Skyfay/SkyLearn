# Deploy on Cloudflare

This guide sets up an instance from a fork of the repository: one Worker, one D1 database, deployed by Cloudflare Workers Builds on every push. Plan about half an hour. Read the [overview](/self-hosting/) first for what you need.

## 1. Fork and clone

Fork [Skyfay/SkyLearn](https://github.com/Skyfay/SkyLearn) on GitHub. Keep `main` as the branch you deploy: upstream `main` only receives releases, so it is the branch you take [updates](/self-hosting/updates) from.

```bash
git clone https://github.com/<you>/SkyLearn.git
cd SkyLearn
git remote add upstream https://github.com/Skyfay/SkyLearn.git
pnpm install
pnpm exec wrangler login
```

## 2. Create the database

```bash
pnpm exec wrangler d1 create skylearn
```

Add `--jurisdiction eu` to keep the data inside the EU (see [data location](https://developers.cloudflare.com/d1/configuration/data-location/)). It cannot be changed later. Wrangler prints a `database_id`. You need it in the next step.

## 3. Adapt `wrangler.jsonc`

`wrangler.jsonc` in the repository root is the configuration of skylearn.app. Change it to yours and commit it to your fork:

| Key | Set it to |
| :--- | :--- |
| `name` | The name of your Worker, for example `learn`. Workers Builds needs the same name later. |
| `routes` | Your domain: `[{ "pattern": "learn.example.com", "custom_domain": true }]`. Cloudflare creates the DNS record on deploy. |
| `d1_databases[0].database_name`, `database_id` | The database from step 2. |
| `send_email` | With Cloudflare Email Service: the address mail is sent from, the same as `MAIL_FROM`. With another mail provider: remove it. See [Mail](/self-hosting/mail). |
| `ratelimits[].namespace_id` | Any two numbers that no other Worker in your account uses. |
| `vars` | Your instance. The values in the file are skylearn.app's, so replace at least `APP_URL`, `MAIL_FROM`, `MAIL_REPLY_TO`, `OIDC_PROVIDERS` (an empty list `[]` until you set up a provider), `VAPID_PUBLIC_KEY` (below) and the start page footer: `FOOTER_COLUMNS`, `FOOTER_NOTE`, `SPONSOR_URL`, `OPERATOR_NAME` and `OPERATOR_URL` (empty or your own). Also decide on `LANDING_PAGE` and `GUEST_MODE`, both on in the file. The [configuration reference](/self-hosting/configuration) lists every variable. |
| `env.dev` | Delete the block. It describes the test instance of skylearn.app, you can add your own later. |

Choose a mail provider with `MAIL_PROVIDER` ([Mail](/self-hosting/mail)). To keep registration for yourself, set `REGISTRATION_ENABLED` to `"false"`: you can still create the first account ([Registration](/self-hosting/registration)). Turnstile is on in the file with skylearn.app's site key, which does not work on your domain: set `TURNSTILE_ENABLED` to `"false"` for now, or follow [Turnstile](/self-hosting/configuration#turnstile) to set it up right away.

Create a key pair for Web Push and put the public key in `VAPID_PUBLIC_KEY`. Keep the private key for step 5.

```bash
pnpm vapid:generate
```

Check that everything still builds, then commit and push:

```bash
pnpm validate
pnpm build
git commit -am "Configure my instance"
git push
```

## 4. Connect Workers Builds

In the Cloudflare dashboard, open **Workers & Pages → Create → Import a repository**, connect GitHub and pick your fork. Then:

| Setting | Value |
| :--- | :--- |
| Project name | The `name` from `wrangler.jsonc`. |
| Production branch | `main` |
| Build command | `pnpm build` |
| Deploy command | `pnpm db:migrate:remote && pnpm exec wrangler deploy` |
| Build variable | `NODE_VERSION` = `24` |

Turn off builds for non-production branches: a preview version of the Worker would use the same database as production.

Save and deploy. The deploy command applies all database migrations, then deploys the Worker. Every later push to `main` does the same, so new migrations from a release are applied before the code that needs them goes live.

::: tip Migrations fail with an authentication error
The API token Workers Builds created for the project needs permission to edit D1. Edit the token under **My Profile → API Tokens** and add **Account → D1 → Edit**.
:::

## 5. Add the secrets

Secrets are set once per Worker, from your clone or in the dashboard under **Settings → Variables and Secrets** of the Worker. Each `secret put` asks for the value.

```bash
openssl rand -base64 48 | pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put VAPID_PRIVATE_KEY
```

Add `SMTP_PASSWORD` or `MAIL_API_KEY` for your [mail provider](/self-hosting/mail), `TURNSTILE_SECRET_KEY` when Turnstile is on and one `OIDC_CLIENT_SECRET_<ID>` per [OpenID Connect provider](/self-hosting/oidc). The [secrets table](/self-hosting/configuration#secrets) lists them all.

::: warning Keep BETTER_AUTH_SECRET
It signs sessions and encrypts stored second factors. Changing it signs everybody out and breaks authenticator-app sign-in for accounts that set it up.
:::

## 6. Set up mail

New accounts confirm their email address with a code, so the instance has to be able to send mail, unless you run it without (`MAIL_PROVIDER` `none`). Follow [Mail](/self-hosting/mail) for the provider you chose.

## 7. Create the first account

Open your domain and register. With `REGISTRATION_ENABLED` `"false"` registration closes right after. The first account that finishes its setup becomes admin. It reaches the admin dashboard from the account menu, where it can hand the role to others, write the privacy policy and imprint, and manage accounts.

Your instance is ready. From here on, [updates](/self-hosting/updates) are a merge and a push.
