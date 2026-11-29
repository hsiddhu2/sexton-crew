"""Replays that run. Pure. Requirement 12.

A replay file holds Sexton's recorded registry history of one package: a timeline of states and versions, and one
report. This module builds the Snapshot before the bad release and the Snapshot after it from those recorded values
only, then runs them through the same diff and gate a real Round uses. Nothing here reads a file, opens a socket or
starts a process.
"""
from datetime import datetime, timezone

from . import diff, gate
from . import snapshot as snap

LABEL = "Recorded registry history"
SLUGS = ("axios", "keyv")
# The one signal a replay adds: the recorded timeline segment itself. Only a replay may cite it.
RECORDED = snap.RECORDED_SIGNAL
REGISTRY = "https://registry.npmjs.org/"


class ReplayError(ValueError):
    """The recorded data cannot support a true before and after."""


def _time(text):
    return datetime.fromisoformat(str(text).replace("Z", "+00:00")).astimezone(timezone.utc)


def _signals_for(record, name, segment):
    """The report's signals, only when the report describes this exact version at this exact time."""
    report = record.get("report") or {}
    if report.get("generatedAt") != segment["from"]:
        return {}
    for raw in report.get("packages") or []:
        if raw.get("name") == name and raw.get("installedVersion") == segment["version"]:
            return raw.get("signals") or {}
    return {}


def registry_source(record, name):
    """The registry address of this package, as the replay's own sources list it."""
    want = REGISTRY + name
    for item in (record.get("replay") or {}).get("sources") or []:
        if isinstance(item, dict) and item.get("url") == want:
            return want
    raise ReplayError("the replay lists no registry source for " + name)


def segment_signal(segment, source):
    """A recorded timeline segment as evidence: the version, the state, Sexton's reason and the time."""
    return {
        "value": {"version": segment["version"], "state": segment["state"], "reason": str(segment.get("reason", ""))[:300]},
        "source": source,
        "fetchedAt": segment["from"],
        "available": True,
    }


def _snapshot(record, slug, name, segment, number):
    night = _time(segment["from"]).date().isoformat()
    signals = dict(_signals_for(record, name, segment))
    signals[RECORDED] = segment_signal(segment, registry_source(record, name))
    package = {
        "name": name,
        "version": segment["version"],
        "versionSource": "recorded",
        "state": segment["state"],
        "reason": segment.get("reason", ""),
        "signals": signals,
    }
    return snap.validate(
        {
            "schema": snap.SCHEMA,
            "night": night,
            "round": {"id": "%s-%d" % (night, number), "trigger": "replay", "startedAt": segment["from"], "endedAt": segment["from"], "status": "complete"},
            "targets": [{"id": "replay-" + slug, "kind": "repository", "label": "%s, %s" % (name, LABEL.lower()), "status": "ok", "packages": [package]}],
        }
    )


def _segments(record):
    timelines = record.get("timelines")
    if not isinstance(timelines, dict) or len(timelines) != 1:
        raise ReplayError("the replay holds no single package timeline")
    (name, timeline), = timelines.items()
    segments = [s for s in timeline.get("segments") or [] if isinstance(s, dict)]
    for seg in segments:
        if seg.get("state") not in snap.STATE_RANK or not isinstance(seg.get("version"), str) or not isinstance(seg.get("from"), str):
            raise ReplayError("a timeline segment has no state, version or time")
    if not segments:
        raise ReplayError("the timeline is empty")
    return name, segments


def _worse_index(segments):
    first = segments[0]
    return next((i for i, s in enumerate(segments) if i > 0 and snap.STATE_RANK[s["state"]] < snap.STATE_RANK[first["state"]]), None)


def afterwards(record):
    """What the recorded history shows after the bad segment, with the words of the matching recorded step."""
    _, segments = _segments(record)
    worse = _worse_index(segments)
    steps = (record.get("replay") or {}).get("steps") or []
    out = []
    for i in range(worse + 1 if worse is not None else len(segments), len(segments)):
        seg = segments[i]
        step = steps[i] if i < len(steps) and isinstance(steps[i], dict) else {}
        out.append({"at": seg["from"], "version": seg["version"], "state": seg["state"], "happened": str(step.get("happened", ""))[:500], "shows": str(step.get("shows", ""))[:500]})
    return out


def before_and_after(record, slug):
    """The Snapshot of the last good segment and of the first segment that is worse. Raises ReplayError if there is none."""
    name, segments = _segments(record)
    first = segments[0]
    index = _worse_index(segments)
    if index is None:
        raise ReplayError("the timeline never gets worse, so there is no attack to replay")
    worse = segments[index]
    before = _snapshot(record, slug, name, first, 1)
    after_number = 2 if _time(worse["from"]).date() == _time(first["from"]).date() else 1
    after = _snapshot(record, slug, name, worse, after_number)
    return before, after


def advisory_time(record):
    """The earliest publication time of an advisory in the recorded report, or None when the data holds none."""
    times = []
    for raw in (record.get("report") or {}).get("packages") or []:
        signal = (raw.get("signals") or {}).get("advisories") or {}
        if signal.get("available") is not True or not isinstance(signal.get("value"), list):
            continue
        for item in signal["value"]:
            if isinstance(item, dict) and isinstance(item.get("published"), str):
                try:
                    times.append(_time(item["published"]))
                except ValueError:
                    continue
    return min(times) if times else None


def gap_minutes(record, after):
    """Minutes from the first bad signal to the public advisory. None unless both times are in the recorded data."""
    published = advisory_time(record)
    if published is None:
        return None
    return int((published - _time(after["round"]["startedAt"])).total_seconds() // 60)


def run(record, slug):
    """Feed the two Snapshots through the real diff and gate. Returns what the page shows and the Judge's input."""
    if slug not in SLUGS:
        raise ReplayError("unknown replay")
    before, after = before_and_after(record, slug)
    changes = diff.diff(before, after)
    gated = gate.gate(changes, [], _time(after["round"]["endedAt"]))
    round_id = "replay-%s" % slug
    counts = {"targets": 1, "packages": 1, "changes": len(changes), "material": len(gated["material"]), "notMaterial": gated["ignored"], "keptQuiet": 0, "leftOut": gated["leftOut"]}
    judge_input = {
        "schema": 1,
        "night": after["night"],
        "roundId": round_id,
        "replay": slug,
        "round": {"status": "complete", "endedAt": after["round"]["endedAt"], "trigger": "replay"},
        "counts": counts,
        "changes": gated["material"],
        "keptQuiet": [],
        "leftOut": gated["leftOut"],
        "evidence": {"folder": "replay/" + slug, "files": []},
        "firstLook": [],
    }
    replay = record.get("replay") or {}
    return {
        "schema": 1,
        "slug": slug,
        "label": LABEL,
        "title": replay.get("title", slug),
        "before": before,
        "after": after,
        "changes": changes,
        "material": [c["id"] for c in gated["material"]],
        "notMaterial": gated["ignored"],
        "judgeInput": judge_input,
        "firstBadAt": after["round"]["startedAt"],
        "advisoryAt": (lambda t: t.strftime("%Y-%m-%dT%H:%M:%SZ") if t else None)(advisory_time(record)),
        "gapMinutes": gap_minutes(record, after),
        "afterwards": afterwards(record),
    }
