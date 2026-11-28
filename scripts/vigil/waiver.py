"""Waivers. Pure. Requirements 16.1 to 16.4."""
from datetime import datetime, timedelta, timezone

MAX_REASON = 300
MAX_DAYS = 90
KNOWN_KINDS = (
    "new-package", "removed-package", "version-changed", "state-changed", "advisory-added", "maintainer-change",
    "provenance-regression", "new-install-script", "new-dependency-risk", "publisher-token", "publisher-change",
    "signal-unavailable", "target-unavailable", "package-unavailable",
)


def parse_time(text):
    """Parse an ISO 8601 time to an aware UTC datetime. Raise ValueError when it cannot be read."""
    if not isinstance(text, str):
        raise ValueError("not a time")
    value = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def is_active(waiver, now):
    """A Waiver holds while now is before its expiry. At the expiry it is over."""
    try:
        return now < parse_time(waiver["expiresAt"])
    except (KeyError, ValueError, TypeError):
        return False


def matches(waiver, change):
    """A Waiver matches only the package, Target and Change kind it was given for."""
    return (
        waiver.get("package") == change["package"]
        and waiver.get("target") == change["target"]
        and waiver.get("kind") == change["kind"]
    )


def validate_waiver(candidate, now):
    """Return a list of problems. An empty list means the Waiver may be stored."""
    problems = []
    if not isinstance(candidate, dict):
        return ["The waiver must be an object."]
    for key in ("package", "target", "kind"):
        if not isinstance(candidate.get(key), str) or not candidate[key]:
            problems.append("The waiver needs a %s." % key)
    if isinstance(candidate.get("kind"), str) and candidate["kind"] and candidate["kind"] not in KNOWN_KINDS:
        problems.append("The kind is not a known kind of change.")
    reason = candidate.get("reason")
    if not isinstance(reason, str) or not 1 <= len(reason.strip()) <= MAX_REASON or len(reason) > MAX_REASON:
        problems.append("The reason must be 1 to %d characters." % MAX_REASON)
    try:
        expires = parse_time(candidate.get("expiresAt"))
    except (ValueError, TypeError):
        problems.append("The expiry must be a date and time.")
    else:
        if not expires > now:
            problems.append("The expiry must be in the future.")
        elif expires > now + timedelta(days=MAX_DAYS):
            problems.append("The expiry must be at most %d days away." % MAX_DAYS)
    return problems
