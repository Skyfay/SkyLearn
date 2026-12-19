# Environment variables

Every setting of an instance on one page. The pages linked in the last column explain them in detail.

**Where they go:**

- **Cloudflare Workers:** variables in the `vars` block of `wrangler.jsonc`, secrets with `pnpm exec wrangler secret put <NAME>` or in the Worker's settings. See [Deploy on Cloudflare](/self-hosting/cloudflare).
- **Docker:** everything, secrets included, in `.env` next to `compose.yaml` (or `environment:`). Values that are JSON in `wrangler.jsonc` are a JSON string on one line. See [Run with Docker](/self-hosting/docker).
- **Local development:** `.dev.vars` (copy `.dev.vars.example`) overrides `wrangler.jsonc`.

The **Default** column is what an empty or missing variable means. On Workers, the `wrangler.jsonc` of your fork usually sets a value; in the container, a variable you do not set is empty, so its default applies. Values are strings: write booleans as `"true"` and `"false"`.

**Platform:** *both*, *Workers* only, or *Docker* only. 🔒 marks a secret.

## Required

| Variable | Default | Platform | Description |
| :--- | :--- | :--- | :--- |
| `APP_URL` | none | both | Public address of the instance, such as `https://learn.example.com`, without a trailing slash. Links in mails, passkeys and OpenID Connect redirects depend on it. The container refuses to start without it. |
| `BETTER_AUTH_SECRET` 🔒 | none | both | Random string of at least 32 characters (`openssl rand -base64 32`). Signs sessions and encrypts stored second factors. Changing it signs everybody out and breaks authenticator-app sign-in. |

## Instance

| Variable | Default | Platform | Description |
| :--- | :--- | :--- | :--- |
| `APP_NAME` | `SkyLearn` | both | Name in the app, the browser tab and mails, at most 40 characters. |
| `APP_LOGO_URL` | built-in logo | both | URL of a square SVG or PNG logo, or a path on the instance. Mails show it only if it is a PNG, JPEG or GIF. |
| `ACCENT_COLOR` | `indigo` | both | A preset (`indigo`, `ultramarine`, `cobalt`, `violet`, `purple`, `coral`, `teal`, `green`) or a hex colour `#rrggbb`. Users can pick another preset for themselves. |
| `LANDING_PAGE` | `false` | both | `true` shows the public start page at `/` to visitors who are not signed in; otherwise `/` leads into the app, or to sign-in with `GUEST_MODE` off. [Start and legal pages](/self-hosting/pages) |
| `GUEST_MODE` | `true` | both | `false` turns off learning without an account: guests are sent to sign in, and the topic pages leave search engines. [Start and legal pages](/self-hosting/pages#guests) |
| `SEARCH_INDEXING` | `true` | both | `false` keeps the instance out of search engines (`robots.txt`, `noindex`, no sitemap). [Search engines](/self-hosting/pages#search-engines) |
| `OG_IMAGE_URL` | automatic | both | Link preview image (1200 × 630 px), an absolute URL or a path on the instance. Empty: the SkyLearn card while name and logo are the defaults, otherwise the logo. |
| `FOOTER_COLUMNS` | `[]` | both | Your own link columns in the start page footer, `[{ "title": "…", "links": [{ "label": "…", "url": "https://…" }] }]`, at most 3 columns of 8 links. [Footer](/self-hosting/pages#footer) |
| `FOOTER_NOTE` | none | both | One line under the name in the start page footer. Text or per-language object, such as `{ "en": "…", "de": "…" }`. |
| `SPONSOR_URL` | none | both | A "Sponsor" link in the start page footer. |
| `OPERATOR_NAME` | none | both | Who runs the instance: "A project by …" at the bottom of the start page. |
| `OPERATOR_URL` | none | both | Link of `OPERATOR_NAME`. |
| `PRIVACY_URL` | none | both | Privacy policy on another site. Empty: the page admins write in the admin dashboard. [Legal pages](/self-hosting/pages#privacy-policy-and-imprint) |
| `IMPRINT_URL` | none | both | Imprint on another site, as `PRIVACY_URL`. |

## Registration and sign-in

| Variable | Default | Platform | Description |
| :--- | :--- | :--- | :--- |
| `REGISTRATION_ENABLED` | `true` | both | `false` closes registration once the instance has its first account, which becomes admin. [Registration](/self-hosting/registration) |
| `OIDC_PROVIDERS` | `[]` | both | OpenID Connect providers for "Continue with …", a JSON list. [OpenID Connect](/self-hosting/oidc) |
| `OIDC_CLIENT_SECRET_<ID>` 🔒 | none | both | Client secret of each provider, named after its id in capitals: `pocket-id` → `OIDC_CLIENT_SECRET_POCKET_ID`. A provider without it is left out. |
| `TURNSTILE_ENABLED` | `false` | both | `true` protects registration, password sign-in and recovery with Cloudflare Turnstile. Needs both keys below. [Turnstile](/self-hosting/configuration#turnstile) |
| `TURNSTILE_SITE_KEY` | none | both | Public site key of the Turnstile widget. |
| `TURNSTILE_SECRET_KEY` 🔒 | none | both | Secret key of the Turnstile widget. |
| `ADMIN_USER_IDS` | none | both | Comma-separated user ids that are always admins. Only a fallback; admins hand out the role in the admin dashboard. |

## Mail

| Variable | Default | Platform | Description |
| :--- | :--- | :--- | :--- |
| `MAIL_PROVIDER` | Workers: `cloudflare`, Docker: `none` | both | `cloudflare` (Workers only), `smtp`, `resend`, `postmark`, `brevo` or `none`. With `none` nothing is sent and new accounts confirm no address. [Mail](/self-hosting/mail) |
| `MAIL_FROM` | none | both | Sender address, required by every provider except `none`. A bare address without display name. |
| `MAIL_REPLY_TO` | none | both | Reply-To of every mail, also shown in the app as the support address. |
| `SMTP_HOST` | none | both | SMTP server, required with `smtp`. |
| `SMTP_SECURITY` | `starttls` | both | `starttls`, `tls` or `none` (`none` only without a login). |
| `SMTP_PORT` | `587`, `465` with `tls` | both | Port of the SMTP server. Port 25 is refused (Workers cannot reach it). |
| `SMTP_USER` | none | both | SMTP login. |
| `SMTP_PASSWORD` 🔒 | none | both | Password of `SMTP_USER`, required when it is set. |
| `MAIL_API_KEY` 🔒 | none | both | API key of Resend, Postmark or Brevo, required with those providers. |
| `MAIL_API_URL` | provider's endpoint | both | Another `https` endpoint with the same API, such as a compatible relay. |

## Web Push

| Variable | Default | Platform | Description |
| :--- | :--- | :--- | :--- |
| `VAPID_PUBLIC_KEY` | none | both | Public VAPID key, base64url. Empty turns push off; the in-app inbox works either way. |
| `VAPID_PRIVATE_KEY` 🔒 | none | both | Private half of the pair. `pnpm vapid:generate` or `docker run --rm skyfay/skylearn vapid` prints a pair. A new pair drops every subscription. |

## Container

These belong to the Node server in the Docker image and are not passed to the app.

| Variable | Default | Platform | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | `3000` | Docker | Port the server listens on inside the container. |
| `HOST` | `0.0.0.0` | Docker | Address it listens on. |
| `DATABASE_PATH` | `/data/skylearn.db` | Docker | The SQLite file. Keep it in the `/data` volume. |
| `CLIENT_IP_HEADER` | none | Docker | Header a trusted reverse proxy puts the client's address in: `x-forwarded-for`, or `cf-connecting-ip` behind Cloudflare. Empty: the connection's address. [Behind a reverse proxy](/self-hosting/docker#behind-a-reverse-proxy) |
| `PUID`, `PGID` | `1001` | Docker | User and group the server runs as. The data folder is given to them on start. |
| `SKIP_CHOWN` | `false` | Docker | `true` leaves the owner of the data folder alone, e.g. on a share that refuses `chown`. |
| `STATIC_DIR` | the app in the image | Docker | Folder of the built app. Only for running the server outside the image. |

## Not variables on Workers

On Cloudflare, these come from the bindings in `wrangler.jsonc`, not from variables: the database (`DB`), Cloudflare Email Service (`EMAIL`), the rate limits (`API_LIMITER`, `AUTH_LIMITER`) and the schedule (`triggers.crons`). The container provides the same itself: SQLite at `DATABASE_PATH`, limits in memory and the schedule every 15 minutes. See [Bindings](/self-hosting/configuration#bindings).
