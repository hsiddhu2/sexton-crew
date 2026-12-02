"""A package is compared only on a full read. Requirement 7.8 and property P20."""
import copy
import itertools
import json
import os
import unittest

from test import ROOT
from test.fakes import FakeSexton, WriterByHand, make_env, set_config, temp_dirs
from test.gen import RUNS, RUNS_HIGH, gen_signals, rng
from test.scripts.vigil.test_round import REPO, clock_at, read_log
from vigil import brief_template, diff, gate, rounds, snapshot as snap

TARGET = {"id": "repo-hsiddhu2-sexton-demo", "kind": "repository", "label": "hsiddhu2/sexton-demo", "status": "ok"}


def scans():
    with open(os.path.join(ROOT, "test", "fixtures", "flaky-scans.json"), encoding="utf-8") as handle:
        return [s["packages"] for s in json.load(handle)["scans"]]


def as_snapshot_packages(raw):
    return [snap.package_from_sexton(p, "lock") for p in raw]


def nights(packages_by_night):
    """Run the real carry, diff and gate night after night, as a Round does. Returns the gate result of each night."""
    out, earlier = [], None
    for n, packages in enumerate(packages_by_night):
        night = "2026-12-%02d" % (n + 1)
        packages = copy.deepcopy(packages)
        before = {p["name"]: p for p in (earlier or [])}
        for p in packages:
            snap.carry_last_read(p, before.get(p["name"]), night)
        if earlier is not None:
            changes = diff.diff_target(dict(TARGET, packages=earlier), dict(TARGET, packages=packages), night)
            out.append(gate.gate(changes, [], None))
        earlier = packages
    return out


def package(name, state, signals, version="1.0.0"):
    return {"name": name, "version": version, "versionSource": "lock", "state": state, "reason": "r", "signals": signals}


def readable(r):
    signals = gen_signals(r)
    for value in signals.values():
        value["available"] = True
    return signals


class TheFailingCaseFromThreeRealScans(unittest.TestCase):
    def test_before_the_rule_two_pairs_of_scans_gave_material_state_changes(self):
        # The raw diff of the earlier build, which compared tonight with whatever the last night held.
        p = [as_snapshot_packages(s) for s in scans()]
        found = {}
        for a, b in ((0, 1), (0, 2), (2, 1)):
            changes = diff.diff_target(dict(TARGET, packages=p[a]), dict(TARGET, packages=p[b]), "t")
            found[(a + 1, b + 1)] = sorted((c["package"], c["from"], c["to"]) for c in gate.gate(changes, [], None)["material"])
        self.assertEqual(found, {(1, 2): [("node-sass", "Alive", "Dead"), ("request", "Restless", "Dead")], (1, 3): [("node-sass", "Alive", "Dead")], (3, 2): [("request", "Restless", "Dead")]})

    def test_with_the_rule_no_order_of_the_three_scans_sends_anything_to_the_judge(self):
        p = [as_snapshot_packages(s) for s in scans()]
        for order in itertools.permutations(range(3)):
            for result in nights([p[i] for i in order]):
                self.assertEqual(result["material"], [], order)

    def test_the_packages_that_could_not_be_compared_are_named_with_their_signals(self):
        p = [as_snapshot_packages(s) for s in scans()]
        _, third = nights([p[1], p[1], p[2]])
        self.assertEqual([(c["package"], c["unreadSignals"]) for c in third["notComparable"]], [("request", ["deprecated", "lastPublish", "maintainers", "newDependency", "newInstallScript", "publisherChange"])])


class ComparableProperties(unittest.TestCase):
    def test_p20_signals_made_unavailable_never_send_anything(self):
        r = rng(2020)
        for _ in range(RUNS_HIGH):
            first = [package("p%d" % i, r.choice(snap.STATES), readable(r)) for i in range(r.randint(1, 4))]
            second = copy.deepcopy(first)
            for p in second:
                names = r.sample(sorted(p["signals"]), r.randint(1, 4))
                for name in names:
                    p["signals"][name] = dict(p["signals"][name], available=False, value=None, reason="fetch failed")
                p["state"] = r.choice(snap.STATES)
            (result,) = nights([first, second])
            self.assertEqual(result["material"], [])
            self.assertEqual(len(result["notComparable"]), len(second))

    def test_p20_unavailable_on_night_two_and_readable_on_night_three_sends_nothing_either_night(self):
        r = rng(2021)
        for _ in range(RUNS):
            first = [package("p%d" % i, r.choice(snap.STATES), readable(r)) for i in range(r.randint(1, 4))]
            second = copy.deepcopy(first)
            for p in second:
                for name in r.sample(sorted(p["signals"]), r.randint(1, 3)):
                    p["signals"][name] = dict(p["signals"][name], available=False, value=None)
                p["state"] = r.choice(snap.STATES)
            third = copy.deepcopy(first)
            for result in nights([first, second, third]):
                self.assertEqual(result["material"], [])

    def test_a_real_worsening_on_a_fully_read_night_is_still_sent(self):
        r = rng(7)
        signals = readable(r)
        alive = package("left-pad", "Alive", signals)
        unread = package("left-pad", "Alive", dict(signals, deprecated=dict(signals["deprecated"], available=False, value=None)))
        dead = package("left-pad", "Dead", dict(signals, deprecated=dict(signals["deprecated"], value=True)))
        _, last = nights([[alive], [unread], [dead]])
        self.assertEqual([(c["kind"], c["from"], c["to"]) for c in last["material"]], [("state-changed", "Alive", "Dead")])

    def test_a_package_with_no_signal_is_not_read_and_sends_nothing(self):
        r = rng(8)
        alive = package("left-pad", "Alive", readable(r))
        for empty in ({}, None, {snap.RECORDED_SIGNAL: {"available": True}}):
            bare = package("left-pad", "Dead", empty)
            self.assertEqual(snap.unread_signals(bare), [snap.NO_SIGNAL])
            self.assertEqual(brief_template.unread_signals(bare), [snap.NO_SIGNAL], "a first look counts it as not read too")
            (worse,) = nights([[alive], [bare]])
            self.assertEqual(worse["material"], [], empty)
            self.assertEqual([(c["package"], c["unreadSignals"]) for c in worse["notComparable"]], [("left-pad", [snap.NO_SIGNAL])])
            (first,) = nights([[bare], [alive]])
            self.assertEqual(first["material"], [], "a night with no signal is never a last full read")

    def test_possessed_on_a_readable_signal_stays_material_when_an_unrelated_signal_could_not_be_read(self):
        r = rng(9)
        signals = readable(r)
        signals["newInstallScript"] = dict(signals["newInstallScript"], value=[])
        for flag in ("maintainerChange", "provenanceRegression", "newDependency", "publisherChange"):
            signals[flag] = dict(signals[flag], value={"status": "same", "events": [], "added": []})
        clean = package("keyv", "Alive", signals)
        bad = dict(signals, newInstallScript=dict(signals["newInstallScript"], value=[{"version": "6.0.0", "publishTime": "t"}]), advisories=dict(signals["advisories"], available=False, value=None))
        (result,) = nights([[clean], [package("keyv", "Possessed", bad)]])
        self.assertEqual(sorted(c["kind"] for c in result["material"]), ["new-install-script", "state-changed"])
        self.assertEqual([c["unreadSignals"] for c in result["notComparable"]], [["advisories"]])
        # The flag's own signal could not be read: nothing is sent.
        own = dict(bad, newInstallScript=dict(bad["newInstallScript"], available=False))
        (result,) = nights([[clean], [package("keyv", "Possessed", own)]])
        self.assertEqual(result["material"], [])

    def test_the_replays_take_the_old_path_because_their_snapshots_hold_no_last_read(self):
        from vigil import replay

        for slug in replay.SLUGS:
            with open(os.path.join(ROOT, "seed", "replay", slug + ".json"), encoding="utf-8") as handle:
                out = replay.run(json.load(handle), slug)
            self.assertNotIn("not-comparable", [c["kind"] for c in out["changes"]])
            self.assertTrue(out["material"])


class ThreeUnreadNightsOnAFakeClock(unittest.TestCase):
    def test_a_signal_unread_three_nights_in_a_row_is_reported_once_with_no_judge(self):
        data, home = temp_dirs()
        sexton = FakeSexton()
        raw = scans()
        full, partial = raw[1], raw[0]
        set_config(data, repositories=[REPO])
        woken = []

        def run(at, packages):
            sexton.repos[REPO] = copy.deepcopy(packages)
            return rounds.execute(make_env(data, home, sexton, clock_at(at), WriterByHand(data), wake=woken.append))

        run("2026-12-01T06:00:00Z", full)
        for day in (2, 3, 4, 5):
            run("2026-12-%02dT06:00:00Z" % day, partial)
        lines = [l["text"] for l in read_log(data) if "nights in a row" in l["text"]]
        self.assertEqual(len(lines), 2, lines)
        self.assertTrue(all("could not be read for 3 nights in a row" in l for l in lines))
        self.assertEqual(sorted(l.split(" in ")[0] for l in lines), ["node-sass", "request"])
        self.assertEqual(woken, [])
        snapshot = json.load(open(os.path.join(data, "snapshots", "snapshot-2026-12-05-1.json")))
        (target,) = snapshot["targets"]
        ns = next(p for p in target["packages"] if p["name"] == "node-sass")
        self.assertEqual((ns["state"], ns["lastRead"]["state"], ns["lastRead"]["night"], ns["unreadNights"]), ("Alive", "Dead", "2026-12-01", 4))
        run("2026-12-06T06:00:00Z", full)
        self.assertEqual(woken, [], "the full read after four bad nights matches the last full read")


if __name__ == "__main__":
    unittest.main()
