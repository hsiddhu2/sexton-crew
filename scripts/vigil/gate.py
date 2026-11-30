"""The gate for Material changes. Pure, no model. Requirements 7.1 to 7.6."""
from . import snapshot as snap
from . import waiver as wv

CAP = 25
# A target or package that could not be read has no signal a verdict could cite. It is reported with no model call.
UNREADABLE_KINDS = ("target-unavailable", "package-unavailable")
# A package whose signals could not all be read tonight. It is listed, never judged (Requirement 7.8).
NOT_COMPARABLE = "not-comparable"
WORKSPACE_MATERIAL_KINDS = ("version-changed", "publisher-change", "new-package", "removed-package")


def is_material(change):
    kind = change["kind"]
    if kind in UNREADABLE_KINDS or kind == NOT_COMPARABLE:
        return False
    if change.get("possessing"):
        return True
    if kind == "state-changed":
        return snap.STATE_RANK.get(change["to"], 4) < snap.STATE_RANK.get(change["from"], 4)
    if kind == "advisory-added":
        return change.get("severity") in ("High", "Critical")
    if change.get("targetKind") == "workspace" and kind in WORKSPACE_MATERIAL_KINDS:
        return True
    return False


def triage_key(change):
    """Sexton's triage order: Possessed first, then least healthy state, higher advisory severity, higher reach, name."""
    possessed = 0 if change.get("possessing") or change.get("state") == "Possessed" else 1
    return (
        possessed,
        snap.STATE_RANK.get(change.get("state"), 1),
        -change["triage"]["severity"],
        -change["triage"]["reach"],
        change["package"],
        change["kind"],
        change["id"],
    )


def gate(changes, waivers, now):
    """Split Changes into those sent to the Judge, those kept quiet and a count of the rest.

    Returns {"material", "unreadable", "keptQuiet", "leftOut", "ignored", "materialTotal"}.
    A change of an unreadable kind is never material. It goes to "unreadable" and the job reports it itself.
    """
    material, unreadable, not_comparable, kept, ignored = [], [], [], [], 0
    for change in changes:
        if change["kind"] in UNREADABLE_KINDS:
            unreadable.append(change)
            continue
        if change["kind"] == NOT_COMPARABLE:
            not_comparable.append(change)
            continue
        if not is_material(change):
            ignored += 1
            continue
        waiver = next((w for w in sorted(waivers, key=lambda w: str(w.get("id"))) if wv.is_active(w, now) and wv.matches(w, change)), None)
        if waiver is not None:
            kept.append({"change": change, "waiver": {"id": waiver.get("id"), "reason": waiver.get("reason"), "expiresAt": waiver.get("expiresAt")}})
        else:
            material.append(change)
    material.sort(key=triage_key)
    kept.sort(key=lambda item: triage_key(item["change"]))
    return {
        "material": material[:CAP],
        "unreadable": sorted(unreadable, key=lambda c: (c["target"], c["package"], c["id"])),
        "notComparable": sorted(not_comparable, key=lambda c: (c["target"], c["package"], c["id"])),
        "keptQuiet": kept,
        "leftOut": max(0, len(material) - CAP),
        "ignored": ignored,
        "materialTotal": len(material),
    }
