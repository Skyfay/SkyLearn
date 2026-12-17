# Self-Hosting

SkyLearn runs as one Cloudflare Worker with one D1 database. Running your own instance means forking the repository, connecting the fork to your Cloudflare account and letting Cloudflare build and deploy it on every push.

Without Cloudflare, the same app runs as a Docker container on your own server, with its data in one SQLite file: see [Run with Docker](/self-hosting/docker). The rest of this page is about Cloudflare.

::: tip Do you need your own instance?
For learning on your own, [skylearn.app](https://skylearn.app) is the easier way. Run your own instance when you want your own name and domain, your own sign-in provider, [closed registration](/self-hosting/registration), or the data in an account you control.
:::

## How it works

```
GitHub fork ──push──▶ Cloudflare Workers Builds ──▶ your Worker + your D1
     ▲                                                  │
     └── merge upstream release ◀── SkyLearn releases   └── your domain
```

- **Your fork** holds the code and your configuration in `wrangler.jsonc`: domain, database id, name, colours, sign-in providers.
- **Workers Builds** builds the fork on every push to its production branch, applies new database migrations and deploys the Worker.
- **Secrets** (signing key, client secrets, private keys) live in the Worker's settings in Cloudflare, never in the repository.
- **Updates** come from SkyLearn's releases: you merge a release into your fork and Workers Builds deploys it. See [Updates](/self-hosting/updates).

## What you need

| | Why |
| :--- | :--- |
| A Cloudflare account with the **Workers Paid** plan (5 USD a month) | The free plan allows 10 ms of CPU time per request, too little for password hashing and the other work of signing in. Cloudflare Email Service, if you send mail through it, also needs the paid plan. |
| A domain in that Cloudflare account | The Worker is served on a custom domain. |
| A way to send mail (optional) | Cloudflare Email Service, an SMTP server, or Resend, Postmark or Brevo. An instance can also run [without mail](/self-hosting/mail#no-mail). |
| A GitHub account | For the fork that Workers Builds deploys from. |
| Node 24 and pnpm 10 on your computer | Only for the one-time setup with Wrangler (creating the database and the secrets). |

Usage within the paid plan's included amounts costs nothing extra for a small instance. See Cloudflare's [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

## Next steps

1. [Deploy on Cloudflare](/self-hosting/cloudflare): fork, database, secrets, first deploy. Or [Run with Docker](/self-hosting/docker).
2. [Configuration](/self-hosting/configuration): every variable and secret.
3. [Updates](/self-hosting/updates): how to take over new releases.
