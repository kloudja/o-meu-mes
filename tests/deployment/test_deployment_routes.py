"""Exercise the actual deployment functions with inert host-command substitutes."""

import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = (ROOT / "deploy" / "omeumes-deploy.sh").read_text(encoding="utf-8")
BACKUP_SCRIPT = (ROOT / "deploy" / "omeumes-backup.sh").read_text(encoding="utf-8")
BASH = str(Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Git/bin/bash.exe") if os.name == "nt" else shutil.which("bash")


def function(name, source=SCRIPT):
    return re.search(r"^" + name + r"\(\) \{\n.*?^\}", source, re.MULTILINE | re.DOTALL).group(0)


def run_shell(body):
    return subprocess.run([BASH, "--noprofile", "--norc", "-c", body], capture_output=True, text=True, check=False)


class DeploymentRouteTests(unittest.TestCase):
    def route(self, validation=0, installation=0, reload=0):
        return run_shell(f"""
set -euo pipefail
install() {{ echo install; return {installation}; }}
caddy() {{ echo validate; return {validation}; }}
systemctl() {{ echo reload; return {reload}; }}
{function('route')}
# Conditional invocation reproduces Bash disabling implicit errexit in rollback.
if route app; then exit 0; else exit 23; fi
""")

    def test_invalid_caddy_configuration_is_never_reloaded(self):
        result = self.route(validation=1)
        self.assertEqual(result.returncode, 23, result.stderr)
        self.assertEqual(result.stdout.splitlines(), ["install", "validate"])

    def test_failed_install_is_not_validated_or_reloaded(self):
        result = self.route(installation=1)
        self.assertEqual(result.returncode, 23, result.stderr)
        self.assertEqual(result.stdout.splitlines(), ["install"])

    def test_valid_configuration_is_reloaded(self):
        result = self.route()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), ["install", "validate", "reload"])

    def test_failed_reload_is_propagated(self):
        self.assertEqual(self.route(reload=1).returncode, 23)

    def rollback(self, fail_app_route, fail_maintenance="no"):
        return run_shell(f"""
set -euo pipefail
switched=1
old_schema=9
previous=synthetic
compose() {{ if [[ "$*" == *'node --input-type=module'* ]]; then echo 9; fi; }}
write_release() {{ :; }}
ready() {{ return 0; }}
install() {{ selected_route=$7; echo "selected $selected_route"; }}
caddy() {{ if [[ "$selected_route" == *route-app.caddy && {fail_app_route} == yes ]] || [[ "$selected_route" == *route-maintenance.caddy && {fail_maintenance} == yes ]]; then return 1; fi; }}
systemctl() {{ echo reload; }}
{function('route')}
{function('rollback')}
rollback
""")

    def test_rollback_route_failure_restores_maintenance_and_does_not_claim_success(self):
        result = self.rollback("yes")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("route-maintenance.caddy", result.stdout)
        self.assertEqual(result.stdout.splitlines().count("reload"), 1)
        self.assertIn("Kept maintenance", result.stderr)
        self.assertNotIn("Previous image resumed", result.stderr)

    def test_rollback_success_requires_valid_route_and_reload(self):
        result = self.rollback("no")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("Previous image resumed", result.stderr)
        self.assertNotIn("Kept maintenance", result.stderr)

    def test_rollback_reports_when_maintenance_cannot_be_activated(self):
        result = self.rollback("yes", "yes")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("Could not activate maintenance", result.stderr)
        self.assertNotIn("Kept maintenance", result.stderr)
        self.assertNotIn("Previous image resumed", result.stderr)
        self.assertNotIn("reload", result.stdout)

    def test_rollback_writes_previous_release_before_probing_schema(self):
        with tempfile.TemporaryDirectory() as tmp:
            release_file = Path(tmp) / "release.env"
            trace_file = Path(tmp) / "trace.log"
            release_file.write_text("OMEUMES_IMAGE=broken-candidate\n", encoding="utf-8")
            result = run_shell(f"""
set -euo pipefail
switched=1
old_schema=9
previous='OMEUMES_IMAGE=good-previous'
RELEASE_FILE='{release_file.as_posix()}'
TRACE_FILE='{trace_file.as_posix()}'
write_release() {{ printf '%s\\n' "$1" > "$RELEASE_FILE"; printf 'write_release:%s\\n' "$1" >> "$TRACE_FILE"; }}
compose() {{
  if [[ "$*" == *'node --input-type=module'* ]]; then
    active=$(cat "$RELEASE_FILE")
    printf 'probe:%s\\n' "$active" >> "$TRACE_FILE"
    if [[ "$active" == *good-previous* ]]; then echo 9; return 0; fi
    echo 999
    return 1
  fi
  printf 'compose:%s\\n' "$*" >> "$TRACE_FILE"
}}
ready() {{ return 0; }}
install() {{ echo "install:$7"; }}
caddy() {{ return 0; }}
systemctl() {{ echo reload; }}
{function('route')}
{function('rollback')}
rollback
""")
            self.assertEqual(result.returncode, 1, result.stderr)
            trace = trace_file.read_text(encoding="utf-8").splitlines()
            self.assertLess(trace.index("write_release:OMEUMES_IMAGE=good-previous"), trace.index("probe:OMEUMES_IMAGE=good-previous"))
            self.assertIn("Previous image resumed", result.stderr)
            self.assertEqual(release_file.read_text(encoding="utf-8").strip(), "OMEUMES_IMAGE=good-previous")

    def test_switched_is_marked_after_route_maintenance_before_compose_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            release_file = Path(tmp) / "release.env"
            release_file.write_text("OMEUMES_IMAGE=good-previous\n", encoding="utf-8")
            result = run_shell(f"""
set -Eeuo pipefail
previous='OMEUMES_IMAGE=good-previous'
old_schema=9
switched=0
RELEASE_FILE='{release_file.as_posix()}'
write_release() {{ printf '%s\\n' "$1" > "$RELEASE_FILE"; }}
compose() {{
  if [[ "$1 $2" == "stop app" ]]; then
    echo "stop_failed" >&2
    return 1
  fi
  if [[ "$*" == *'node --input-type=module'* ]]; then echo 9; return 0; fi
  echo "compose:$*"
}}
ready() {{ return 0; }}
install() {{ echo "install:$7"; }}
caddy() {{ return 0; }}
systemctl() {{ echo reload; }}
{function('route')}
{function('rollback')}
trap rollback ERR
route maintenance
switched=1
compose stop app
""")
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertIn("stop_failed", result.stderr)
            self.assertIn("Previous image resumed", result.stderr)
            self.assertIn("install:/etc/omeumes/route-app.caddy", result.stdout)
        deploy_body = SCRIPT[SCRIPT.index("trap rollback ERR"):]
        self.assertLess(deploy_body.index("route maintenance"), deploy_body.index("switched=1"))
        self.assertLess(deploy_body.index("switched=1"), deploy_body.index("compose stop app"))

    def test_check_disk_space_and_snapshot_and_image_pruning(self):
        with tempfile.TemporaryDirectory() as tmp:
            snap_dir = Path(tmp) / "backups"
            snap_dir.mkdir()
            trace_file = Path(tmp) / "docker.log"
            for i in range(1, 5):
                (snap_dir / f"predeploy-2026110{i}T000000Z-{'a'*40}.tar.gz").write_text("x", encoding="utf-8")
            (snap_dir / f"predeploy-20261105T000000Z-{'b'*40}.tar.gz.age").write_text("x", encoding="utf-8")
            (snap_dir / "offsite-20261101T000000Z.tar.gz.age").write_text("keep", encoding="utf-8")

            result = run_shell(f"""
set -euo pipefail
{function('check_disk_space')}
{function('prune_predeploy_snapshots')}
{function('prune_old_images')}
df() {{ printf 'Filesystem 1048576-blocks Used Available Capacity Mounted on\\n/dev/sda1 10000 5000 3000 50%% /\\n'; }}
check_disk_space /var/cache/omeumes 2048
if check_disk_space /var/cache/omeumes 4096 2>/dev/null; then exit 99; fi
prune_predeploy_snapshots '{snap_dir.as_posix()}' 2
docker() {{
  if [[ "$1 $2" == "image ls" ]]; then
    printf 'sha256:active omeumes:new\\nsha256:prev omeumes:old\\nsha256:ancient omeumes:ancient\\nsha256:dangling omeumes:<none>\\n'
    return 0
  fi
  printf 'docker:%s\\n' "$*" >> '{trace_file.as_posix()}'
}}
prune_old_images sha256:active sha256:prev
""")
            self.assertEqual(result.returncode, 0, result.stderr)
            remaining = sorted(p.name for p in snap_dir.iterdir())
            self.assertEqual(
                remaining,
                [
                    "offsite-20261101T000000Z.tar.gz.age",
                    f"predeploy-20261104T000000Z-{'a'*40}.tar.gz",
                    f"predeploy-20261105T000000Z-{'b'*40}.tar.gz.age",
                ],
            )
            docker_calls = trace_file.read_text(encoding="utf-8")
            self.assertIn("docker:image rm omeumes:ancient", docker_calls)
            self.assertIn("docker:image rm sha256:dangling", docker_calls)
            self.assertNotIn("sha256:active", docker_calls)
            self.assertNotIn("sha256:prev", docker_calls)

    def test_deploy_and_backup_scripts_hardening_and_dockerignore(self):
        self.assertIn("-mtime +29 -delete", SCRIPT)
        self.assertIn("backup-recipients.txt", SCRIPT)
        self.assertIn("backup-recipients.txt is configured but age is not installed.", SCRIPT)
        deploy_section = SCRIPT[SCRIPT.index("old_schema="):]
        self.assertLess(
            deploy_section.index("backup-recipients.txt is configured but age is not installed."),
            deploy_section.index("route maintenance"),
        )
        self.assertIn("OMEUMES_RIGHTS_CONTACT=", (ROOT / "deploy" / "app.env.example").read_text(encoding="utf-8"))

        self.assertIn("check_disk_space", BACKUP_SCRIPT)
        self.assertIn('rm -f -- "$file.partial" || true', BACKUP_SCRIPT)
        self.assertIn('rm -rf -- "$work_dir" || true', BACKUP_SCRIPT)
        self.assertLess(BACKUP_SCRIPT.index("restore_service"), BACKUP_SCRIPT.index("age -R /etc/omeumes/backup-recipients.txt"))
        self.assertIn("Backup created, but app did not become ready; maintenance retained.", BACKUP_SCRIPT)

        dockerignore = (ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines()
        self.assertIn("!scripts/", dockerignore)
        self.assertIn("scripts/**", dockerignore)
        self.assertLess(dockerignore.index("!scripts/"), dockerignore.index("scripts/**"))
        self.assertIn("!scripts/hosted-http.mjs", dockerignore)
        for forbidden in ("!scripts/start-local.mjs", "!scripts/restore-local.mjs", "!scripts/assign-legacy.mjs"):
            self.assertNotIn(forbidden, dockerignore)

    def test_backup_restore_service_and_resume_resilience(self):
        restore_fn = function("restore_service", BACKUP_SCRIPT)
        resume_fn = function("resume", BACKUP_SCRIPT)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            partial = tmp_path / "offsite.tar.gz.age.partial"
            partial.write_text("partial", encoding="utf-8")
            work_dir = tmp_path / "work"
            work_dir.mkdir()
            prior_route = tmp_path / "prior.caddy"
            prior_route.write_text("route", encoding="utf-8")

            # (a) caddy validate failing inside restore_service returns 1 and keeps in_maintenance=1
            res_caddy_fail = run_shell(f"""
set -Eeuo pipefail
in_maintenance=1
restore_attempted=0
prior_route='{prior_route.as_posix()}'
compose() {{ return 0; }}
install() {{ return 0; }}
caddy() {{ return 1; }}
systemctl() {{ echo reloaded; }}
{restore_fn}
if restore_service; then exit 99; fi
echo "in_maintenance=$in_maintenance"
""")
            self.assertEqual(res_caddy_fail.returncode, 0, res_caddy_fail.stderr)
            self.assertIn("in_maintenance=1", res_caddy_fail.stdout)
            self.assertNotIn("reloaded", res_caddy_fail.stdout)

            # (b) & (c) if cleanup fails during resume(), restore_service still runs and $file.partial is removed
            res_resume = run_shell(f"""
set -Eeuo pipefail
in_maintenance=1
restore_attempted=0
file='{(tmp_path / "offsite.tar.gz.age").as_posix()}'
work_dir='{work_dir.as_posix()}'
prior_route='{prior_route.as_posix()}'
rm() {{
  if [[ "$*" == *"$work_dir"* ]]; then return 1; fi
  command rm "$@"
}}
compose() {{ echo "compose:$1"; return 0; }}
install() {{ return 0; }}
caddy() {{ return 0; }}
systemctl() {{ echo "reloaded"; return 0; }}
{restore_fn}
{resume_fn}
trap resume EXIT
false
""")
            self.assertNotEqual(res_resume.returncode, 0)
            self.assertIn("compose:up", res_resume.stdout)
            self.assertIn("reloaded", res_resume.stdout)
            self.assertFalse(partial.exists())

            # (d) backup archive is still published even if restore_service fails
            published_file = tmp_path / "offsite-fail-restore.tar.gz.age"
            stage_work = tmp_path / "stage_work"
            (stage_work / "state" / "var" / "lib" / "omeumes").mkdir(parents=True)
            (stage_work / "state" / "etc" / "omeumes").mkdir(parents=True)
            (stage_work / "state" / "etc" / "omeumes" / "app.env").write_text("k=v\n", encoding="utf-8")
            (stage_work / "state" / "etc" / "omeumes" / "release.env").write_text("OMEUMES_IMAGE=x\n", encoding="utf-8")
            (stage_work / "image.tar").write_text("img", encoding="utf-8")
            res_publish_fail_restore = run_shell(f"""
set -Eeuo pipefail
in_maintenance=1
restore_attempted=0
file='{published_file.as_posix()}'
work_dir='{stage_work.as_posix()}'
prior_route='{prior_route.as_posix()}'
restore_service() {{ restore_attempted=1; return 1; }}
age() {{ cp /dev/stdin "$4"; }}
sha256sum() {{ echo "deadbeef  $1"; }}
{resume_fn}
trap resume EXIT
restore_status=0
if ! restore_service; then restore_status=1; fi
tar -czf - -C "$work_dir/state" var/lib/omeumes etc/omeumes/app.env etc/omeumes/release.env -C "$work_dir" image.tar |
  age -R /etc/omeumes/backup-recipients.txt -o "$file.partial"
mv -- "$file.partial" "$file"
sha256sum "$file"
if (( restore_status != 0 )); then
  echo 'Backup created, but app did not become ready; maintenance retained.' >&2
  exit 1
fi
""")
            self.assertEqual(res_publish_fail_restore.returncode, 1)
            self.assertIn("Backup created, but app did not become ready; maintenance retained.", res_publish_fail_restore.stderr)
            self.assertTrue(published_file.exists())
            self.assertFalse(Path(str(published_file) + ".partial").exists())

    def test_caddyfile_enforces_hsts_and_permissions_policy_with_defer(self):
        caddyfile = (ROOT / "deploy" / "Caddyfile").read_text(encoding="utf-8")
        self.assertIn('Strict-Transport-Security "max-age=31536000; includeSubDomains"', caddyfile)
        self.assertIn("Permissions-Policy", caddyfile)
        self.assertIn("defer", caddyfile)
        self.assertIn("import /etc/caddy/omeumes-route.caddy", caddyfile)
        self.assertLess(caddyfile.index("header"), caddyfile.index("import /etc/caddy/omeumes-route.caddy"))

    def test_route_app_forwards_client_ip_and_splits_static_cache(self):
        route_app = (ROOT / "deploy" / "route-app.caddy.example").read_text(encoding="utf-8")
        self.assertIn("header_up X-Client-IP {remote_host}", route_app)
        self.assertIn("header_up -Authorization", route_app)
        self.assertIn("@static path /_next/static/*", route_app)
        self.assertIn("@dynamic not path /_next/static/*", route_app)
        self.assertRegex(
            route_app,
            r"header @static \{\s+Cache-Control \"public, max-age=31536000, immutable\"\s+defer\s+\}",
        )
        self.assertRegex(
            route_app,
            r"header @dynamic \{\s+Cache-Control \"private, no-store\"\s+defer\s+\}",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
