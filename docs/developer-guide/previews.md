# Pull request previews

Every pull request opened from a branch of the repository can get its own preview: a separate Worker with its own, empty D1 database, so a pull request with migrations never touches the test instance. The workflow `.github/workflows/preview.yml` builds it like the test instance (`CLOUDFLARE_ENV=dev pnpm build`), applies the pull request's migrations, deploys it and posts the address as a comment. Each push deploys again into the same Worker and database. When the pull request is merged or closed, the workflow deletes the Worker, its address and the database.

Pull requests from forks and from Dependabot get no preview: their workflow runs never see the Cloudflare token.

## Signing in

A preview's sign-in page has a **Sign in as test user** button. The first click creates the test account (`tester`, an admin) with two weeks of sample progress in a few packs and a time trial; each click signs in to it. Registering a normal account works as well.

The button exists only where the Worker has the variable `PREVIEW_TEST_LOGIN` set to `true`. Only the preview workflow sets it (`scripts/preview/config.ts`); it is never part of `wrangler.jsonc` (a test checks that), and the Node server of the Docker image ignores it. Without it, the endpoint `/api/auth/preview/sign-in` answers 404.

## What a preview differs in

Compared with the test instance, a preview:

- is called `<APP_NAME> PR <number>` and runs at `pr-<number>.<PREVIEW_DOMAIN>`, or at `skylearn-pr-<number>.<account>.workers.dev` without a domain;
- has no Turnstile, no OpenID Connect providers and no Web Push;
- keeps its own per-IP rate limit counters;
- gets its own `BETTER_AUTH_SECRET`, made once when the preview is first deployed.

Mail works like on the test instance.

## Setup

The workflow does nothing until the repository variable `PREVIEWS` is `on`.

1. **API token.** In Cloudflare, create an API token for the account that should hold the previews, with:
   - Account: **Workers Scripts: Edit** and **D1: Edit**;
   - with a preview domain, for its zone only: **Workers Routes: Edit**, **DNS: Edit** and **SSL and Certificates: Edit** (the clean-up deletes the certificate Cloudflare issues for each address).
2. **GitHub environment.** Create the environment `preview` (Settings, Environments) with the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Leave its deployment branches unrestricted, since pull request branches deploy to it; add required reviewers if every deploy should wait for an approval.
3. **Variables.** Set the repository variable `PREVIEWS` to `on`, and optionally `PREVIEW_DOMAIN` (for example `dev.example.com`, a zone in the same account).
4. **Cloudflare Access.** Protect the previews like the test instance: an Access application for `*.<PREVIEW_DOMAIN>`, which covers every preview but neither the test instance nor production.

A Workers Custom Domain gets its own certificate, also on a second-level name like `pr-12.dev.example.com`, so no Advanced Certificate Manager is needed. The first deploy of a pull request can take a few minutes until the certificate is issued.
