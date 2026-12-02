"""Snapshot shape, encode and decode. Pure. Requirements 6.1, 6.7 and 14.5."""
import hashlib
import json

SCHEMA = 1
STATES = ("Possessed", "Dead", "Haunted", "Restless", "Alive")
STATE_RANK = {name: index for index, name in enumerate(STATES)}
VERSION_SOURCES = ("declared", "lock", "cache", "registry-today", "recorded")
ROUND_STATUSES = ("complete", "partial", "failed", "late-complete")
TARGET_STATUSES = ("ok", "unavailable")
TARGET_KINDS = ("repository", "workspace")
COMPLETE_STATUSES = ("complete", "late-complete")
SEVERITY_RANK = {"Critical": 5, "High": 4, "Moderate": 3, "Low": 2, "Unknown": 1}

# Flags read from Sexton's signals. The first five are the ones that make Sexton call a package Possessed.
POSSESSING_FLAGS = ("maintainer-change", "provenance-regression", "new-install-script", "new-dependency-risk", "publisher-token")
FLAGS = POSSESSING_FLAGS + ("publisher-change",)


# The one signal each flag rests on. A Possessed change on a readable flag signal stays comparable when another
# signal could not be read. Every other signal of the package is "unrelated" to that flag (Requirement 7.8).
FLAG_SIGNAL = {
    "maintainer-change": "maintainerChange",
    "provenance-regression": "provenanceRegression",
    "new-install-script": "newInstallScript",
    "new-dependency-risk": "newDependency",
    "publisher-token": "publisherChange",
    "publisher-change": "publisherChange",
}
UNREAD_NIGHTS_REPORTED = 3


class SnapshotError(ValueError):
    """The snapshot text or shape is not valid."""


def round_key(round_id):
    """Order round ids by night, then by the number after it, so round 10 follows round 9."""
    text = str(round_id)
    number = text[11:]
    return (text[:10], int(number) if number.isdigit() else 0)


def install_versions(package):
    """Versions that gained an install script, from the newInstallScript signal. Empty when unavailable."""
    value = _available(package, "newInstallScript")
    if not isinstance(value, list):
        return set()
    return {str(item.get("version")) for item in value if isinstance(item, dict)}


def is_available(package, name):
    signal = (package.get("signals") or {}).get(name)
    return isinstance(signal, dict) and signal.get("available") is True


def _available(package, name):
    signal = (package.get("signals") or {}).get(name)
    if isinstance(signal, dict) and signal.get("available") is True:
        return signal.get("value")
    return None


def signal_flags(package):
    """Booleans for the signals that matter. An unavailable signal is False here and is never read as healthy elsewhere."""
    maintainer = _available(package, "maintainerChange")
    regression = _available(package, "provenanceRegression")
    install = _available(package, "newInstallScript")
    publisher = _available(package, "publisherChange")
    dependency = _available(package, "newDependency")
    changed = isinstance(publisher, dict) and publisher.get("status") == "changed"
    token = (
        changed
        and (publisher.get("earlier") or {}).get("method") == "trusted-publisher"
        and (publisher.get("installed") or {}).get("method") == "token"
    )
    risky_dependency = isinstance(dependency, dict) and dependency.get("status") == "compared" and any(
        isinstance(item, dict) and (item.get("installScript") is True or item.get("fresh") is True)
        for item in dependency.get("added") or []
    )
    return {
        "maintainer-change": isinstance(maintainer, dict)
        and maintainer.get("status") == "history-sufficient"
        and any(isinstance(e, dict) and e.get("recent") is True for e in maintainer.get("events") or []),
        "provenance-regression": isinstance(regression, dict) and regression.get("status") == "regression",
        "new-install-script": isinstance(install, list) and len(install) > 0,
        "new-dependency-risk": bool(risky_dependency),
        "publisher-token": bool(token),
        "publisher-change": bool(changed),
    }


def advisories_of(package):
    """The advisory list, or None when the advisory signal was unavailable."""
    value = _available(package, "advisories")
    if not isinstance(value, list):
        return None
    out = []
    for item in value:
        if isinstance(item, dict) and isinstance(item.get("id"), str):
            severity = item.get("severity") if item.get("severity") in SEVERITY_RANK else "Unknown"
            out.append({"id": item["id"], "severity": severity, "summary": str(item.get("summary", ""))[:300]})
    return sorted(out, key=lambda a: a["id"])


def reach_of(package):
    value = _available(package, "transitiveReach")
    if isinstance(value, dict) and isinstance(value.get("reach"), int):
        return value["reach"]
    return 0


# A replay's recorded timeline segment. Only a replay builds it. A live scan never carries it (Requirement 12.11).
RECORDED_SIGNAL = "recordedHistory"
# The name listed for a package whose scan returned no signal at all.
NO_SIGNAL = "every signal"


def unread_signals(package):
    """Names of the package's signals that could not be read. Sexton does not say which signals decided a State, so
    every signal it returned for the package counts (Requirement 7.8)."""
    signals = package.get("signals") or {}
    if not isinstance(signals, dict) or not any(n != RECORDED_SIGNAL for n in signals):
        # A package with no signal at all was not read. It never counts as a full read.
        return [NO_SIGNAL]
    return sorted(n for n, v in signals.items() if n != RECORDED_SIGNAL and (not isinstance(v, dict) or v.get("available") is not True))


def read_view(package):
    """The package as last fully read: its State, reason and signals from `lastRead` when a Round recorded one."""
    last = package.get("lastRead")
    if isinstance(last, dict):
        return dict(package, state=last["state"], reason=last.get("reason", ""), signals=last.get("signals") or {})
    return package


def carry_last_read(package, previous, night):
    """Add `lastRead` and `unreadNights` to a package of a real Round.

    lastRead is the State, reason and signals of the last night every signal was read, with that night. When tonight
    is not fully read, it is carried over from the earlier Snapshot. unreadNights counts nights in a row with a signal
    that could not be read.
    """
    unread = unread_signals(package)
    if not unread:
        package["lastRead"] = {"night": night, "state": package["state"], "reason": package.get("reason", ""), "signals": package.get("signals") or {}}
        package["unreadNights"] = 0
        return package
    last = None
    nights = 1
    if previous is not None:
        if isinstance(previous.get("lastRead"), dict):
            last = previous["lastRead"]
        elif "lastRead" not in previous and not unread_signals(previous):
            last = {"night": None, "state": previous["state"], "reason": previous.get("reason", ""), "signals": previous.get("signals") or {}}
        prior = previous.get("unreadNights")
        nights = (prior if isinstance(prior, int) else (1 if unread_signals(previous) else 0)) + 1
    package["lastRead"] = last
    package["unreadNights"] = nights
    return package


def package_from_sexton(raw, version_source, extra=None):
    """Build a Snapshot package from one entry of Sexton's report.packages. Signals keep their source and time."""
    signals = raw.get("signals", {})
    if isinstance(signals, dict) and RECORDED_SIGNAL in signals:
        signals = {k: v for k, v in signals.items() if k != RECORDED_SIGNAL}
    package = {
        "name": raw["name"],
        "version": raw["installedVersion"],
        "versionSource": version_source,
        "state": raw["state"],
        "reason": raw.get("stateReason", ""),
        "signals": signals,
    }
    if extra:
        package.update(extra)
    return package


def validate(snapshot):
    """Raise SnapshotError when the shape is wrong. Return the snapshot."""
    if not isinstance(snapshot, dict) or snapshot.get("schema") != SCHEMA:
        raise SnapshotError("not a schema 1 snapshot")
    night = snapshot.get("night")
    if not isinstance(night, str) or len(night) != 10:
        raise SnapshotError("night is missing")
    info = snapshot.get("round")
    if not isinstance(info, dict) or info.get("status") not in ROUND_STATUSES:
        raise SnapshotError("round status is missing or unknown")
    targets = snapshot.get("targets")
    if not isinstance(targets, list):
        raise SnapshotError("targets is not a list")
    seen_targets = set()
    for target in targets:
        if not isinstance(target, dict) or not isinstance(target.get("id"), str):
            raise SnapshotError("a target has no id")
        if target["id"] in seen_targets:
            raise SnapshotError("duplicate target id")
        seen_targets.add(target["id"])
        if target.get("kind") not in TARGET_KINDS or target.get("status") not in TARGET_STATUSES:
            raise SnapshotError("a target has an unknown kind or status")
        packages = target.get("packages")
        if not isinstance(packages, list):
            raise SnapshotError("a target has no package list")
        names = set()
        for package in packages:
            if not isinstance(package, dict) or not isinstance(package.get("name"), str):
                raise SnapshotError("a package has no name")
            if package["name"] in names:
                raise SnapshotError("duplicate package name in one target")
            names.add(package["name"])
            if package.get("versionSource") not in VERSION_SOURCES:
                raise SnapshotError("a package has an unknown version source")
            if package.get("state") not in STATE_RANK:
                raise SnapshotError("a package has an unknown state")
            if not isinstance(package.get("version"), str):
                raise SnapshotError("a package has no version")
            if not isinstance(package.get("signals"), dict):
                raise SnapshotError("a package has no signals")
    if info["status"] in COMPLETE_STATUSES and any(t["status"] != "ok" for t in targets):
        raise SnapshotError("a complete round cannot hold an unavailable target")
    return snapshot


def encode(snapshot):
    """Canonical text: sorted keys, no spaces, one trailing newline."""
    validate(snapshot)
    return json.dumps(snapshot, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"


def decode(text):
    try:
        snapshot = json.loads(text)
    except ValueError as error:
        raise SnapshotError("snapshot is not JSON") from error
    return validate(snapshot)


def digest(snapshot):
    return hashlib.sha256(encode(snapshot).encode("utf-8")).hexdigest()
