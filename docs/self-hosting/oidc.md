# Sign-in with OpenID Connect

Besides passkeys and email with password, an instance can offer sign-in through one or more OpenID Connect providers of its own choice: Pocket ID, Authentik, Keycloak, Authelia, Zitadel, Google or any other provider that publishes a discovery document. No provider is built in. Without configuration the sign-in page shows only passkeys and email.

## How it works for users

- A provider never creates an account. People register with their email first (a code confirms the address), then link a provider under **Settings → Security**. From then on "Continue with &lt;name&gt;" signs them in.
- The link is to the provider's user id (`sub`), not to an email address. If someone changes their email at the provider, the link still works; if someone sets another person's address there, they get no access to that person's account.
- One provider account can be linked to one account of the instance only. A user can link several providers.
- Unlinking is possible as long as another way to sign in is left (a passkey, a password or another linked provider).

## Configuration

Two kinds of settings: the list of providers as a variable, and one client secret per provider as a secret.

### `OIDC_PROVIDERS`

A JSON array with one object per provider, in the order the buttons appear:

| Field | Required | Meaning |
| :--- | :--- | :--- |
| `id` | yes | Lowercase letters, digits and dashes, at most 32 characters. Part of the redirect URI and stored with every link, so **never change it** once users have linked the provider. |
| `name` | yes | Shown on the button ("Continue with Pocket ID") and in the settings. |
| `issuer` | yes, unless `discoveryUrl` | The issuer URL; the app loads `<issuer>/.well-known/openid-configuration`. Must be `https` (plain `http` only on localhost). |
| `discoveryUrl` | no | The full URL of the discovery document, for providers that publish it elsewhere. |
| `clientId` | yes | The client id the provider gave you. |
| `icon` | no | An `https` URL of a small square image (SVG, PNG, WebP or JPEG) or a path on the instance. External icons are served through the instance (`/api/oidc/<id>/icon`). Without it a key icon is shown. |
| `scopes` | no | Scopes to request. Default `["openid", "email", "profile"]`; `openid` is always added. |

### `OIDC_CLIENT_SECRET_<ID>`

The client secret of each provider, named after its `id` in capitals with dashes as underscores: `pocket-id` → `OIDC_CLIENT_SECRET_POCKET_ID`. A provider without its secret is left out (and a warning is logged), as is an entry with a missing or invalid field.

### At the provider

Create a confidential client (with a secret) for the instance:

- **Redirect / callback URI:** `<APP_URL>/api/auth/callback/<id>`, for example `https://learn.example.com/api/auth/callback/pocket-id`.
- **Grant:** authorization code. The app always uses PKCE (S256).
- **Scopes:** `openid email profile`. Only the user id and the email are read; name and picture are not taken over.

## Examples

### Cloudflare Workers (`wrangler.jsonc`)

```jsonc
"vars": {
  "OIDC_PROVIDERS": [
    { "id": "pocket-id", "name": "Pocket ID", "issuer": "https://id.example.com", "clientId": "1b2c3d4e-…" },
    { "id": "google", "name": "Google", "issuer": "https://accounts.google.com", "clientId": "…apps.googleusercontent.com", "icon": "https://www.google.com/favicon.ico" }
  ]
}
```

```bash
pnpm exec wrangler secret put OIDC_CLIENT_SECRET_POCKET_ID
pnpm exec wrangler secret put OIDC_CLIENT_SECRET_GOOGLE
```

### Environment variables (`.dev.vars`, containers)

The list can also be a JSON string:

```bash
OIDC_PROVIDERS=[{"id":"authentik","name":"Authentik","issuer":"https://auth.example.com/application/o/learn/","clientId":"…"}]
OIDC_CLIENT_SECRET_AUTHENTIK=…
```

Issuer formats of common providers:

| Provider | Issuer |
| :--- | :--- |
| Pocket ID | `https://id.example.com` |
| Authentik | `https://auth.example.com/application/o/<application slug>/` |
| Keycloak | `https://sso.example.com/realms/<realm>` |
| Authelia | `https://auth.example.com` |
| Zitadel | `https://<instance>.zitadel.cloud` |
| Google | `https://accounts.google.com` |

## Changing providers later

- **Rename the button:** change `name`; links stay.
- **Add a provider:** add an entry and its secret; users link it in the settings.
- **Remove a provider:** remove the entry. Its button disappears and nobody can sign in with it any more. Users who linked it still see it in the settings and can unlink it; an account whose only way to sign in was that provider signs in with its recovery codes and sets up a new method.
- **Change the `id`:** treat it as removing one provider and adding another. Existing links keep the old id and stop working.
