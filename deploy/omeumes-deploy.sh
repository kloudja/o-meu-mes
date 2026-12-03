#!/bin/bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID -eq 0 ]] || exit 1
[[ $# -eq 1 && $1 =~ ^deploy\ ([0-9a-f]{40})\ (sha256:[0-9a-f]{64})\ ([0-9a-f]{64})$ ]] || {
  echo 'Expected: deploy COMMIT IMAGE_ID ARCHIVE_SHA256' >&2; exit 1;
}
commit=${BASH_REMATCH[1]}; image_id=${BASH_REMATCH[2]}; archive_hash=${BASH_REMATCH[3]}
exec 9>/run/lock/omeumes-deployment.lock
flock -n 9 || { echo 'Another deployment/backup is running.' >&2; exit 1; }
cd /opt/omeumes
compose() { docker compose --env-file /etc/omeumes/release.env -f /opt/omeumes/compose.yaml "$@"; }
write_release() {
  local draft
  draft=$(mktemp /etc/omeumes/release-XXXXXX)
  printf '%s\n' "$1" > "$draft"
  mv -- "$draft" /etc/omeumes/release.env
}
route() {
  install -o root -g caddy -m 0640 "/etc/omeumes/route-$1.caddy" /etc/caddy/omeumes-route.caddy || return 1
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile || return 1
  systemctl reload caddy
}
ready() {
  for ((attempt=0;attempt<45;attempt++)); do
    if compose exec -T app node scripts/healthcheck.mjs; then return 0; fi
    sleep 2
  done
  return 1
}
check_disk_space() {
  local target=$1
  local min_mb=$2
  local avail_mb
  avail_mb=$(df -Pm "$target" | awk 'NR==2 {print $4}')
  if [[ ! $avail_mb =~ ^[0-9]+$ ]] || (( avail_mb < min_mb )); then
    echo "Insufficient disk space on $target: ${avail_mb:-unknown} MiB available, require ${min_mb} MiB." >&2
    return 1
  fi
}
prune_predeploy_snapshots() {
  local backup_dir=${1:-/var/backups/omeumes}
  local max_snapshots=${2:-10}
  [[ -d $backup_dir ]] || return 0
  find "$backup_dir" -maxdepth 1 -type f \( -name 'predeploy-*.tar.gz' -o -name 'predeploy-*.tar.gz.age' \) -mtime +29 -delete
  local -a snapshots=()
  local item
  while IFS= read -r item; do
    [[ -n $item ]] && snapshots+=("$item")
  done < <(find "$backup_dir" -maxdepth 1 -type f \( -name 'predeploy-*.tar.gz' -o -name 'predeploy-*.tar.gz.age' \) | awk -F/ '{print $NF}' | LC_ALL=C sort -r)
  local idx
  for ((idx = max_snapshots; idx < ${#snapshots[@]}; idx++)); do
    rm -f -- "$backup_dir/${snapshots[$idx]}"
  done
}
prune_old_images() {
  local active_id=$1
  local previous_id=${2:-}
  local img_id img_ref
  while read -r img_id img_ref; do
    [[ -n $img_id ]] || continue
    if [[ $img_id == "$active_id" || ( -n $previous_id && $img_id == "$previous_id" ) ]]; then
      continue
    fi
    if [[ $img_ref != *'<none>'* ]]; then
      docker image rm "$img_ref" >/dev/null 2>&1 || true
    else
      docker image rm "$img_id" >/dev/null 2>&1 || true
    fi
  done < <(docker image ls --no-trunc --format '{{.ID}} {{.Repository}}:{{.Tag}}' omeumes)
}
install -d -m 0700 /var/cache/omeumes /var/backups/omeumes
check_disk_space /var/cache/omeumes "${OMEUMES_MIN_CACHE_MB:-2048}"
archive=$(mktemp /var/cache/omeumes/image-XXXXXX.tar.gz)
previous=$(cat /etc/omeumes/release.env)
switched=0
snapshot=''
cleanup() {
  rm -f -- "$archive" || true
  if [[ -n ${snapshot:-} ]]; then
    rm -f -- "$snapshot.partial" || true
  fi
}
trap cleanup EXIT
# Maximum compressed upload 1.5 GiB. A failed/truncated upload never stops the app.
head -c 1610612737 > "$archive"
[[ $(stat -c %s "$archive") -le 1610612736 ]]
printf '%s  %s\n' "$archive_hash" "$archive" | sha256sum --check --status
gzip -dc "$archive" | docker load
loaded_image_id=$(docker image inspect "omeumes:$commit" --format '{{.Id}}')
# Classic Docker reports the config digest; containerd reports a manifest/index
# digest. Both must belong to this tag in the SHA-256-verified archive.
verified_image_id=$(python3 /usr/local/libexec/omeumes-image-identity.py \
  "$archive" "omeumes:$commit" "$image_id" "$loaded_image_id")
echo "Verified image: $verified_image_id (CI reference: $image_id)"
image_id=$verified_image_id
new_schema=$(docker run --rm --network none --read-only "$image_id" node scripts/hosted.mjs schema)
[[ $new_schema =~ ^[0-9]+$ ]]
rollback() {
  trap - ERR
  echo 'Deployment failed.' >&2
  if (( switched )); then
    compose stop app || true
    # Restore the previous image reference BEFORE probing so a broken candidate never executes.
    write_release "$previous"
    # Never start old code against a schema it cannot read. Never restore data implicitly.
    current_schema=$(compose run --rm --no-deps -T app node --input-type=module -e \
      'import {DatabaseSync} from "node:sqlite";const d=new DatabaseSync(process.env.OMEUMES_DB_PATH,{readOnly:true});console.log(d.prepare("PRAGMA user_version").get().user_version);d.close()' 2>/dev/null) || current_schema=unknown
    if [[ $current_schema == "$old_schema" ]] && compose up -d --no-build --force-recreate app && ready && route app; then
      echo 'Previous image resumed; data was not restored.' >&2
    else
      if route maintenance; then
        echo 'Kept maintenance. Use the paired snapshot and matching image for explicit recovery.' >&2
      else
        echo 'Could not activate maintenance. Check Caddy before retrying; data was not restored.' >&2
      fi
    fi
  fi
  exit 1
}
old_schema=$(compose run --rm --no-deps -T app node scripts/hosted.mjs schema)
if [[ -s /etc/omeumes/backup-recipients.txt ]]; then
  command -v age >/dev/null || { echo 'backup-recipients.txt is configured but age is not installed.' >&2; exit 1; }
fi
trap rollback ERR
route maintenance
switched=1
compose stop app
check_disk_space /var/backups/omeumes "${OMEUMES_MIN_BACKUP_MB:-512}"
# Complete stopped pair, including WAL and recovery authority. Stored outside the app volume.
if [[ -s /etc/omeumes/backup-recipients.txt ]]; then
  snapshot="/var/backups/omeumes/predeploy-$(date -u +%Y%m%dT%H%M%SZ)-$commit.tar.gz.age"
  tar -czf - -C / var/lib/omeumes etc/omeumes/app.env etc/omeumes/release.env |
    age -R /etc/omeumes/backup-recipients.txt -o "$snapshot.partial"
  mv -- "$snapshot.partial" "$snapshot"
else
  snapshot="/var/backups/omeumes/predeploy-$(date -u +%Y%m%dT%H%M%SZ)-$commit.tar.gz"
  tar -czf "$snapshot.partial" -C / var/lib/omeumes etc/omeumes/app.env etc/omeumes/release.env
  mv -- "$snapshot.partial" "$snapshot"
fi
# Pin by immutable ID: rerunning CI for the same commit may produce a different build ID.
write_release "OMEUMES_IMAGE=$image_id"
compose run --rm --no-deps -T -e OMEUMES_OFFLINE_SNAPSHOT=confirmed app node scripts/hosted.mjs prepare
compose up -d --no-build --force-recreate app
ready
route app
trap - ERR
printf '%s %s\n' "$commit" "$image_id" > /etc/omeumes/deployed
prune_predeploy_snapshots || true
prune_old_images "$image_id" "$(printf '%s\n' "$previous" | sed -n 's/^OMEUMES_IMAGE=//p')" || true
echo "Deployed $commit; snapshot $snapshot"
