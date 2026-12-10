#!/usr/bin/env bash
set -euo pipefail
umask 022

if [[ $EUID -ne 0 || $# -ne 1 ]]; then
  echo "Usage: sudo bash install-release.sh /path/kinorace-COMMIT.tar.gz" >&2
  exit 2
fi

archive=$(realpath -- "$1")
filename=${archive##*/}
if [[ ! $filename =~ ^kinorace-([0-9a-f]{40})\.tar\.gz$ ]]; then
  echo 'Expected a GitHub Actions release archive named kinorace-COMMIT.tar.gz.' >&2
  exit 2
fi
commit=${BASH_REMATCH[1]}

root=/opt/kinorace
data=/var/lib/kinorace
database="$data/game.sqlite"
service=kinorace.service
test -r /etc/kinorace/game.env
test -r /etc/kinorace/backup.env
test -s /etc/kinorace/restic-password
install -d -m 0755 "$root/releases"
install -d -m 0700 -o kinorace -g kinorace "$data"
exec 9>"$root/deploy.lock"
flock -n 9

read -r expected_hash _ < "$archive.sha256"
actual_hash=$(sha256sum -- "$archive")
if [[ ! $expected_hash =~ ^[0-9a-f]{64}$ || ${actual_hash%% *} != "$expected_hash" ]]; then
  echo 'Release checksum mismatch.' >&2
  exit 1
fi

stage=$(mktemp -d "$root/.stage.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir -m 0755 "$stage/release"
tar --extract --gzip --file "$archive" --directory "$stage/release" --no-same-owner --no-same-permissions
test -f "$stage/release/dist/index.html"
test -f "$stage/release/server/index.ts"
test -f "$stage/release/deploy/snapshot.mjs"

release="$root/releases/$commit-${expected_hash:0:12}"
if [[ -d $release ]]; then
  test "$(cat "$release/.archive-sha256")" = "$expected_hash"
else
  printf '%s\n' "$expected_hash" > "$stage/release/.archive-sha256"
  mv -T -- "$stage/release" "$release"
fi

previous=$(readlink "$root/current" || true)
schema_before=''
if [[ -f $database ]]; then
  test -n "$previous"
  schema_before=$(sqlite3 -readonly "$database" 'PRAGMA user_version;')
  systemctl start kinorace-backup@before-release.service
else
  if [[ ! -f $data/admin.hash ]]; then
    runuser -u kinorace -- env KINORACE_DATA_DIR="$data" /usr/bin/node "$release/server/index.ts" --reset-admin-password
  fi
fi

switch_release() {
  ln -s -- "$1" "$stage/current"
  mv -Tf -- "$stage/current" "$root/current"
}

wait_for_api() {
  for ((attempt=0; attempt<30; attempt++)); do
    if systemctl is-active --quiet "$service" &&
      curl -fsS --max-time 2 http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

systemctl stop "$service"
switch_release "$release"
if systemctl start "$service" && wait_for_api; then
  printf 'Released %s\n' "$commit"
  exit 0
fi

systemctl stop "$service"
schema_after=$(sqlite3 -readonly "$database" 'PRAGMA user_version;' 2>/dev/null || true)
if [[ -n $previous && -n $schema_before && $schema_before == "$schema_after" ]]; then
  switch_release "$previous"
  systemctl start "$service"
  wait_for_api && echo 'Rolled back to the previous release.' >&2
else
  echo 'API stopped. Inspect the migration and pre-release backup before attempting recovery.' >&2
fi
exit 1
