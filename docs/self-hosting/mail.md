# Mail

SkyLearn sends a few mails, each in the user's language:

- the code that confirms the address of a new account,
- a notice when someone tries to register an address that already has an account,
- a security notice when an account signs in from a new device (see [below](#new-device-notice)),
- a test mail that admins send to themselves from the admin area.

Everything else (reminders, notices) goes to the in-app inbox and Web Push.

Every mail has an HTML and a plain-text part. The HTML part shows the instance's name with its logo, uses its accent colour for buttons, follows the reader's light or dark mode where the mail client supports it, and ends with `MAIL_REPLY_TO` as the address for questions and a link to the privacy policy if the instance has one. Mail clients do not show SVG, so the logo is a PNG: the built-in one, or `APP_LOGO_URL` if that points to a PNG, JPEG or GIF. With an SVG logo the mails show the name alone.

## New-device notice

When an account signs in from a browser it has never used before, its owner gets a mail with the browser, the system, the IP address, the time in the user's time zone, the sign-in method and what to do if it was not them. A browser is recognised by a random cookie (`__Host-skylearn-device`, kept for 400 days), the instance stores only a hash of it per account. Finishing the setup remembers the browser without a mail, and so does the first sign-in of an account that has no remembered browser yet, such as an account created before this notice existed. Starting a recovery forgets every browser of the account. A browser that deletes its cookies, or a private window, counts as new each time.

On Cloudflare the mail also names the approximate place (city and country, from Cloudflare's data about the IP address). The Docker image has no such data and leaves the place out. With `MAIL_PROVIDER` set to `none` no notice is sent.

`MAIL_PROVIDER` chooses how mail leaves the instance:

| `MAIL_PROVIDER` | Sends through | Needs |
| :--- | :--- | :--- |
| `cloudflare` (default) | [Cloudflare Email Service](#cloudflare-email-service) | The `send_email` binding and a domain onboarded for sending |
| `smtp` | [Any SMTP server](#smtp) on port 587 or 465 | `SMTP_HOST` and usually a login |
| `resend`, `postmark`, `brevo` | [The provider's HTTP API](#http-apis) | The secret `MAIL_API_KEY` |
| `none` | [Nothing](#no-mail) | Nothing |

Every provider except `none` sends from `MAIL_FROM` with `MAIL_REPLY_TO` as Reply-To, under the instance's `APP_NAME`. `MAIL_FROM` is required and must be a bare address (`no-reply@example.com`, no display name). `MAIL_REPLY_TO` is optional and also shown in the app as the support address.

A missing or invalid setting makes sending fail with an error in the Worker's logs that names it, for example `SMTP_HOST is missing`.

## Cloudflare Email Service

[Cloudflare Email Service](https://developers.cloudflare.com/email-service/) is bound to the Worker as `EMAIL`. It needs:

1. A domain in your Cloudflare account onboarded for sending (dashboard: **Email → Email Sending**). Cloudflare adds the SPF, DKIM and DMARC records. A subdomain such as `mail.example.com` keeps these records apart from the mail of your main domain.
2. The **Workers Paid** plan: on the free plan, Email Service only sends to verified addresses of your own account.
3. The sender address in both places of `wrangler.jsonc`:

```jsonc
"send_email": [{ "name": "EMAIL", "allowed_sender_addresses": ["no-reply@mail.example.com"] }],
"vars": {
  "MAIL_PROVIDER": "cloudflare",
  "MAIL_FROM": "no-reply@mail.example.com",
  "MAIL_REPLY_TO": "support@example.com"
}
```

`pnpm dev` does not send mail with this provider: it prints each mail, with its code, to the terminal.

With any other provider you can remove the `send_email` binding.

## SMTP

Any mail server or hosted mailbox that accepts authenticated submission: your mail host, Microsoft 365, Gmail with an app password, Mailcow, Mailgun or Amazon SES over SMTP.

```jsonc
"MAIL_PROVIDER": "smtp",
"MAIL_FROM": "learn@example.com",
"MAIL_REPLY_TO": "support@example.com",
"SMTP_HOST": "smtp.example.com",
"SMTP_PORT": "587",
"SMTP_SECURITY": "starttls",
"SMTP_USER": "learn@example.com"
```

```bash
pnpm exec wrangler secret put SMTP_PASSWORD
```

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `SMTP_HOST` | (required) | Host name of the server. |
| `SMTP_SECURITY` | `starttls` | `starttls` (plain connection upgraded to TLS), `tls` (TLS from the start) or `none`. |
| `SMTP_PORT` | `587`, or `465` with `tls` | Port of the server. |
| `SMTP_USER` | none | Login name. Leave it out only for a server that accepts mail without a login. |
| `SMTP_PASSWORD` | none | Secret: the password, needed whenever `SMTP_USER` is set. |

::: warning Port 25 does not work
Cloudflare Workers cannot open connections to port 25, so the instance cannot deliver to a recipient's server directly. Use your provider's submission port, 587 or 465. `SMTP_SECURITY` `none` is refused together with a login, so a password never crosses the network unencrypted.
:::

Most servers only accept a `MAIL_FROM` that belongs to the account you log in with, or to a domain verified with them.

## HTTP APIs

[Resend](https://resend.com), [Postmark](https://postmarkapp.com) and [Brevo](https://www.brevo.com) are sent to through their HTTP APIs with an API key:

```jsonc
"MAIL_PROVIDER": "resend",
"MAIL_FROM": "no-reply@mail.example.com",
"MAIL_REPLY_TO": "support@example.com"
```

```bash
pnpm exec wrangler secret put MAIL_API_KEY
```

| Variable | Meaning |
| :--- | :--- |
| `MAIL_API_KEY` | Secret: the API key (Resend), the server token (Postmark) or the API key (Brevo). |
| `MAIL_API_URL` | Optional: another `https` endpoint with the same API, for example a compatible relay. Without it the provider's own endpoint is used. |

Verify the domain of `MAIL_FROM` with the provider first, all three refuse to send from an unverified domain.

## No mail

With `MAIL_PROVIDER` `none` the instance sends nothing. Registration then asks for no code: the account is created as soon as someone enters an address, and the address is never confirmed. Sign-in works as before with passkeys, passwords and [OpenID Connect](/self-hosting/oidc).

This suits instances for a known group, especially with [closed registration](/self-hosting/registration#closed-registration). Keep in mind:

- Nobody confirms that an address belongs to the person who entered it.
- Registering an address that already has an account says so, because there is no mail that could tell the owner privately. With mail on, that answer looks the same as for a new address.
- [Turnstile](/self-hosting/configuration#turnstile) and the per-IP and per-address limits still protect registration.
