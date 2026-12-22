#!/usr/bin/env bash
set -euo pipefail
umask 077

temp=$(mktemp -d)
api_pid=''
trap '
  if [[ -n $api_pid ]]; then
    kill "$api_pid" 2>/dev/null || true
    wait "$api_pid" 2>/dev/null || true
  fi
  rm -rf -- "$temp"
' EXIT

tar -xzf "$1" -C "$temp"
test -s "$temp/dist/index.html"
KINORACE_DATA_DIR="$temp/game" KINORACE_API_PORT=18787 KINORACE_ADMIN_PASSWORD=ci-only \
  node "$temp/server/index.ts" > "$temp/api.log" 2>&1 &
api_pid=$!

for ((attempt=0; attempt<20; attempt++)); do
  if curl -fsS --max-time 2 http://127.0.0.1:18787/api/health >/dev/null 2>&1; then
    node "$temp/deploy/snapshot.mjs" "$temp/game" "$temp/snapshot"
    test -s "$temp/snapshot/game.sqlite"
    test -s "$temp/snapshot/invite.key"
    test -s "$temp/snapshot/admin.hash"
    test ! -e "$temp/snapshot/game.sqlite-wal"
    test ! -e "$temp/snapshot/game.sqlite-shm"
    node --input-type=module -e '
      const { openDatabase } = await import(process.argv[1]);
      openDatabase(process.argv[2]).close();
    ' "$temp/server/database.ts" "$temp/snapshot/game.sqlite"
    exit 0
  fi
  kill -0 "$api_pid" 2>/dev/null || break
  sleep 1
done

cat "$temp/api.log" >&2
exit 1
