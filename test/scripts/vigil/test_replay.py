"""Replays that run. Requirements 12.6 to 12.10."""
import ast
import json
import os
import unittest

from test import ROOT
from test.fakes import FakeSexton, WriterByHand, make_env, set_config, temp_dirs
from test.gen import gen_signals, rng
from test.scripts.vigil.test_round import all_files, clock_at
from vigil import diff, gate, replay, rounds, snapshot as snap

SEED = os.path.join(ROOT, "seed", "replay")
STATES = list(snap.STATES)


def record(slug):
    with open(os.path.join(SEED, slug + ".json"), encoding="utf-8") as handle:
        return json.load(handle)


class ReplayFromRecordedDataTest(unittest.TestCase):
    def test_every_value_in_both_snapshots_is_in_the_replay_file(self):
        for slug in replay.SLUGS:
            rec = record(slug)
            (name, timeline), = rec["timelines"].items()
            segments = timeline["segments"]
            sources = [s["url"] for s in rec["replay"]["sources"]]
            before, after = replay.before_and_after(rec, slug)
            for shot in (before, after):
                p = shot["targets"][0]["packages"][0]
                seg = (p["version"], p["state"], p["reason"], shot["round"]["startedAt"])
                self.assertIn(seg, [(s["version"], s["state"], s["reason"], s["from"]) for s in segments])
                signals = dict(p["signals"])
                recorded = signals.pop("recordedHistory")
                self.assertEqual((recorded["value"]["version"], recorded["value"]["state"], recorded["value"]["reason"], recorded["fetchedAt"]), seg)
                self.assertIn(recorded["source"], sources)
                report = {r["name"]: r for r in rec["report"]["packages"]}
                self.assertIn(signals, ({}, report.get(name, {}).get("signals")), "signals are the report's own or none")
                self.assertEqual(p["versionSource"], "recorded")

    def test_keyv_after_carries_the_recorded_signals_and_axios_the_recorded_segment(self):
        _, keyv_after = replay.before_and_after(record("keyv"), "keyv")
        self.assertTrue(keyv_after["targets"][0]["packages"][0]["signals"]["newInstallScript"]["available"])
        _, axios_after = replay.before_and_after(record("axios"), "axios")
        self.assertEqual(list(axios_after["targets"][0]["packages"][0]["signals"]), ["recordedHistory"])

    def test_axios_sends_the_state_change_to_the_judge_with_the_recorded_reason_and_time(self):
        out = replay.run(record("axios"), "axios")
        self.assertEqual(sorted((c["kind"], c["from"], c["to"]) for c in out["changes"]), [("state-changed", "Alive", "Possessed"), ("version-changed", "1.14.0", "1.14.1")])
        (sent,) = out["judgeInput"]["changes"]
        self.assertEqual(sent["kind"], "state-changed")
        (proof,) = sent["signals"]
        self.assertEqual((proof["name"], proof["source"], proof["fetchedAt"], proof["available"]), ("recordedHistory", "https://registry.npmjs.org/axios", "2026-03-31T00:21:58.168Z", True))
        self.assertEqual(proof["value"]["reason"], "provenance regression: 1.14.1 has no provenance, 1.14.0 had it")

    def test_axios_shows_what_the_history_did_after_the_bad_release(self):
        (later,) = replay.run(record("axios"), "axios")["afterwards"]
        self.assertEqual((later["at"], later["version"], later["state"]), ("2026-03-31T03:29:00.000Z", "1.14.0", "Alive"))
        self.assertIn("npm removes 1.14.1", later["happened"])
        self.assertEqual(replay.run(record("keyv"), "keyv")["afterwards"], [])

    def test_a_replay_with_no_registry_source_is_refused(self):
        rec = record("axios")
        rec["replay"]["sources"] = [s for s in rec["replay"]["sources"] if "registry.npmjs.org" not in s["url"]]
        with self.assertRaises(replay.ReplayError):
            replay.run(rec, "axios")

    def test_no_time_number_without_an_advisory_time_in_the_data(self):
        for slug in replay.SLUGS:
            self.assertIsNone(replay.run(record(slug), slug)["gapMinutes"])

    def test_the_time_number_is_computed_when_the_data_holds_both_times(self):
        rec = record("keyv")
        rec["report"]["packages"][0]["signals"]["advisories"] = {"available": True, "value": [{"id": "X", "severity": "High", "published": "2026-08-04T11:05:00.763Z"}], "source": "s", "fetchedAt": "t"}
        self.assertEqual(replay.run(rec, "keyv")["gapMinutes"], 90)

    def test_a_history_that_never_gets_worse_is_refused(self):
        rec = record("keyv")
        rec["timelines"]["keyv"]["segments"] = rec["timelines"]["keyv"]["segments"][:1]
        with self.assertRaises(replay.ReplayError):
            replay.run(rec, "keyv")

    def test_property_the_replay_changes_equal_the_diff_of_its_two_snapshots(self):
        r = rng(4242)
        for _ in range(100):
            states = [r.choice(STATES) for _ in range(r.randint(2, 4))]
            states[0] = "Alive"
            states[1] = r.choice(STATES[:-1])
            segs = [{"from": "2026-08-0%dT0%d:00:00.000Z" % (1 + i // 3, i), "state": s, "reason": "r%d" % i, "version": "1.%d.0" % i} for i, s in enumerate(states)]
            pick = r.randrange(len(segs))
            rec = {
                "timelines": {"pkg": {"segments": segs}},
                "report": {"generatedAt": segs[pick]["from"], "packages": [{"name": "pkg", "installedVersion": segs[pick]["version"], "signals": gen_signals(r)}]},
                "replay": {"title": "t", "sources": [{"label": "npm registry: pkg", "url": "https://registry.npmjs.org/pkg"}]},
            }
            out = replay.run(rec, "keyv")
            self.assertEqual(out["changes"], diff.diff(out["before"], out["after"]))
            self.assertEqual(out["material"], [c["id"] for c in gate.gate(out["changes"], [], replay._time(out["after"]["round"]["endedAt"]))["material"]])

    def test_the_replay_module_is_pure(self):
        for name in ("replay.py",):
            tree = ast.parse(open(os.path.join(ROOT, "scripts", "vigil", name), encoding="utf-8").read())
            imported = {a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names} | {n.module or "" for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)}
            self.assertEqual(imported - {"", "datetime"}, set(), imported)
            self.assertNotIn("open(", open(os.path.join(ROOT, "scripts", "vigil", name)).read())


class CtxWake:
    def __init__(self):
        self.calls = []

    def __call__(self, info):
        self.calls.append(info)


class ReplayJudgeInTheJobTest(unittest.TestCase):
    def setUp(self):
        self.data, self.home = temp_dirs()
        self.run_id = "1795935600000-47a6c2"
        self.folder = os.path.join(self.data, "replay", "keyv", self.run_id)
        os.makedirs(self.folder)
        with open(os.path.join(self.folder, "judge-input.json"), "w") as h:
            json.dump(replay.run(record("keyv"), "keyv")["judgeInput"], h)

    def ask(self):
        with open(os.path.join(self.data, "runtime", "replay-judge.json"), "w") as h:
            json.dump({"slug": "keyv", "runId": self.run_id}, h)

    def env(self, wake):
        return make_env(self.data, self.home, FakeSexton(), clock_at("2026-11-29T03:00:00Z"), WriterByHand(self.data), wake=wake)

    def test_one_ask_wakes_the_judge_once_even_in_demo_mode_and_touches_no_protected_folder(self):
        set_config(self.data, demoMode=True)
        wake = CtxWake()
        self.ask()
        rounds.execute(self.env(wake))
        rounds.execute(self.env(wake))
        self.assertEqual(len(wake.calls), 1)
        self.assertEqual((wake.calls[0]["evidence"], wake.calls[0]["dropbox"]), (self.folder, self.folder))
        self.assertEqual(wake.calls[0]["roundId"], "replay-keyv-" + self.run_id)
        self.assertFalse(os.path.exists(os.path.join(self.data, "runtime", "replay-judge.json")))
        self.assertTrue(json.load(open(os.path.join(self.folder, "woke.json")))["wokenAt"])
        for folder in ("evidence", "snapshots", "config"):
            files = [f for f in all_files(os.path.join(self.data, folder)) if not f.endswith("config.json")]
            self.assertEqual(files, [], folder)

    def test_a_bad_ask_wakes_nothing(self):
        set_config(self.data, demoMode=True)
        wake = CtxWake()
        with open(os.path.join(self.data, "runtime", "replay-judge.json"), "w") as h:
            json.dump({"slug": "../evidence", "runId": self.run_id}, h)
        rounds.execute(self.env(wake))
        self.assertEqual(wake.calls, [])

    def test_a_judge_that_cannot_start_is_marked_failed(self):
        set_config(self.data, demoMode=True)

        def broken(info):
            raise RuntimeError("no session")

        self.ask()
        rounds.execute(self.env(broken))
        self.assertTrue(json.load(open(os.path.join(self.folder, "woke.json")))["failed"])


if __name__ == "__main__":
    unittest.main()
