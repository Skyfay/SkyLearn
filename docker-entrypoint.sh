#!/bin/sh
# Entrypoint of the Docker image, as in SkySend and DBackup: runs as root only to give the data
# directory to the user skylearn (PUID/PGID, default 1001), then starts the server as that user.
set -e

# The server's commands (serve, migrate, vapid) and its options go to the server.
case "${1:-serve}" in
  serve | migrate | vapid | -*) set -- node /app/server/index.mjs "$@" ;;
esac

# Started with --user (no root): nothing to change, run as that user.
if [ "$(id -u)" != "0" ]; then
  exec "$@"
fi

PUID="${PUID:-1001}"
PGID="${PGID:-1001}"
SKIP_CHOWN="${SKIP_CHOWN:-false}"
DATA_DIR="$(dirname "${DATABASE_PATH:-/data/skylearn.db}")"

# Adjust GID and UID if they differ from the built-in default.
if [ "$(id -g skylearn)" != "$PGID" ]; then
  sed -i "s/^skylearn:x:[0-9]*/skylearn:x:${PGID}/" /etc/group
  sed -i "s/^\(skylearn:x:[0-9]*:\)[0-9]*/\1${PGID}/" /etc/passwd
fi
if [ "$(id -u skylearn)" != "$PUID" ]; then
  sed -i "s/^skylearn:x:[0-9]*:/skylearn:x:${PUID}:/" /etc/passwd
fi

if [ "$SKIP_CHOWN" = "true" ]; then
  echo "SKIP_CHOWN=true - skipping chown of ${DATA_DIR}"
else
  mkdir -p "${DATA_DIR}"
  # -h never follows a symlink inside the directory.
  chown -R -h skylearn:skylearn "${DATA_DIR}"
fi

# The database and its -wal/-shm files are readable by the server's user only.
umask 077

exec su-exec skylearn "$@"
