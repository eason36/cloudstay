"""Back up Cloudstay once per UTC day and verify an isolated restore (Python 3.12)."""
import argparse
import fcntl
import os
import shutil
import signal
import sqlite3
import stat
import sys
import tempfile
import time
from contextlib import closing
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

SOURCE = Path("/var/lib/cloudstay/bookings.sqlite")
PRIVATE_STATE = Path("/var/lib/private/cloudstay")
DIRECTORY = Path("/var/backups/cloudstay")
TABLES = {"bookings", "booking_requests", "rates", "blocks", "inquiries"}
RESERVE = 64 * 1024 * 1024


def check_file(path, private=False):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise PermissionError
    if private and (info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o600):
        raise PermissionError
    return info.st_size


def check_space(directory, size):
    if shutil.disk_usage(directory).free < RESERVE + size:
        raise OSError("insufficient space")


def snapshot(source, target):
    check_file(source)
    for suffix in ("-wal", "-shm", "-journal"):
        sidecar = Path(str(source) + suffix)
        if os.path.lexists(sidecar):
            check_file(sidecar)
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=3)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        pages = db.execute("PRAGMA page_count").fetchone()[0]
        page_size = db.execute("PRAGMA page_size").fetchone()[0]
        check_space(target.parent, 2 * pages * page_size)
        target.touch(mode=0o600, exist_ok=False)
        deadline = time.monotonic() + 90

        def progress(status, remaining, total):
            # sqlite3_backup retries BUSY indefinitely without a progress hook.
            if time.monotonic() >= deadline:
                raise TimeoutError
            if status == sqlite3.SQLITE_OK:
                check_space(target.parent, (remaining + total) * page_size)

        with closing(sqlite3.connect(target, timeout=3)) as copy:
            db.backup(copy, pages=128, sleep=0.1, progress=progress)
            # Make the result portable without a WAL or shared-memory sidecar.
            copy.execute("PRAGMA journal_mode=DELETE").fetchone()


def verify(path):
    check_file(path, private=True)
    # Only finalized snapshots are immutable. The live database may have WAL data.
    uri = path.as_uri() + "?mode=ro&immutable=1"
    with closing(sqlite3.connect(uri, uri=True, timeout=3)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("integrity check failed")
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
        if not TABLES <= tables:
            raise ValueError("incomplete schema")


def prune(directory, today):
    # Today's verified copy and at least one other verified day survive even
    # after a long outage. Ignore future dates and files outside our namespace.
    previous = False
    for path in sorted(directory.glob("cloudstay-????-??-??.sqlite"), reverse=True):
        try:
            day = date.fromisoformat(path.stem[10:])
        except ValueError:
            continue
        if day >= today or path.name != f"cloudstay-{day}.sqlite":
            continue
        check_file(path, private=True)
        if not previous:
            try:
                verify(path)
            except (ValueError, sqlite3.DatabaseError):
                continue
            previous = True
        elif day <= today - timedelta(days=30):
            path.unlink()


def state_database(source):
    # DynamicUser can make the unit's StateDirectory a systemd-owned symlink.
    # Accept only that exact parent mapping. Never follow a linked database.
    if source == SOURCE and source.parent.resolve() == PRIVATE_STATE:
        source = PRIVATE_STATE / source.name
    return source


def backup(source, directory, today):
    source, directory = source.absolute(), directory.absolute()
    if (source == SOURCE or directory == DIRECTORY) and os.geteuid() != 0:
        raise PermissionError
    source = state_database(source)
    if source.resolve() != source or directory.resolve() != directory or source.is_relative_to(directory):
        raise PermissionError
    directory.mkdir(mode=0o700, exist_ok=True)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        if info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise PermissionError
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        final = directory / f"cloudstay-{today}.sqlite"
        existing = os.path.lexists(final)
        with tempfile.TemporaryDirectory(dir=directory) as tmp:
            candidate = final if existing else Path(tmp) / "snapshot.sqlite"
            if not existing:
                snapshot(source, candidate)
            verify(candidate)
            check_space(directory, candidate.stat().st_size)
            restored = Path(tmp) / "restored.sqlite"
            restored.touch(mode=0o600, exist_ok=False)
            shutil.copyfile(candidate, restored)
            verify(restored)
            if not existing:
                with candidate.open("rb") as stream:
                    os.fsync(stream.fileno())
                candidate.rename(final)
                os.fsync(fd)
        prune(directory, today)
        os.fsync(fd)
        return "existing" if existing else "created"
    finally:
        os.close(fd)


def timeout(*_):
    raise TimeoutError


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--directory", type=Path, default=DIRECTORY)
    args = parser.parse_args()
    os.umask(0o077)
    signal.signal(signal.SIGALRM, timeout)
    signal.alarm(120)
    today = datetime.now(UTC).date()
    try:
        result = backup(args.source, args.directory, today)
    except Exception as error:
        print(f"cloudstay backup failed ({type(error).__name__})", file=sys.stderr)
        return 1
    finally:
        signal.alarm(0)
    print(f"cloudstay {today} backup={result} integrity=ok restore=ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
