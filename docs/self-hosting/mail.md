# Mail

SkyLearn sends two kinds of mail: the code that confirms the address of a new account, and a notice when someone tries to register an address that already has an account. Everything else (reminders, notices) goes to the in-app inbox and Web Push.

Every mail is sent from `MAIL_FROM` with `MAIL_REPLY_TO` as Reply-To, under the instance's `APP_NAME`.

## Cloudflare Email Service

Today mail is sent through [Cloudflare Email Service](https://developers.cloudflare.com/email-service/), bound to the Worker as `EMAIL`. It needs:

1. A domain in your Cloudflare account onboarded for sending (dashboard: **Email → Email Sending**). Cloudflare adds the SPF, DKIM and DMARC records. A subdomain such as `mail.example.com` keeps these records apart from the mail of your main domain.
2. The **Workers Paid** plan: on the free plan, Email Service only sends to verified addresses of your own account.
3. The sender address in both places of `wrangler.jsonc`:

```jsonc
"send_email": [{ "name": "EMAIL", "allowed_sender_addresses": ["no-reply@mail.example.com"] }],
"vars": {
  "MAIL_FROM": "no-reply@mail.example.com",
  "MAIL_REPLY_TO": "support@example.com"
}
```

`pnpm dev` does not send mail: it prints each mail, with its code, to the terminal.

## Other providers

::: info Coming soon
Mail providers are becoming pluggable. A setting will choose how mail is sent: Cloudflare Email Service as today, SMTP (any mail server or hosted mailbox), an HTTP API such as Resend, Postmark or Brevo, or no mail at all for instances that only use passkeys or OpenID Connect with closed registration. This page will describe each provider once it is released.
:::
