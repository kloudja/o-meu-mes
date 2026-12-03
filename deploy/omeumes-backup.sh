#!/bin/bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID -eq 0 && $# -eq 0 ]] || exit 1
exec 9>/run/lock/omeumes-deployment.lock
flock -n 9 || { echo 'Deployment/backup already running.' >&2; exit 1; }
compose() { docker compose --env-file /etc/omeumes/release.env -f /opt/omeumes/compose.yaml "$@"; }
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
[[ -s /etc/omeumes/backup-recipients.txt ]]
[[ -n $(compose ps --status running -q app) ]]
command -v age >/dev/null
install -d -m 0700 /var/backups/omeumes /var/cache/omeumes
check_disk_space /var/cache/omeumes "${OMEUMES_MIN_CACHE_MB:-2048}"
check_disk_space /var/backups/omeumes "${OMEUMES_MIN_BACKUP_MB:-1024}"
work_dir=$(mktemp -d /var/cache/omeumes/backup-work-XXXXXX)
file="/var/backups/omeumes/offsite-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.age"
prior_route=$(mktemp /var/backups/omeumes/route-XXXXXX)
cp /etc/caddy/omeumes-route.caddy "$prior_route"
in_maintenance=0
restore_attempted=0
restore_service() {
  restore_attempted=1
  if compose up -d --no-build app; then
    for ((i=0;i<45;i++)); do
      if compose exec -T app node scripts/healthcheck.mjs; then
        if install -o root -g caddy -m 0640 "$prior_route" /etc/caddy/omeumes-route.caddy &&
          caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
          systemctl reload caddy; then
          in_maintenance=0
          return 0
        fi
        return 1
      fi
      sleep 2
    done
  fi
  return 1
}
resume() {
  local status=$?
  trap - EXIT
  rm -f -- "$file.partial" || true
  rm -rf -- "$work_dir" || true
  if (( in_maintenance && !restore_attempted )); then
    if ! restore_service; then
      echo 'Backup ended but app did not become ready; maintenance retained.' >&2
      rm -f -- "$prior_route" || true
      exit 1
    fi
  fi
  rm -f -- "$prior_route" || true
  exit "$status"
}
trap resume EXIT
# Carry the exact executable release off-server too; registry/artifact retention is finite.
release_image=$(sed -n 's/^OMEUMES_IMAGE=//p' /etc/omeumes/release.env)
docker image save "$release_image" -o "$work_dir/image.tar"
install -o root -g caddy -m 0640 /etc/omeumes/route-maintenance.caddy /etc/caddy/omeumes-route.caddy
in_maintenance=1
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl reload caddy
compose stop app
# Copy stopped state locally first so compression and encryption run while the app is back online.
mkdir -p "$work_dir/state/var/lib" "$work_dir/state/etc/omeumes"
cp -a /var/lib/omeumes "$work_dir/state/var/lib/omeumes"
cp -a /etc/omeumes/app.env /etc/omeumes/release.env "$work_dir/state/etc/omeumes/"
restore_status=0
if ! restore_service; then
  restore_status=1
fi
# The independent recovery authority and encryption keys belong to the same stopped point.
# The age private key is NEVER needed on the VPS.
tar -czf - -C "$work_dir/state" var/lib/omeumes etc/omeumes/app.env etc/omeumes/release.env -C "$work_dir" image.tar |
  age -R /etc/omeumes/backup-recipients.txt -o "$file.partial"
mv -- "$file.partial" "$file"
sha256sum "$file"
find /var/backups/omeumes -maxdepth 1 -type f \( -name 'predeploy-*.tar.gz' -o -name 'predeploy-*.tar.gz.age' \) -mtime +29 -delete || true
if (( restore_status != 0 )); then
  echo 'Backup created, but app did not become ready; maintenance retained.' >&2
  exit 1
fi
echo 'Download the encrypted file and its hash; verify and retain both off-server.'
