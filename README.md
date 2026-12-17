<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/wordmark-dark.svg" />
  <img src="brand/wordmark-light.svg" alt="SkyLearn" height="48" />
</picture>

# SkyLearn

A mobile-first learning app that shows how well you know something and plans your reviews with spaced repetition. Runs on Cloudflare Workers and D1 at [skylearn.app](https://skylearn.app).

**Status:** early development. The app skeleton is in place; features follow.

## Stack

React 19 SPA (TanStack Router and Query, Tailwind 4, shadcn/ui on Base UI, Paraglide i18n) and a Hono API with Better Auth in one Cloudflare Worker. D1 through Prisma 7. Spaced repetition with ts-fsrs.

## Development

Requires Node 24 and pnpm 10.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev               # http://localhost:5173
```

`pnpm validate` runs lint, typecheck and tests. See [CLAUDE.md](CLAUDE.md) for conventions and project layout.

## Documentation

The documentation, with the self-hosting guide and the configuration reference, is a VitePress site in [docs/](docs/): `cd docs && pnpm install && pnpm dev`.

## Self-hosting

- [Sign-in with OpenID Connect](docs/self-hosting/oidc.md): offer sign-in through your own providers (Pocket ID, Authentik, Keycloak, ...).
- Closed registration: set `REGISTRATION_ENABLED` to `"false"` in `wrangler.jsonc`. The first account can still register and becomes admin; after that nobody can create an account, and the sign-in page offers sign-in only.
