#!/usr/bin/env bash
set -euo pipefail

tag=${1:-daily}
case "$tag" in
  daily|before-release|final) ;;
  *) echo "Invalid backup tag: $tag" >&2; exit 2 ;;
esac

: "${RESTIC_REPOSITORY:?Set RESTIC_REPOSITORY in /etc/kinorace/backup.env}"
: "${CREDENTIALS_DIRECTORY:?Run this backup using its systemd unit}"
: "${RUNTIME_DIRECTORY:?Run this backup using its systemd unit}"
: "${STATE_DIRECTORY:?Run this backup using its systemd unit}"
export RESTIC_PASSWORD_FILE="$CREDENTIALS_DIRECTORY/restic-password"
umask 077
exec 8>"$STATE_DIRECTORY/lock"
flock -w 300 8

snapshot="$RUNTIME_DIRECTORY/data"
/usr/bin/node /opt/kinorace/current/deploy/snapshot.mjs /var/lib/kinorace "$snapshot"
restic --no-cache backup --tag "$tag" "$snapshot"

case "$tag" in
  daily) restic --no-cache forget --tag daily --group-by host,tags --keep-daily 7 --prune ;;
  before-release) restic --no-cache forget --tag before-release --keep-last 3 --prune ;;
esac
