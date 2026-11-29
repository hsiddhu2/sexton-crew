"""When is a Round due. Pure. Requirements 5.2, 5.9, 13.2."""
from collections import namedtuple
from datetime import datetime
from zoneinfo import ZoneInfo

GRACE_MINUTES = 5
COMPLETE = ("complete", "late-complete")

def local_night(now, tz_name):
    return now.astimezone(ZoneInfo(tz_name)).date().isoformat()


MAX_ATTEMPTS = 3
SCHEDULED = ("scheduled", "retry")

Decision = namedtuple("Decision", "due trigger night late_minutes attempt closed", defaults=(1, False))


def settled(item):
    """A scheduled attempt settles its night when it read every Target."""
    if item.get("status") in COMPLETE:
        return True
    return item.get("status") == "partial" and item.get("unreadable", 0) == 0


def attempts(rounds, night):
    return [r for r in rounds if r.get("night") == night and r.get("trigger") in SCHEDULED]


def due(now, tz_name, hour, rounds, lock_held, request_marker):
    """Decide whether to start a Round.

    now is an aware datetime. rounds is a list of {"night", "trigger", "status", "unreadable", "startedAt"}.
    A request marker makes the Round due and manual, at any time. Otherwise it is due when the local time is at or
    after the hour, the lock is free and no scheduled attempt has read every Target of the night. A night whose
    attempt failed or left a Target unread is tried again at most 2 more times, each on a later hour than the last.
    After 3 attempts the night is closed and nothing more runs until the next night.
    """
    local = now.astimezone(ZoneInfo(tz_name))
    night = local.date().isoformat()
    if request_marker:
        return Decision(True, "manual", night, 0)
    if local.hour < hour or lock_held:
        return Decision(False, None, night, 0)
    tried = attempts(rounds, night)
    if any(settled(r) for r in tried):
        return Decision(False, None, night, 0)
    if len(tried) >= MAX_ATTEMPTS:
        return Decision(False, None, night, 0, len(tried), True)
    if tried:
        last = max((r.get("startedAt") or "" for r in tried))
        if last and _local_hour_key(last, tz_name) >= (local.date().isoformat(), local.hour):
            return Decision(False, None, night, 0, len(tried))
        return Decision(True, "retry", night, 0, len(tried) + 1)
    minutes = (local.hour - hour) * 60 + local.minute
    return Decision(True, "scheduled", night, minutes if minutes > GRACE_MINUTES else 0, 1)


def _local_hour_key(iso_text, tz_name):
    at = datetime.fromisoformat(str(iso_text).replace("Z", "+00:00")).astimezone(ZoneInfo(tz_name))
    return (at.date().isoformat(), at.hour)
