"""Run with python3.12 -B scripts/test_cloudstay_status.py. Uses only synthetic data."""
import json
import os
import subprocess
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import cloudstay_status as task


class StatusTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name).resolve()
        self.logs, self.backups, self.output = [self.base / p for p in ("logs", "backup", "status")]
        self.logs.mkdir(mode=0o700)
        self.backups.mkdir(mode=0o700)
        self.output.mkdir()
        self.output.chmod(0o755)
        self.now = datetime(2027, 1, 1, 0, 2, 0, tzinfo=UTC)

    def log(self, age=1, status=200, count=1, route="/"):
        stamp = self.now - timedelta(seconds=age)
        path = self.logs / f"cloudstay-access-{stamp.date()}.jsonl"
        row = {"time": stamp.isoformat().replace("+00:00", "Z"), "status": status, "route": route}
        with path.open("a") as stream:
            stream.write((json.dumps(row) + "\n") * count)
        path.chmod(0o600)
        return path

    def snapshot(self, hours):
        then = self.now - timedelta(hours=hours)
        path = self.backups / f"cloudstay-{then.date()}.sqlite"
        path.write_bytes(bytes(512))
        path.chmod(0o600)
        os.utime(path, (then.timestamp(), then.timestamp()))
        return path

    def traffic(self):
        return task.measure(task.traffic_status, self.now, self.logs)

    def test_dynamic_user_directory_must_match_exact_private_state(self):
        link = self.base / "state"
        link.symlink_to(self.base, target_is_directory=True)
        logs = link / "logs"
        with patch.object(task, "LOGS", logs):
            self.assertEqual(task.traffic_status(self.now, logs), "unknown")
            with patch.object(task, "PRIVATE_STATE", self.base):
                self.assertEqual(task.traffic_status(self.now, logs), "ok")

    def test_quiet_and_low_volume_are_normal(self):
        self.assertEqual(self.traffic(), "ok")
        self.log(status=None)
        self.log(status=401, route="/api/admin")
        self.log(status=503)
        self.log(status=429)
        self.assertEqual(self.traffic(), "ok")

    def test_health_endpoint_does_not_keep_an_alert_active(self):
        self.log(status=503, route="/_cloudstay/ops", count=50)
        self.assertEqual(self.traffic(), "ok")

    def test_window_crosses_utc_midnight_and_ignores_old_and_future_events(self):
        self.log(age=300, status=503, count=8)
        self.log(age=-5, status=500, count=8)
        self.log(age=140, status=503)
        self.assertEqual(self.traffic(), "ok")
        self.log(age=3, status=500)
        self.assertEqual(self.traffic(), "warning")
        self.log(age=200, status=502, count=3)
        self.assertEqual(self.traffic(), "critical")

    def test_traffic_limits_and_admin_anomalies(self):
        for code, route, warning, critical in (
            (200, "/", 1000, 5000), (429, "/api/bookings", 10, 50), (403, "/api/admin", 5, 12)
        ):
            path = self.log(status=code, route=route, count=warning)
            self.assertEqual(self.traffic(), "warning")
            self.log(status=code, route=route, count=critical - warning)
            self.assertEqual(self.traffic(), "critical")
            path.unlink()

    def test_missing_unsafe_and_partial_logs(self):
        path = self.log()
        path.write_text('{"partial"')
        self.assertEqual(self.traffic(), "warning")
        path.write_text("invalid\n")
        self.log(status=503, count=5)
        self.assertEqual(self.traffic(), "critical")
        path.unlink()
        path.symlink_to(self.base / "unrelated")
        self.assertEqual(self.traffic(), "unknown")
        path.unlink()
        self.logs.rmdir()
        self.assertEqual(self.traffic(), "unknown")

    def test_daily_cap_and_tail(self):
        path = self.log()
        with path.open("r+b") as stream:
            stream.truncate(task.DAILY_LIMIT - 128)
        self.assertEqual(self.traffic(), "warning")

    @patch.object(task, "systemctl")
    def test_backup_requires_successful_unit_safe_file_and_recent_mtime(self, command):
        def check():
            return task.backup_status(self.now, self.backups)

        command.return_value = "LoadState=loaded\nActiveState=inactive\nResult=success"
        self.assertEqual(check(), "critical")
        self.snapshot(49)
        self.assertEqual(check(), "critical")
        self.snapshot(27)
        self.assertEqual(check(), "warning")
        path = self.snapshot(24)
        self.assertEqual(check(), "ok")
        path.chmod(0o644)
        self.assertEqual(check(), "critical")
        path.chmod(0o600)
        command.return_value = "LoadState=loaded\nActiveState=failed\nResult=exit-code"
        self.assertEqual(check(), "critical")
        command.return_value = "LoadState=not-found"
        self.assertEqual(check(), "unknown")

    @patch.object(task.subprocess, "run")
    def test_service_states_and_timeout(self, run):
        for code, output, expected in ((0, "active", "ok"), (3, "inactive", "critical"),
                                        (3, "activating", "warning"), (4, "unknown", "unknown")):
            run.return_value = subprocess.CompletedProcess([], code, output)
            self.assertEqual(task.measure(task.service_status), expected)
        run.side_effect = subprocess.TimeoutExpired("systemctl", 3)
        self.assertEqual(task.measure(task.service_status), "unknown")

    def test_only_public_states_are_published_and_failures_are_isolated(self):
        self.log(status=429, route="private-marker", count=10)
        with patch.object(task, "LOGS", self.logs), patch.object(task, "BACKUPS", self.backups), \
                patch.object(task, "systemctl", side_effect=[OSError("private-marker"), "active"]):
            state = task.collect(self.now)
        expected = {"at": int(self.now.timestamp()), "backup": "unknown", "traffic": "warning", "service": "ok"}
        self.assertEqual(state, expected)
        path = self.output / "state.json"
        task.publish(self.output, state)
        self.assertEqual(json.loads(path.read_text()), expected)
        self.assertEqual(path.stat().st_mode & 0o777, 0o644)
        self.assertEqual(path.stat().st_uid, os.geteuid())
        with patch.object(task.os, "replace", side_effect=OSError):
            with self.assertRaises(OSError):
                task.publish(self.output, dict(state, service="critical"))
        self.assertEqual(json.loads(path.read_text()), expected)
        self.assertEqual(list(self.output.iterdir()), [path])
        self.output.chmod(0o777)
        with self.assertRaises(PermissionError):
            task.publish(self.output, state)


if __name__ == "__main__":
    unittest.main()
