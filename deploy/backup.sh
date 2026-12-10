#!/usr/bin/env bash
set -euo pipefail
umask 077

tag=${1:-daily}
case "$tag" in
  daily) keep=7 ;;
  before-release) keep=3 ;;
  final) keep=1 ;;
  *) echo "Invalid backup tag: $tag" >&2; exit 2 ;;
esac

backup_root=/var/backups/kinorace
backup_dir="$backup_root/$tag"
lock_file="$backup_root/backup.lock"
install -d -m 0700 "$backup_dir"
exec 8>"$lock_file"
flock -w 300 8

temp_dir=$(mktemp -d "$backup_root/.${tag}.XXXXXX")
trap 'rm -rf -- "$temp_dir"' EXIT
snapshot="$temp_dir/data"
/usr/bin/node /opt/kinorace/current/deploy/snapshot.mjs /var/lib/kinorace "$snapshot"

timestamp=$(date -u +%Y%m%dT%H%M%S.%NZ)
archive="$backup_dir/kinorace-$timestamp.tar.gz"
temporary_archive="$temp_dir/snapshot.tar.gz"
tar --create --gzip --file "$temporary_archive" --directory "$snapshot" .
chmod 0600 "$temporary_archive"
mv -- "$temporary_archive" "$archive"

mapfile -t expired < <(
  find "$backup_dir" -maxdepth 1 -type f -name 'kinorace-*.tar.gz' -printf '%T@ %p\n' \
    | sort -nr \
    | tail -n +"$((keep + 1))" \
    | cut -d' ' -f2-
)
if ((${#expired[@]})); then
  rm -- "${expired[@]}"
fi

printf 'Created %s backup: %s\n' "$tag" "$archive"
