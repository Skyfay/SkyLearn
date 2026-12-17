# syntax=docker/dockerfile:1
# SkyLearn as a container: the Node server (src/node) with the SPA, one SQLite file in /data.
# Settings are environment variables (docs/self-hosting/docker.md, compose.yaml, .env.example).

# The build runs on the builder's own platform: its output is JavaScript and static files only,
# so a multi-platform image needs no emulated build.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /src
ENV CI=1 PNPM_HOME=/pnpm
RUN corepack enable
# Dependencies first (cached while only the code changes); `pnpm install` generates the Prisma
# clients and the Paraglide messages, so it needs their sources.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
COPY project.inlang ./project.inlang
COPY messages ./messages
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm build:server

FROM node:24-alpine
ARG VERSION=dev
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/skylearn.db \
    SKYLEARN_VERSION=$VERSION
WORKDIR /app
# One bundle with every dependency (vite.server.config.ts): no node_modules in the image.
COPY --from=build /src/dist/client ./client
COPY --from=build /src/dist/server ./server
# su-exec drops to the user skylearn after the entrypoint fixed the owner of /data (as in SkySend
# and DBackup): a bind mount like ./data:/data that Docker creates belongs to root.
RUN apk add --no-cache su-exec && \
    addgroup -g 1001 skylearn && \
    adduser -u 1001 -G skylearn -s /bin/sh -D skylearn && \
    chmod -R a+rX /app && \
    mkdir -p /data && chown skylearn:skylearn /data
COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
ENV PUID=1001 \
    PGID=1001 \
    SKIP_CHOWN=false
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["docker-entrypoint.sh"]
# `docker run … skylearn migrate` only migrates the database and exits; `vapid` prints a key pair.
CMD ["serve"]
