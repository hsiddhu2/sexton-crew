"""One Round at a time. Requirement 5.4."""
import json
import os
import time

STALE_SECONDS = 40 * 60
TAKEOVER_STALE_SECONDS = 60


class Lock:
    def __init__(self, path, token):
        self.path = path
        self.token = token

    def release(self):
        try:
            with open(self.path, encoding="utf-8") as handle:
                held = json.load(handle)
        except (OSError, ValueError):
            return
        if held.get("token") == self.token:
            try:
                os.remove(self.path)
            except FileNotFoundError:
                pass


def _file_age(path):
    try:
        return time.time() - os.path.getmtime(path)
    except OSError:
        return 0.0


def is_held(path, now):
    """True when a live lock exists. A lock older than 40 minutes is stale and counts as free.

    A lock file that cannot be read (empty, half written) is judged by the age of the file.
    """
    try:
        with open(path, encoding="utf-8") as handle:
            held = json.load(handle)
        return now - float(held.get("startedAt", 0)) < STALE_SECONDS
    except FileNotFoundError:
        return False
    except (OSError, ValueError, TypeError):
        return _file_age(path) < STALE_SECONDS


def _create(path, now, token):
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        return None
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump({"startedAt": now, "token": token}, handle)
    return Lock(path, token)


def acquire(path, now, token):
    """Create the lock file with the exclusive flag. Return a Lock, or None when another Round holds it.

    A stale lock is taken over while holding a second exclusive file, and the staleness is checked again inside it,
    so two starters never both take over the same stale lock.
    """
    os.makedirs(os.path.dirname(path), exist_ok=True)
    got = _create(path, now, token)
    if got or is_held(path, now):
        return got
    gate = path + ".takeover"
    try:
        fd = os.open(gate, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        if _file_age(gate) > TAKEOVER_STALE_SECONDS:
            try:
                os.remove(gate)
            except FileNotFoundError:
                pass
        return None
    os.close(fd)
    try:
        if is_held(path, now):
            return None
        try:
            os.remove(path)
        except FileNotFoundError:
            pass
        return _create(path, now, token)
    finally:
        try:
            os.remove(gate)
        except FileNotFoundError:
            pass
