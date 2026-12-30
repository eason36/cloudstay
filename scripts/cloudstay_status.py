"""Publish only coarse Cloudstay health states. Run every two minutes as root."""
import json
import os
import signal
import stat
import subprocess
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

LOGS = Path("/var/lib/cloudstay/access-logs")
PRIVATE_STATE = Path("/var/lib/private/cloudstay")
BACKUPS = Path("/var/backups/cloudstay")
OUTPUT = Path("/run/cloudstay-status")
TAIL = 1024 * 1024
DAILY_LIMIT = 16 * TAIL


def systemctl(*args):
    # is-active also returns a useful state on exit code 3.
    result = subprocess.run(
        ["/usr/bin/systemctl", *args], stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=3,
    )
    if result.returncode and not (args[0] == "is-active" and result.returncode == 3):
        raise OSError
    return result.stdout.strip()


def service_status():
    state = systemctl("is-active", "cloudstay.service")
    if state == "active":
        return "ok"
    if state in ("inactive", "failed"):
        return "critical"
    if state in ("activating", "deactivating", "reloading", "maintenance"):
        return "warning"
    return "unknown"


def backup_status(now, directory):
    output = systemctl("show", "cloudstay-backup.service", "--property=LoadState,ActiveState,Result")
    unit = dict(line.split("=", 1) for line in output.splitlines())
    if unit.get("LoadState") != "loaded" or not unit.get("Result"):
        return "unknown"
    if unit["Result"] != "success" or unit.get("ActiveState") == "failed":
        return "critical"
    if not directory.exists():
        return "critical"
    info = directory.lstat()
    if (directory.resolve() != directory or info.st_uid != os.geteuid()
            or info.st_mode != (stat.S_IFDIR | 0o700)):
        return "critical"
    # Successful oneshots normally return to inactive. Only evaluate published files.
    for offset in range(3):
        day = now.date() - timedelta(days=offset)
        try:
            info = (directory / f"cloudstay-{day}.sqlite").lstat()
        except FileNotFoundError:
            continue
        if (info.st_mode != (stat.S_IFREG | 0o600) or info.st_nlink != 1
                or info.st_uid != os.geteuid() or info.st_size < 512):
            return "critical"
        age = now.timestamp() - info.st_mtime
        if age < -300 or age > 48 * 3600:
            return "critical"
        return "warning" if age > 26 * 3600 else "ok"
    return "critical"


def traffic_status(now, directory):
    start = now - timedelta(minutes=5)
    requests = errors = limited = denied = 0
    incomplete = False
    # The DynamicUser unit may have its state under /var/lib/private.
    if directory == LOGS and directory.parent.resolve() == PRIVATE_STATE:
        directory = PRIVATE_STATE / directory.name
    if directory.resolve() != directory:
        return "unknown"
    folder = os.open(directory, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
    try:
        for day in {start.date(), now.date()}:
            name = f"cloudstay-access-{day}.jsonl"
            try:
                fd = os.open(name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=folder)
            except FileNotFoundError:
                # The writer creates a daily file only on the first request.
                continue
            with os.fdopen(fd, "rb") as stream:
                info = os.fstat(fd)
                if info.st_mode != (stat.S_IFREG | 0o600) or info.st_nlink != 1:
                    return "unknown"
                if day == now.date() and info.st_size >= DAILY_LIMIT - 256:
                    incomplete = True
                if info.st_size > TAIL:
                    stream.seek(info.st_size - TAIL)
                    stream.readline(1024)  # Discard a possible partial first line.
                for _ in range(8192):
                    if stream.tell() >= info.st_size:
                        break
                    line = stream.readline(1024)
                    if not line.endswith(b"\n"):
                        incomplete = True
                        break
                    try:
                        record = json.loads(line)
                        stamp = datetime.fromisoformat(record["time"])
                        status, route = record["status"], record["route"]
                        if status is not None and (type(status) is not int or not 100 <= status <= 599):
                            raise ValueError
                        # This endpoint deliberately emits 503 while any alert is active.
                        if route == "/_cloudstay/ops" or not start < stamp <= now:
                            continue
                    except (ValueError, TypeError, KeyError, RecursionError):
                        incomplete = True
                        continue
                    requests += 1
                    errors += status is not None and status >= 500
                    limited += status == 429
                    denied += route == "/api/admin" and status in (401, 403, 429)
                else:
                    incomplete = True
    finally:
        os.close(folder)
    if requests >= 5000 or errors >= 5 or limited >= 50 or denied >= 12:
        return "critical"
    if incomplete or requests >= 1000 or errors >= 2 or limited >= 10 or denied >= 5:
        return "warning"
    return "ok"


def measure(check, *args):
    try:
        return check(*args)
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired):
        return "unknown"


def collect(now):
    return {
        "at": int(now.timestamp()),
        "backup": measure(backup_status, now, BACKUPS),
        "traffic": measure(traffic_status, now, LOGS),
        "service": measure(service_status),
    }


def publish(directory, state):
    info = directory.lstat()
    if (directory.resolve() != directory or info.st_uid != os.geteuid()
            or info.st_mode != (stat.S_IFDIR | 0o755)):
        raise PermissionError
    with tempfile.NamedTemporaryFile(dir=directory, mode="w", delete=False) as output:
        path = Path(output.name)
        try:
            json.dump(state, output, separators=(",", ":"))
            output.flush()
            os.fchmod(output.fileno(), 0o644)
            os.replace(path, directory / "state.json")
        finally:
            path.unlink(missing_ok=True)


def main():
    if os.geteuid() != 0:
        return 1
    signal.alarm(20)
    try:
        publish(OUTPUT, collect(datetime.now(UTC)))
    except OSError:
        return 1
    finally:
        signal.alarm(0)
    return 0


if __name__ == "__main__":
    sys.exit(main())
