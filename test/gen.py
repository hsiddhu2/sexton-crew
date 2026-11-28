"""A hand-written seeded generator for property tests. Standard library only."""
import copy
import random

from vigil import snapshot as snap

NAMES = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "@demo/kilo", "@demo/lima"]
RUNS = 100
RUNS_HIGH = 1000


def rng(seed):
    return random.Random(seed)


def source_time(r):
    return "2026-11-%02dT0%d:00:00.000Z" % (r.randint(1, 27), r.randint(0, 9))


def sig(r, name, value, available=True):
    out = {"value": value if available else None, "source": "https://registry.example/%s" % name, "fetchedAt": source_time(r), "available": available}
    if not available:
        out["reason"] = "not reachable"
    return out


def gen_signals(r):
    avail = lambda: r.random() > 0.15
    signals = {
        "lastPublish": sig(r, "lastPublish", "2026-01-0%dT00:00:00.000Z" % r.randint(1, 9), avail()),
        "deprecated": sig(r, "deprecated", r.random() < 0.1, avail()),
        "advisories": sig(r, "advisories", [{"id": "OSV-%d" % r.randint(1, 6), "severity": r.choice(list(snap.SEVERITY_RANK)), "summary": "s"} for _ in range(r.randint(0, 3))], avail()),
        "transitiveReach": sig(r, "transitiveReach", {"reach": r.randint(0, 50), "graphsMissing": 0}, avail()),
        "maintainerChange": sig(
            r,
            "maintainerChange",
            {"status": "history-sufficient", "events": [{"recent": r.random() < 0.5}] if r.random() < 0.3 else []},
            avail(),
        ),
        "provenanceRegression": sig(r, "provenanceRegression", {"status": r.choice(["regression", "no-regression", "history-insufficient"])}, avail()),
        "newInstallScript": sig(r, "newInstallScript", [{"version": "1.0.0", "publishTime": "x"}] if r.random() < 0.2 else [], avail()),
        "publisherChange": sig(
            r,
            "publisherChange",
            {"status": r.choice(["same", "changed"]), "installed": {"method": r.choice(["token", "trusted-publisher"])}, "earlier": {"method": r.choice(["token", "trusted-publisher"])}},
            avail(),
        ),
        "newDependency": sig(r, "newDependency", {"status": "compared", "added": [{"installScript": r.random() < 0.2, "fresh": r.random() < 0.2}] if r.random() < 0.3 else []}, avail()),
    }
    return signals


def gen_package(r, name):
    return {
        "name": name,
        "version": "%d.%d.%d" % (r.randint(0, 3), r.randint(0, 5), r.randint(0, 9)),
        "versionSource": r.choice(snap.VERSION_SOURCES),
        "state": r.choice(snap.STATES),
        "reason": "r",
        "signals": gen_signals(r),
    }


def gen_target(r, target_id, kind=None, status="ok"):
    kind = kind or r.choice(snap.TARGET_KINDS)
    names = r.sample(NAMES, r.randint(0, 6))
    packages = [gen_package(r, n) for n in names] if status == "ok" else []
    target = {"id": target_id, "kind": kind, "label": target_id, "status": status, "packages": packages}
    if status != "ok":
        target["reason"] = "scan failed"
    return target


def gen_snapshot(r, night="2026-11-27", round_id=None, unavailable_chance=0.0):
    round_id = round_id or "%s-1" % night
    targets = []
    for index in range(r.randint(1, 3)):
        status = "unavailable" if r.random() < unavailable_chance else "ok"
        targets.append(gen_target(r, "t%d" % index, "workspace" if index == 0 else "repository", status))
    all_ok = all(t["status"] == "ok" for t in targets)
    return {
        "schema": 1,
        "night": night,
        "round": {"id": round_id, "trigger": "scheduled", "startedAt": night + "T06:00:00Z", "endedAt": night + "T06:05:00Z", "status": "complete" if all_ok else "partial"},
        "targets": targets,
    }


def evolve(r, old, night="2026-11-28", round_id=None):
    """A plausible next night: some packages move, some appear, some vanish, some signals flip."""
    new = copy.deepcopy(old)
    new["night"] = night
    new["round"]["id"] = round_id or "%s-1" % night
    new["round"]["endedAt"] = night + "T06:05:00Z"
    for target in new["targets"]:
        if target["status"] != "ok":
            continue
        packages = target["packages"]
        for package in list(packages):
            roll = r.random()
            if roll < 0.15:
                packages.remove(package)
            elif roll < 0.35:
                package["version"] = "9.%d.0" % r.randint(0, 9)
            elif roll < 0.5:
                package["state"] = r.choice(snap.STATES)
            elif roll < 0.65:
                package["signals"] = gen_signals(r)
        spare = [n for n in NAMES if n not in {p["name"] for p in packages}]
        if spare and r.random() < 0.4:
            packages.append(gen_package(r, r.choice(spare)))
    return new
