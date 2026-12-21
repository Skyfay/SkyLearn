# Run with Docker

The Docker image runs SkyLearn on any machine with Docker: a home server, a VPS, a NAS. It is the same app as on Cloudflare, served by Node.js, with its data in one SQLite file. One container is the whole instance; there is no separate database to run.

```
browser ──HTTPS──▶ reverse proxy ──HTTP──▶ skylearn container ──▶ /data/skylearn.db
```

## What you need

| | Why |
| :--- | :--- |
| Docker with Compose | To run the image [`skyfay/skylearn`](https://hub.docker.com/r/skyfay/skylearn) from Docker Hub, built for amd64 and arm64. The same image is on GitHub as `ghcr.io/skyfay/skylearn`. |
| A domain and a reverse proxy with HTTPS | Passkeys and secure cookies only work over HTTPS. Caddy, Traefik, nginx or a Cloudflare Tunnel all work. |
| An SMTP server or a mail API (Resend, Postmark, Brevo) | For the codes that confirm an address. Optional: without mail, new accounts start without confirming theirs. See [Mail](/self-hosting/mail). |

## Set it up

1. Get [`compose.yaml`](https://github.com/Skyfay/SkyLearn/blob/main/compose.yaml) and [`.env.example`](https://github.com/Skyfay/SkyLearn/blob/main/.env.example) from the repository into a new folder, and copy `.env.example` to `.env`.
2. Fill in `.env`:
   - `APP_URL`: the address your reverse proxy serves, such as `https://learn.example.com`. An `http://` address works for a test on a private network: the container then leaves out HSTS and the policy that loads every file over HTTPS, but passkeys stay unavailable.
   - `BETTER_AUTH_SECRET`: a random string of at least 32 characters, from `openssl rand -base64 32`.
   - `CLIENT_IP_HEADER`: the header your proxy puts the client's address in (see [Behind a reverse proxy](#behind-a-reverse-proxy)).
   - The mail settings for your provider.
3. Start it:

   ```bash
   docker compose up -d
   docker compose logs -f skylearn
   ```

   On the first start the container creates the database and applies every migration. The log ends with `SkyLearn listening on 0.0.0.0:3000`.
4. Point your reverse proxy at port 3000 of the container. `compose.yaml` publishes it on `127.0.0.1` only, for a proxy on the same machine.
5. Open your address and register. The first account becomes admin. To close registration afterwards, set `REGISTRATION_ENABLED=false` (see [Registration](/self-hosting/registration)).

## Configuration

The container reads the same settings as the Worker, as environment variables: every variable and secret goes into `.env`. [Environment variables](/self-hosting/environment-variables) lists them all, with what applies to Docker. Values that are JSON in `wrangler.jsonc` (`OIDC_PROVIDERS`, `FOOTER_COLUMNS`, `FOOTER_NOTE`) are written as a JSON string on one line. A variable that is not set is empty: unlike on skylearn.app, nothing is preset.

A few settings exist only in the container:

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `PORT` | `3000` | Port the server listens on inside the container. |
| `HOST` | `0.0.0.0` | Address it listens on. |
| `DATABASE_PATH` | `/data/skylearn.db` | The SQLite file. Keep it in the `/data` volume. |
| `CLIENT_IP_HEADER` | none | The header a trusted reverse proxy sets to the client's address. Empty: the address of the connection. |
| `PUID`, `PGID` | `1001` | User and group the server runs as. On start the container gives the data folder to them, so a bind mount such as `./data:/data` works even when Docker created it as root. |
| `SKIP_CHOWN` | `false` | `true` leaves the owner of the data folder as it is, e.g. on a network share that refuses `chown`. |

And these differ from Cloudflare:

- **Mail:** `MAIL_PROVIDER` is `smtp`, `resend`, `postmark`, `brevo` or `none`; Cloudflare Email Service only exists on Workers. Unset means `none`. SMTP uses port 587 or 465 as on Workers; port 25 is refused.
- **Turnstile** stays optional. It works the same way if you set it up.
- **Rate limits** are counted in the container's memory and start fresh after a restart. The finer limits per address and account are kept in the database, as on Cloudflare.
- **Request bodies** larger than 1 MiB are refused with 413 before the app reads them, since one process serves every request. Your reverse proxy may set a lower limit; the app itself never needs more than 256 KiB.
- **Scheduled work** (daily reminders, cleaning up unfinished registrations and old data) runs inside the container every 15 minutes.

### Web Push

For push notifications, generate a key pair once and put both lines into `.env`:

```bash
docker run --rm skyfay/skylearn vapid
```

A new pair later drops every device's subscription, so keep it.

## Behind a reverse proxy

The proxy terminates HTTPS and passes every request on to port 3000 of the container. Nothing else is needed:

- **Security headers come from the container.** It sends the Content-Security-Policy, HSTS, `Cross-Origin-Opener-Policy`, `X-Frame-Options` and the others itself, so the proxy should not add or change them. The HSTS header covers subdomains (`includeSubDomains`), so serve every subdomain of that domain over HTTPS.
- **No path prefix.** SkyLearn runs at the root of its own (sub)domain, such as `https://learn.example.com`, not under `/skylearn`.
- **The client's address** goes in a header the container is told about with `CLIENT_IP_HEADER`. Without it, every request seems to come from the proxy, and all users share one rate limit.

| Proxy | `CLIENT_IP_HEADER` |
| :--- | :--- |
| Caddy, Traefik, nginx (configured as below) | `x-forwarded-for` |
| Cloudflare Tunnel | `cf-connecting-ip` |

The container trusts this header, so it must not be reachable without the proxy: keep the port bound to `127.0.0.1` (as in `compose.yaml`) or to a Docker network only the proxy is in. When the header holds a list, the container takes the last entry, the one your proxy added, so a client cannot fake its address by sending the header itself.

The three configurations below were tested with the container on `127.0.0.1:3000`: sign-up, sign-in with a passkey, the security headers and the client's address in the sessions. Replace `learn.example.com` with your domain.

### Caddy

Caddy gets a certificate on its own and sets `X-Forwarded-For`:

```
learn.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

### nginx

nginx needs the headers spelled out. `$proxy_add_x_forwarded_for` appends the client's address to the list:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name learn.example.com;
    ssl_certificate     /etc/letsencrypt/live/learn.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/learn.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Traefik

A router in Traefik's file provider; Traefik sets `X-Forwarded-For` on its own. With Docker labels instead, the same router and service go on the SkyLearn container.

```yaml
http:
  routers:
    skylearn:
      rule: Host(`learn.example.com`)
      entryPoints: [websecure]
      tls:
        certResolver: letsencrypt
      service: skylearn
  services:
    skylearn:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:3000
```

### Cloudflare Tunnel

Point the tunnel's public hostname at `http://localhost:3000` (or the container's name in a shared Docker network) and set `CLIENT_IP_HEADER=cf-connecting-ip`. The container then needs no published port at all.

## Updates

The image follows SkyLearn's releases:

| Tag | What |
| :--- | :--- |
| `latest` | The newest release. |
| `v1.4.2` | One exact release. Pin one to update on your own schedule. |
| `v1` | The newest release of a major version (from v1 on). A minor release can still bring a breaking change, listed at the top of its notes. |
| `beta` | The newest prerelease (`v1.5.0-beta.2`), when there is one. Never moves `latest` or `v1`. |

Each release's notes list its tags under "🐳 Docker". The tags are the same on Docker Hub and on `ghcr.io/skyfay/skylearn`.

To update:

```bash
docker compose pull
docker compose up -d
```

The new container applies new migrations on start. Migrations only add to the database, so a release can be rolled back to the one before it, but not further. Read the release notes before a jump over several releases.

## Backups

Everything lives in the `/data` volume: `skylearn.db` and, while the container runs, `skylearn.db-wal` and `skylearn.db-shm`. Back up a consistent copy while it runs with SQLite's own backup:

```bash
docker compose exec skylearn node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/skylearn.db').exec(\"VACUUM INTO '/data/backup.db'\")"
docker compose cp skylearn:/data/backup.db ./skylearn-$(date +%F).db
```

Or stop the container and copy the volume's files. To restore, stop the container, put the copy in place as `skylearn.db` (without old `-wal` and `-shm` files) and start it again.

## From Cloudflare to Docker

The container keeps the same tables and the same migration record (`d1_migrations`) as D1, so an instance can move:

1. Export the D1 database: `pnpm exec wrangler d1 export DB --remote --output skylearn.sql`.
2. Create the database file from it: `sqlite3 skylearn.db < skylearn.sql`.
3. Put `skylearn.db` into the `/data` volume and start the container with the same `BETTER_AUTH_SECRET` and `APP_URL`. Passkeys stay valid only on the same domain.

## Commands

The image runs the server by default. Two more commands:

| Command | What |
| :--- | :--- |
| `docker run --rm -v skylearn-data:/data skyfay/skylearn migrate` | Only applies pending migrations, then exits. |
| `docker run --rm skyfay/skylearn vapid` | Prints a new Web Push key pair. |

## Build the image yourself

```bash
git clone https://github.com/Skyfay/SkyLearn.git
cd SkyLearn
docker build -t skylearn .
```

Then use `image: skylearn` in `compose.yaml`. Without Docker, `pnpm build && pnpm build:server` writes the same server to `dist/server/index.mjs` and the app to `dist/client`; run it with Node 24 and `pnpm start`.
