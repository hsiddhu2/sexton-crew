"""When is a Round due. Pure. Requirements 5.2, 5.9, 13.2."""
from collections import namedtuple
from zoneinfo import ZoneInfo

GRACE_MINUTES = 5
COMPLETE = ("complete", "late-complete")

Decision = namedtuple("Decision", "due trigger night late_minutes")


def local_night(now, tz_name):
    return now.astimezone(ZoneInfo(tz_name)).date().isoformat()


def due(now, tz_name, hour, rounds, lock_held, request_marker):
    """Decide whether to start a Round.

    now is an aware datetime. rounds is a list of {"night", "trigger", "status"}.
    A request marker makes the Round due and manual. Otherwise it is due when the local time is at or after the hour,
    no complete scheduled Round exists for the Night, and the lock is free.
    """
    local = now.astimezone(ZoneInfo(tz_name))
    night = local.date().isoformat()
    if request_marker:
        return Decision(True, "manual", night, 0)
    if local.hour < hour or lock_held:
        return Decision(False, None, night, 0)
    for item in rounds:
        if item.get("night") == night and item.get("trigger") != "manual" and item.get("status") in COMPLETE:
            return Decision(False, None, night, 0)
    minutes = (local.hour - hour) * 60 + local.minute
    return Decision(True, "scheduled", night, minutes if minutes > GRACE_MINUTES else 0)
