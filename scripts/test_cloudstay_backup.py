"""Run with python3.12 -B scripts/test_cloudstay_backup.py from the repository root."""
import fcntl
import os
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

import cloudstay_backup as task


class BackupTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.source = self.root / "synthetic.sqlite"
        self.directory = self.root / "copies"
        self.today = date(2027, 1, 1)
        with closing(sqlite3.connect(self.source)) as db:
            for table in ("bookings", "booking_requests", "rates", "blocks", "inquiries"):
                db.execute(f"CREATE TABLE {table}(id INTEGER)")

    def save(self):
        return task.backup(self.source, self.directory, self.today)

    def path(self, age=0):
        return self.directory / f"cloudstay-{self.today - timedelta(days=age)}.sqlite"

    def test_dynamic_user_directory_is_allowed_but_linked_database_is_not(self):
        state = self.root / "private"
        state.mkdir()
        link = self.root / "state"
        link.symlink_to(state, target_is_directory=True)
        self.source.rename(state / "bookings.sqlite")
        source = link / "bookings.sqlite"
        with patch.object(task, "SOURCE", source), patch.object(task, "PRIVATE_STATE", state):
            self.assertEqual(task.state_database(source), state / "bookings.sqlite")
            self.assertEqual(task.backup(task.state_database(source), self.directory, self.today), "created")
            (state / "bookings.sqlite").rename(self.source)
            (state / "bookings.sqlite").symlink_to(self.source)
            with self.assertRaises(PermissionError):
                task.backup(task.state_database(source), self.directory, self.today)

    def test_online_wal_only_captures_committed_rows_and_deduplicates(self):
        with closing(sqlite3.connect(self.source)) as writer:
            writer.execute("PRAGMA journal_mode=WAL")
            writer.execute("INSERT INTO bookings VALUES (1)")
            writer.commit()
            writer.execute("INSERT INTO bookings VALUES (2)")
            self.assertEqual(self.save(), "created")
            writer.commit()
            self.assertEqual(self.save(), "existing")
            self.assertEqual(writer.execute("SELECT * FROM bookings").fetchall(), [(1,), (2,)])
        with closing(sqlite3.connect(self.path())) as restored:
            self.assertEqual(restored.execute("SELECT * FROM bookings").fetchall(), [(1,)])
        self.assertEqual(list(self.directory.iterdir()), [self.path()])
        self.assertEqual(stat.S_IMODE(self.directory.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(self.path().stat().st_mode), 0o600)

    def test_invalid_schema_and_missing_source_never_publish(self):
        with closing(sqlite3.connect(self.source)) as db:
            db.execute("DROP TABLE rates")
        with self.assertRaises(ValueError):
            self.save()
        self.source.unlink()
        with self.assertRaises(FileNotFoundError):
            self.save()
        self.assertFalse(self.source.exists())
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_failed_restore_preserves_previous_snapshot_and_live_file(self):
        self.save()
        self.path().rename(self.path(40))
        original = self.source.read_bytes()
        with patch.object(task.shutil, "copyfile", side_effect=lambda _, dst: dst.write_bytes(b"bad")):
            with self.assertRaises(sqlite3.DatabaseError):
                self.save()
        self.assertEqual(self.source.read_bytes(), original)
        self.assertEqual(list(self.directory.iterdir()), [self.path(40)])
        task.verify(self.path(40))

    def test_retention_uses_utc_dates_and_ignores_unrelated_files(self):
        self.save()
        for age in (29, 30, 35, -1):
            shutil.copy(self.path(), self.path(age))
        unrelated = self.directory / "other.sqlite"
        unrelated.touch()
        self.save()
        self.assertCountEqual(self.directory.iterdir(), [self.path(), self.path(29), self.path(-1), unrelated])

    def test_preserves_second_verified_copy_after_gap_even_if_newer_copy_is_corrupt(self):
        self.save()
        for age in (40, 41, 42):
            shutil.copy(self.path(), self.path(age))
        self.path(40).write_bytes(b"bad")
        self.save()
        self.assertTrue(self.path(41).is_file())
        self.assertFalse(self.path(42).exists())

    def test_symlinks_and_unsafe_permissions_fail_closed(self):
        original = self.source.read_bytes()
        linked = self.root / "link.sqlite"
        linked.symlink_to(self.source)
        with self.assertRaises(PermissionError):
            task.backup(linked, self.directory, self.today)
        self.directory.symlink_to(self.root)
        with self.assertRaises(PermissionError):
            self.save()
        self.directory.unlink()
        self.directory.mkdir()
        self.directory.chmod(0o755)
        with self.assertRaises(PermissionError):
            self.save()
        self.directory.chmod(0o700)
        for link in (Path(str(self.source) + "-wal"), self.path()):
            link.symlink_to(self.source)
            with self.assertRaises(PermissionError):
                self.save()
            link.unlink()
        self.assertEqual(self.source.read_bytes(), original)
        self.save()
        self.path().chmod(0o644)
        with self.assertRaises(PermissionError):
            self.save()

    def test_busy_directory_refuses_concurrent_run(self):
        self.directory.mkdir(mode=0o700)
        fd = os.open(self.directory, os.O_RDONLY | os.O_DIRECTORY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with self.assertRaises(BlockingIOError):
                self.save()
            self.assertEqual(list(self.directory.iterdir()), [])
        finally:
            os.close(fd)

    def test_space_and_timeout_fail_without_partial_publication(self):
        with patch.object(task.shutil, "disk_usage") as usage:
            usage.return_value.free = task.RESERVE
            with self.assertRaises(OSError):
                self.save()
        with patch.object(task.time, "monotonic", side_effect=[0, 100]):
            with self.assertRaises(TimeoutError):
                self.save()
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_cli_sanitizes_errors_and_reports_success(self):
        args = [sys.executable, "-B", task.__file__, "--source", self.source, "--directory", self.directory]
        success = subprocess.run(args, text=True, capture_output=True, timeout=10, check=True)
        self.assertIn("integrity=ok restore=ok", success.stdout)
        next(self.directory.glob("*.sqlite")).write_bytes(b"private-synthetic-value")
        failure = subprocess.run(args, text=True, capture_output=True, timeout=10)
        self.assertEqual(failure.returncode, 1)
        self.assertEqual(failure.stderr.strip(), "cloudstay backup failed (DatabaseError)")
        self.assertEqual(failure.stdout, "")


if __name__ == "__main__":
    unittest.main()
