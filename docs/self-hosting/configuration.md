# Configuration

An instance is configured with **variables** in the `vars` block of `wrangler.jsonc` and **secrets** stored in the Worker's settings in Cloudflare. Nothing about an instance is hard-coded: name, logo, colours, start page, links and sign-in all come from here.

This page uses the Worker's terms. In the [Docker image](/self-hosting/docker) the same names are environment variables, secrets included, and an unset one is empty, so its default applies. [Environment variables](/self-hosting/environment-variables) says which settings exist on one platform only. For local development, `.dev.vars` overrides both (copy `.dev.vars.example`). Values that are JSON in `wrangler.jsonc` are written as a JSON string there.

::: tip All variables at a glance
[Environment variables](/self-hosting/environment-variables) lists every variable and secret of both deployments in one table.
:::

## Instance

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `APP_URL` | (required) | The public URL of the instance, `https://learn.example.com`, without a trailing slash. Links in mails, passkeys and OpenID Connect redirects depend on it. |
| `APP_NAME` | `SkyLearn` | Name in the app, the browser tab and mails. At most 40 characters. |
| `APP_LOGO_URL` | built-in mark | URL of a square SVG or PNG logo, or a path on the instance. Empty keeps the built-in mark. Mails show it only if it is a PNG, JPEG or GIF. |
| `ACCENT_COLOR` | `indigo` | A preset (`indigo`, `ultramarine`, `cobalt`, `violet`, `purple`, `coral`, `teal`, `green`) or a hex colour `#rrggbb`. Users can still pick another preset in their settings. |
| `LANDING_PAGE` | `false` | `"true"` shows the public start page at `/` to visitors who are not signed in. Otherwise `/` leads straight into the app (to sign-in while `GUEST_MODE` is `"false"`). See [Start and legal pages](/self-hosting/pages). |
| `GUEST_MODE` | `true` | `"false"` turns off learning without an account. See [Guests](/self-hosting/pages#guests). |
| `FOOTER_COLUMNS` | `[]` | Your own link columns in the start page footer, between "More" and "Legal": `[{ "title": "Services", "links": [{ "label": "Status", "url": "https://…" }] }]`, at most 3 columns of 8 links. Titles and labels can be a text or per-language object. See [Footer](/self-hosting/pages#footer). |
| `FOOTER_NOTE` | none | One line under the name in the start page footer, such as `{ "en": "Made in Switzerland", "de": "Made in Switzerland" }`. |
| `SPONSOR_URL` | none | Where people can support your instance (GitHub Sponsors, Ko-fi, …), shown as "Sponsor" in the footer's "More" column. |
| `OPERATOR_NAME`, `OPERATOR_URL` | none | Who runs the instance, shown as "A project by …" at the bottom of the start page, linked to `OPERATOR_URL` if set. |
| `PRIVACY_URL`, `IMPRINT_URL` | none | Privacy policy and imprint on another site. Empty: the pages admins write in the admin dashboard. See [Start and legal pages](/self-hosting/pages). |
| `SEARCH_INDEXING` | `true` | `"false"` keeps the instance out of search engines: `robots.txt` disallows everything, every page is `noindex` and there is no sitemap. See [Search engines](/self-hosting/pages#search-engines). |
| `OG_IMAGE_URL` | see below | Image of link previews (Open Graph), 1200 × 630 px, an absolute URL or a path on the instance. Empty: the SkyLearn card while the instance keeps the default name and logo, otherwise its logo. |

Texts that take a per-language object (`{ "en": …, "de": … }`) fall back to English, then to the first entry, for a language that is missing.

## Mail

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `MAIL_PROVIDER` | `cloudflare` (Docker: `none`) | How mail is sent: `cloudflare`, `smtp`, `resend`, `postmark`, `brevo` or `none`. |
| `MAIL_FROM` | (required) | Sender address of every mail, such as `no-reply@mail.example.com`. Not needed with `none`. |
| `MAIL_REPLY_TO` | none | Reply-To of every mail, also shown in the app as the support address. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USER` | | Settings of the `smtp` provider. |
| `MAIL_API_URL` | provider's endpoint | Another endpoint for `resend`, `postmark` or `brevo`. |

[Mail](/self-hosting/mail) explains each provider.

## Sign-in

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `OIDC_PROVIDERS` | `[]` | OpenID Connect providers for "Continue with …". See [OpenID Connect](/self-hosting/oidc). |
| `TURNSTILE_ENABLED` | `false` | `"true"` protects registration, password sign-in and recovery with [Turnstile](#turnstile). |
| `TURNSTILE_SITE_KEY` | none | Public site key of the Turnstile widget. |
| `ADMIN_USER_IDS` | none | Comma-separated user ids that are always admins. Only a fallback: normally the first account becomes admin and admins hand out the role in the admin dashboard. |
| `REGISTRATION_ENABLED` | `true` | `"false"` closes registration once the instance has its first account. See [Registration](/self-hosting/registration). |

## Web Push

| Variable | Meaning |
| :--- | :--- |
| `VAPID_PUBLIC_KEY` | Public key for Web Push, base64url. Empty turns push notifications off, the in-app inbox works either way. |

`pnpm vapid:generate` prints a key pair. Generate it once per instance: a new pair invalidates every existing push subscription.

## Secrets

Set with `pnpm exec wrangler secret put <NAME>` or in the dashboard under **Settings → Variables and Secrets**. Never put them in `wrangler.jsonc`.

| Secret | Required | Meaning |
| :--- | :--- | :--- |
| `BETTER_AUTH_SECRET` | yes | Random string of at least 32 characters (`openssl rand -base64 48`). Signs sessions and encrypts stored second factors. The Worker refuses to sign anyone in without it. Do not change it later. |
| `VAPID_PRIVATE_KEY` | with push | Private half of the VAPID key pair. |
| `TURNSTILE_SECRET_KEY` | with Turnstile | Secret key of the Turnstile widget. |
| `SMTP_PASSWORD` | with SMTP login | Password of `SMTP_USER`. |
| `MAIL_API_KEY` | with an HTTP mail API | API key of Resend, Postmark or Brevo. |
| `OIDC_CLIENT_SECRET_<ID>` | per provider | Client secret of each OpenID Connect provider, named after its id: `pocket-id` → `OIDC_CLIENT_SECRET_POCKET_ID`. |

## Turnstile

[Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) keeps bots away from registration, password sign-in and account recovery. Create a widget for your domain in the dashboard under **Turnstile**, then:

```jsonc
"TURNSTILE_ENABLED": "true",
"TURNSTILE_SITE_KEY": "0x4AAAA…"
```

```bash
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY
```

Once enabled, the Worker refuses to start sign-in without both keys, so a missing secret shows up at once instead of silently turning protection off.

## Bindings

These keys of `wrangler.jsonc` are infrastructure, not settings. [Deploy on Cloudflare](/self-hosting/cloudflare#_3-adapt-wrangler-jsonc) says what to change.

| Key | What it is |
| :--- | :--- |
| `d1_databases` (`DB`) | The database. |
| `send_email` (`EMAIL`) | Cloudflare Email Service, used while `MAIL_PROVIDER` is `cloudflare`. Remove it with any other provider. |
| `ratelimits` (`API_LIMITER`, `AUTH_LIMITER`) | Coarse per-IP limits in front of the API and the sign-in. |
| `triggers.crons` | Every 15 minutes: once an hour the clean-up of unfinished registrations, expired codes and old sessions, then the daily reminders (at most 50 users a run, the rest follow 15 minutes later). Keep it. |
| `assets` | The built app and content. Do not change. |
