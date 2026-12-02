"""Briefs the job writes itself, with no model: "First look" and "Quiet night". Pure. Requirements 7.5, 9.6 and 9.7."""
from . import snapshot as snap

LISTED_STATES = ("Possessed", "Dead", "Haunted")
QUIET_LINE = "The graves are as you left them."
MAX_PARTS = 20
MAX_PACKAGES = 100

# The signals behind each State, in the order they are cited. Only available signals are cited.
# Signals a State is decided from. When one could not be read, the State says less than it seems to.
STATE_SIGNALS = ("lastPublish", "deprecated", "advisories", "maintainerChange", "provenanceRegression", "newInstallScript", "publisherChange", "newDependency")

POSSESSION_SIGNALS = {
    "maintainer-change": "maintainerChange",
    "provenance-regression": "provenanceRegression",
    "new-install-script": "newInstallScript",
    "new-dependency-risk": "newDependency",
    "publisher-token": "publisherChange",
}


def _cite(package, name):
    signal = (package.get("signals") or {}).get(name)
    if isinstance(signal, dict) and signal.get("available") is True and signal.get("source") and signal.get("fetchedAt"):
        return {"signal": name, "source": str(signal["source"])[:500], "fetchedAt": str(signal["fetchedAt"])[:40]}
    return None


def state_proof(package):
    """The available signals behind the package's State, with their source and time."""
    state = package.get("state")
    names = []
    if state == "Possessed":
        flags = snap.signal_flags(package)
        names = [signal for flag, signal in POSSESSION_SIGNALS.items() if flags.get(flag)]
    elif state == "Dead":
        deprecated = (package.get("signals") or {}).get("deprecated") or {}
        names = ["deprecated"] if deprecated.get("available") is True and deprecated.get("value") is True else ["lastPublish", "advisories"]
    elif state == "Haunted":
        names = ["advisories"]
    return [c for c in (_cite(package, n) for n in names) if c]


def _triage(package):
    advisories = snap.advisories_of(package) or []
    top = max([snap.SEVERITY_RANK[a["severity"]] for a in advisories], default=0)
    return (snap.STATE_RANK.get(package.get("state"), 4), -top, -snap.reach_of(package), package.get("name", ""))


def unread_signals(package):
    """Names of the State signals that Sexton could not read for this package."""
    signals = package.get("signals") or {}
    if not isinstance(signals, dict) or not any(n != snap.RECORDED_SIGNAL for n in signals):
        return [snap.NO_SIGNAL]
    return [n for n in STATE_SIGNALS if isinstance(signals.get(n), dict) and signals[n].get("available") is not True]


def _listed(p):
    item = {"name": p["name"], "version": p["version"], "versionSource": p.get("versionSource"), "state": p["state"], "reason": str(p.get("reason", ""))[:300], "proof": state_proof(p)}
    remedy = p.get("remedy") if isinstance(p.get("remedy"), dict) else None
    if remedy and isinstance(remedy.get("safeVersion"), str):
        item["safeVersion"] = remedy["safeVersion"]
        item["remedySummary"] = str(remedy.get("summary", ""))[:300]
    return item


def first_look_part(target):
    """What a Target already holds on its first night: every Possessed, Dead and Haunted package."""
    part = {"target": target["id"], "label": target.get("label", target["id"]), "kind": target.get("kind"), "status": target.get("status")}
    if target.get("status") != "ok":
        part.update(reason=str(target.get("reason", "the scan failed"))[:200], counts={s: 0 for s in LISTED_STATES}, packages=[], scanned=0)
        return part
    listed = sorted((p for p in target.get("packages", []) if p.get("state") in LISTED_STATES), key=_triage)
    part["counts"] = {s: sum(1 for p in listed if p["state"] == s) for s in LISTED_STATES}
    part["scanned"] = len(target.get("packages", []))
    unread = [p for p in target.get("packages", []) if unread_signals(p)]
    part["unreadPackages"] = len(unread)
    part["unreadSignals"] = sum(len(unread_signals(p)) for p in unread)
    part["packages"] = [_listed(p) for p in listed[:MAX_PACKAGES]]
    if len(listed) > MAX_PACKAGES:
        part["leftOut"] = len(listed) - MAX_PACKAGES
    return part


def _part_text(part):
    if part["status"] != "ok":
        return "%s could not be read on its first night (%s), so nothing is known about it yet." % (part["label"], part["reason"])
    counts = part["counts"]
    found = [("%d %s" % (counts[s], s)) for s in LISTED_STATES if counts[s]]
    unread = part.get("unreadPackages", 0)
    unread_text = " %d package(s) had signal(s) that could not be read, so their State says less than it seems." % unread if unread else ""
    if not found and unread:
        return "%s: %d package(s) scanned. None was scored Possessed, Dead or Haunted from what could be read.%s" % (part["label"], part["scanned"], unread_text)
    if not found:
        return "%s: %d package(s) scanned, none Possessed, Dead or Haunted on this first look." % (part["label"], part["scanned"])
    return "%s: %d package(s) scanned, already %s.%s" % (part["label"], part["scanned"], ", ".join(found), unread_text)


MAX_UNREADABLE = 50


def unreadable_items(changes, labels):
    """What could not be read tonight, with the reason and the time, for the Brief. No model reads these."""
    out = []
    for change in changes[:MAX_UNREADABLE]:
        signal = (change.get("signals") or [{}])[0]
        out.append(
            {
                "changeId": change["id"],
                "target": change["target"],
                "label": str(labels.get(change["target"], change["target"]))[:200],
                "package": change["package"],
                "kind": change["kind"],
                "reason": str(signal.get("reason", "it could not be read"))[:200],
                "reasonKind": change.get("reasonKind"),
                "at": str(signal.get("fetchedAt", ""))[:40],
            }
        )
    return out


def not_comparable_items(changes, labels):
    """Packages that could not be compared tonight, with the signals that could not be read. No model reads these."""
    out = []
    for change in changes[:MAX_UNREADABLE]:
        out.append(
            {
                "changeId": change["id"],
                "target": change["target"],
                "label": str(labels.get(change["target"], change["target"]))[:200],
                "package": change["package"],
                "signals": [str(s)[:40] for s in (change.get("unreadSignals") or [])[:20]],
                "nights": int(change.get("unreadNights") or 1),
                "lastReadNight": change.get("lastReadNight"),
            }
        )
    return out


def not_comparable_text(items):
    if not items:
        return ""
    names = ", ".join(i["package"] for i in items[:5]) + (" and %d more" % (len(items) - 5) if len(items) > 5 else "")
    return "%d package(s) could not be compared tonight, because some of their signals could not be read: %s. They are judged again after a full read." % (len(items), names)


def unreadable_text(items):
    parts = []
    for item in items[:5]:
        what = item["label"] if item["package"] == "*" else "%s in %s" % (item["package"], item["label"])
        parts.append("%s could not be read tonight: %s." % (what, item["reason"]))
    if len(items) > 5:
        parts.append("%d more could not be read." % (len(items) - 5))
    return " ".join(parts)


def _base(night, round_id, round_info, counts, kind, summary, kept_quiet, left_out):
    return {
        "schema": 1,
        "kind": kind,
        "night": night,
        "roundId": round_id,
        "writtenBy": "template",
        "finishedAt": round_info.get("endedAt"),
        "roundStatus": round_info.get("status"),
        "counts": dict(counts),
        "entries": [],
        "summary": summary,
        "firstLook": [],
        "keptQuiet": list(kept_quiet or []),
        "leftOut": left_out,
        "unreadable": [],
        "notComparable": [],
        "notes": [],
    }


def kept_quiet_text(kept_quiet, shown=5):
    """Plain words for the changes the owner keeps quiet. Requirement 16.7."""
    parts = ["%s is kept quiet by you until %s." % (k["change"]["package"], str(k["waiver"].get("expiresAt", ""))[:10]) for k in kept_quiet[:shown]]
    if len(kept_quiet) > shown:
        parts.append("%d more are kept quiet by you." % (len(kept_quiet) - shown))
    return " ".join(parts)


def first_look_brief(night, round_id, round_info, counts, parts, compared_labels=(), kept_quiet=None, left_out=0, unreadable=(), not_comparable=()):
    """The Brief of a Round in which at least one Target had no earlier Snapshot. It is never an all-clear."""
    lines = ["First look. This is the first round for %d target(s), so there is nothing to compare yet. Changes are reported from the next night." % len(parts)]
    lines.extend(_part_text(p) for p in parts[:MAX_PARTS])
    if compared_labels:
        lines.append("Compared with the last round, nothing that matters changed in %s." % ", ".join(compared_labels))
    if unreadable:
        lines.append(unreadable_text(unreadable))
    if not_comparable:
        lines.append(not_comparable_text(not_comparable))
    if kept_quiet:
        lines.append(kept_quiet_text(kept_quiet))
    brief = _base(night, round_id, round_info, counts, "first-look", " ".join(lines), kept_quiet, left_out)
    brief["firstLook"] = list(parts[:MAX_PARTS])
    brief["unreadable"] = list(unreadable)
    brief["notComparable"] = list(not_comparable)
    return brief


def quiet_brief(night, round_id, round_info, counts, baseline_night=None, kept_quiet=None, left_out=0, unreadable=(), not_comparable=()):
    """The Brief of a Round in which every Target was compared and nothing was material.

    It says only that nothing that matters changed. It never says a package is healthy.
    """
    packages = counts.get("packages", 0)
    targets = counts.get("targets", 0)
    unread = counts.get("unavailable", 0)
    signals = counts.get("unreadSignals", 0)
    since = " since the round of %s" % baseline_night if baseline_night else " since the last round"
    if unread:
        text = "Quiet night in what could be read. Nothing that matters changed%s in %d package(s). %d target(s) could not be read, so they say nothing either way." % (since, packages, unread)
        if signals:
            text += " %d signal(s) that could be read last time could not be read tonight." % signals
    elif signals:
        text = "Quiet night, but not a clean one. Nothing that matters changed%s in %d package(s) in %d target(s). %d signal(s) that could be read last time could not be read tonight, so they say nothing either way." % (since, packages, targets, signals)
    elif not_comparable:
        text = "Quiet night, but not a clean one. Nothing that matters changed%s in the %d package(s) that could be compared." % (since, max(0, packages - len(not_comparable)))
    else:
        text = "Quiet night. Nothing that matters changed%s in %d package(s) in %d target(s). %s" % (since, packages, targets, QUIET_LINE)
    if unreadable:
        text += " " + unreadable_text(unreadable)
    if not_comparable:
        text += " " + not_comparable_text(not_comparable)
    if kept_quiet:
        text += " " + kept_quiet_text(kept_quiet)
    brief = _base(night, round_id, round_info, counts, "quiet", text, kept_quiet, left_out)
    brief["unreadable"] = list(unreadable)
    brief["notComparable"] = list(not_comparable)
    return brief
