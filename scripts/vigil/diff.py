"""Compare two Snapshots. Pure and deterministic. Requirements 6.1 to 6.5."""
import hashlib
import json

from . import snapshot as snap

# Which of Sexton's signals back each kind of Change. The Judge may cite only these.
KIND_SIGNALS = {
    "new-package": ("lastPublish", "provenance"),
    "removed-package": ("lastPublish",),
    "version-changed": ("lastPublish", "publisherChange", "provenance", snap.RECORDED_SIGNAL),
    "state-changed": ("lastPublish", "deprecated", "advisories", "maintainerChange", "newInstallScript", snap.RECORDED_SIGNAL),
    "advisory-added": ("advisories",),
    "maintainer-change": ("maintainerChange",),
    "provenance-regression": ("provenanceRegression", "provenance"),
    "new-install-script": ("newInstallScript", "hasInstallScript"),
    "new-dependency-risk": ("newDependency",),
    "publisher-token": ("publisherChange",),
    "publisher-change": ("publisherChange",),
}
MAX_VALUE_CHARS = 2000
# Signals that a Change can rest on. When one was readable and is not any more, that is a Change of its own.
WATCHED_SIGNALS = ("advisories", "deprecated", "maintainerChange", "newDependency", "newInstallScript", "provenanceRegression", "publisherChange")


def change_id(target, package, kind, frm, to):
    text = "|".join([target, package, kind, "" if frm is None else str(frm), "" if to is None else str(to)])
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _signals_for(package, kind, names=None):
    out = []
    signals = package.get("signals") or {}
    for name in (names if names is not None else KIND_SIGNALS.get(kind, ())):
        raw = signals.get(name)
        if not isinstance(raw, dict) or "source" not in raw or "fetchedAt" not in raw:
            continue
        entry = {"name": name, "source": raw["source"], "fetchedAt": raw["fetchedAt"], "available": raw.get("available") is True}
        if "reason" in raw:
            entry["reason"] = str(raw["reason"])[:200]
        text = json.dumps(raw.get("value"), sort_keys=True, separators=(",", ":"))
        if len(text) <= MAX_VALUE_CHARS:
            entry["value"] = raw.get("value")
        else:
            entry["valueOmitted"] = True
        out.append(entry)
    return out


def _make(target, package, kind, frm, to, *, severity=None, names=None):
    source = package
    possessing = kind in snap.POSSESSING_FLAGS
    advisories = snap.advisories_of(source) or []
    top = max([snap.SEVERITY_RANK[a["severity"]] for a in advisories], default=0)
    return {
        "id": change_id(target["id"], package["name"], kind, frm, to),
        "target": target["id"],
        "targetLabel": target.get("label", target["id"]),
        "targetKind": target["kind"],
        "package": package["name"],
        "kind": kind,
        "from": frm,
        "to": to,
        "state": source["state"],
        "possessing": possessing,
        "severity": severity,
        "triage": {"severity": top, "reach": snap.reach_of(source)},
        "signals": _signals_for(source, kind, names),
        "remedy": source.get("remedy"),
    }


def _target_unavailable_change(old_target, new_target, scan_time):
    frm, to = "ok", "unavailable"
    return {
        "id": change_id(new_target["id"], "*", "target-unavailable", frm, to),
        "target": new_target["id"],
        "targetLabel": new_target.get("label", new_target["id"]),
        "targetKind": new_target["kind"],
        "package": "*",
        "kind": "target-unavailable",
        "from": frm,
        "to": to,
        "reasonKind": new_target.get("reasonKind"),
        "state": "Dead",
        "possessing": False,
        "severity": None,
        "triage": {"severity": 0, "reach": 0},
        "signals": [
            {
                "name": "scan",
                "source": "scan of " + new_target["id"],
                "fetchedAt": scan_time,
                "available": False,
                "reason": str(new_target.get("reason", "the scan failed"))[:200],
            }
        ],
    }


def _package_unavailable(target, before, scan_time):
    """A package that was scanned before and could not be looked up tonight. It is not a removal."""
    change = _make(target, before, "package-unavailable", before["version"], "unavailable")
    change["signals"] = [
        {"name": "lookup", "source": "version lookup for " + before["name"], "fetchedAt": scan_time, "available": False, "reason": "no version could be found tonight"}
    ]
    return change


def diff_target(old_target, new_target, scan_time=""):
    """Changes for one Target. No baseline, or an unavailable side, gives no package Changes."""
    if old_target is None or old_target.get("status") != "ok":
        return []
    if new_target.get("status") != "ok":
        return [_target_unavailable_change(old_target, new_target, scan_time)]
    old = {p["name"]: p for p in old_target["packages"]}
    new = {p["name"]: p for p in new_target["packages"]}
    unresolved = {u.get("name") for u in new_target.get("unresolved") or [] if isinstance(u, dict)}
    changes = []
    for name in sorted(set(old) | set(new)):
        before, after = old.get(name), new.get(name)
        if before is None:
            changes.append(_make(new_target, after, "new-package", None, after["version"]))
            continue
        if after is None:
            if name in unresolved:
                changes.append(_package_unavailable(new_target, before, scan_time))
            else:
                changes.append(_make(new_target, before, "removed-package", before["version"], None))
            continue
        if before["version"] != after["version"]:
            changes.append(_make(new_target, after, "version-changed", before["version"], after["version"]))
        if "lastRead" in after:
            # A real Round. Compare with the last full read, and only when tonight was fully read too (Requirement 7.8).
            changes.extend(_compare_read(new_target, snap.read_view(before), after))
            continue
        if before["state"] != after["state"]:
            changes.append(_make(new_target, after, "state-changed", before["state"], after["state"]))
        old_adv, new_adv = snap.advisories_of(before), snap.advisories_of(after)
        if old_adv is not None and new_adv is not None:
            known = {a["id"] for a in old_adv}
            for advisory in new_adv:
                if advisory["id"] not in known:
                    changes.append(_make(new_target, after, "advisory-added", None, advisory["id"], severity=advisory["severity"]))
        old_flags, new_flags = snap.signal_flags(before), snap.signal_flags(after)
        for flag in snap.FLAGS:
            if new_flags[flag] and not old_flags[flag]:
                changes.append(_make(new_target, after, flag, before["version"], after["version"]))
        if old_flags["new-install-script"] and new_flags["new-install-script"]:
            added = sorted(snap.install_versions(after) - snap.install_versions(before))
            if added:
                changes.append(_make(new_target, after, "new-install-script", ",".join(sorted(snap.install_versions(before))), ",".join(added)))
        for name in WATCHED_SIGNALS:
            if snap.is_available(before, name) and not snap.is_available(after, name):
                changes.append(_make(new_target, after, "signal-unavailable", name, "unavailable", names=(name,)))
    return sorted(changes, key=lambda c: (c["target"], c["package"], c["kind"], c["id"]))


def _not_comparable(target, before, after, unread):
    change = _make(target, after, "not-comparable", None, ",".join(unread))
    change["unreadSignals"] = list(unread)
    change["unreadNights"] = after.get("unreadNights", 1)
    change["lastReadNight"] = (after.get("lastRead") or {}).get("night")
    return change


def _compare_read(target, before, after):
    """Changes of a package between its last full read and tonight.

    When a signal could not be read tonight, or the package was never fully read, nothing but a flag that became true
    on a readable signal is compared, and one "not-comparable" Change says which signals could not be read.
    """
    unread = snap.unread_signals(after)
    never = before.get("lastRead", "x") is None or snap.unread_signals(before)
    if not unread and not never:
        return _compare_full(target, before, after)
    out = []
    old_flags, new_flags = snap.signal_flags(before), snap.signal_flags(after)
    raised = [f for f in snap.POSSESSING_FLAGS if new_flags[f] and not old_flags[f] and snap.FLAG_SIGNAL[f] not in unread and snap.is_available(before, snap.FLAG_SIGNAL[f])]
    for flag in raised:
        out.append(_make(target, after, flag, before["version"], after["version"]))
    if raised and after["state"] == "Possessed" and before["state"] != "Possessed":
        out.append(_make(target, after, "state-changed", before["state"], after["state"]))
    out.append(_not_comparable(target, before, after, unread or snap.unread_signals(before) or ["no earlier full read"]))
    return out


def _compare_full(target, before, after):
    """Both sides fully read: every kind of Change, as for any pair of packages."""
    out = []
    if before["state"] != after["state"]:
        out.append(_make(target, after, "state-changed", before["state"], after["state"]))
    old_adv, new_adv = snap.advisories_of(before), snap.advisories_of(after)
    if old_adv is not None and new_adv is not None:
        known = {a["id"] for a in old_adv}
        for advisory in new_adv:
            if advisory["id"] not in known:
                out.append(_make(target, after, "advisory-added", None, advisory["id"], severity=advisory["severity"]))
    old_flags, new_flags = snap.signal_flags(before), snap.signal_flags(after)
    for flag in snap.FLAGS:
        if new_flags[flag] and not old_flags[flag]:
            out.append(_make(target, after, flag, before["version"], after["version"]))
    if old_flags["new-install-script"] and new_flags["new-install-script"]:
        added = sorted(snap.install_versions(after) - snap.install_versions(before))
        if added:
            out.append(_make(target, after, "new-install-script", ",".join(sorted(snap.install_versions(before))), ",".join(added)))
    return out


def diff(old, new):
    """Changes between two Snapshots, Target by Target. diff(S, S) is empty."""
    old_targets = {t["id"]: t for t in old["targets"]}
    scan_time = new["round"].get("endedAt", "")
    changes = []
    for target in new["targets"]:
        changes.extend(diff_target(old_targets.get(target["id"]), target, scan_time))
    return sorted(changes, key=lambda c: (c["target"], c["package"], c["kind"], c["id"]))


def baseline_for(history, target_id, before_id):
    """The Target of the latest earlier complete Snapshot, with that Snapshot. None when there is none."""
    best = None
    for item in history:
        if snap.round_key(item["round"].get("id", "")) >= snap.round_key(before_id):
            continue
        if item["round"]["status"] not in snap.COMPLETE_STATUSES:
            continue
        for target in item["targets"]:
            if target["id"] == target_id and target["status"] == "ok":
                if best is None or snap.round_key(item["round"]["id"]) > snap.round_key(best[0]["round"]["id"]):
                    best = (item, target)
    return best


def compare(new, history):
    """Compare a new Snapshot with the history. Returns (changes, notes). Notes are plain Night log texts."""
    changes, notes = [], []
    earlier = [h["round"].get("id", "") for h in history if snap.round_key(h["round"].get("id", "")) < snap.round_key(new["round"]["id"])]
    latest_id = max(earlier, key=snap.round_key, default=None)
    scan_time = new["round"].get("endedAt", "")
    for target in new["targets"]:
        found = baseline_for(history, target["id"], new["round"]["id"])
        if found is None:
            if target["status"] == "ok":
                notes.append("%s: first look, nothing to compare." % target.get("label", target["id"]))
            continue
        item, old_target = found
        if latest_id is not None and item["round"]["id"] != latest_id:
            notes.append("%s: compared with the round of %s, because no later complete round could read it." % (target.get("label", target["id"]), item["night"]))
        changes.extend(diff_target(old_target, target, scan_time))
    return sorted(changes, key=lambda c: (c["target"], c["package"], c["kind"], c["id"])), notes
