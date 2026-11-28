"""The "Quiet night" Brief, from a fixed template. Pure. Requirement 7.5."""


def quiet_brief(night, round_id, round_info, counts, kept_quiet=None, left_out=0):
    """A Brief with no entries and no Verdict. The Judge is not involved."""
    packages = counts.get("packages", 0)
    targets = counts.get("targets", 0)
    unread = counts.get("unavailable", 0)
    signals = counts.get("unreadSignals", 0)
    first_look = counts.get("firstLook", 0)
    kept = len(kept_quiet or [])
    if signals and not unread:
        text = "Quiet night, but not a clean one. %d signal(s) that could be read last time could not be read tonight, so they say nothing either way. %d package(s) in %d target(s) showed no other change that matters." % (signals, packages, targets)
    elif unread:
        text = "Quiet night in what could be read. %d package(s) in %d target(s) showed no change that matters. %d target(s) could not be read." % (packages, targets - unread, unread)
    else:
        text = "Quiet night. %d package(s) in %d target(s) showed no change that matters. Nothing rose from the dead. Go and have your coffee." % (packages, targets)
    if first_look:
        text += " %d target(s) were seen for the first time, so there was nothing to compare." % first_look
    if kept:
        text += " %d change(s) are kept quiet by a waiver." % kept
    return {
        "schema": 1,
        "night": night,
        "roundId": round_id,
        "writtenBy": "template",
        "finishedAt": round_info.get("endedAt"),
        "roundStatus": round_info.get("status"),
        "counts": dict(counts),
        "entries": [],
        "summary": text,
        "keptQuiet": list(kept_quiet or []),
        "leftOut": left_out,
        "notes": [],
    }
