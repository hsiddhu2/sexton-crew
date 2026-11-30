"""The Round script. Properties P5, P8 and P10 (whole round). Requirements 5.1 to 5.9, 14.1 to 14.5, 3.4, 4.6 and 4.8."""
import ast
import json
import os
import shutil
import threading
import unittest
from datetime import datetime, timezone

from test import ROOT, gen
from test.fakes import Clock, FakeSexton, RealWriter, Wake, WriterByHand, make_env, set_config, sexton_package, sig, temp_dirs, write_json
from vigil import locking, rounds, snapshot as snap

REPO = "https://github.com/hsiddhu2/sexton-demo"
NIGHT1 = "2026-11-27T06:00:00Z"
NIGHT2 = "2026-11-28T06:00:00Z"


def clock_at(iso):
    c = Clock(datetime(2026, 1, 1, tzinfo=timezone.utc))
    c.set(iso)
    return c


def all_files(folder):
    out = []
    for base, _, names in os.walk(folder):
        out.extend(os.path.join(base, n) for n in names)
    return out


def slurp(path, **kw):
    with open(path, **kw) as handle:
        return handle.read()


def jload(path):
    return json.loads(slurp(path))


def read_log(data):
    path = os.path.join(data, "snapshots", "nightlog.jsonl")
    return [json.loads(l) for l in slurp(path).splitlines()] if os.path.exists(path) else []


class Setup(unittest.TestCase):
    def setUp(self):
        self.data, self.home = temp_dirs()
        self.sexton = FakeSexton()
        self.sexton.repos[REPO] = [sexton_package("alpha", "1.0.0"), sexton_package("beta", "2.0.0")]
        self.writer = WriterByHand(self.data)
        self.wake = Wake()
        self.clock = clock_at(NIGHT1)

    def env(self):
        return make_env(self.data, self.home, self.sexton, self.clock, self.writer, self.wake)

    def run_at(self, iso):
        self.clock.set(iso)
        return rounds.execute(self.env())


class FirstAndQuietRounds(Setup):
    def test_the_first_round_is_a_baseline_and_a_quiet_night_without_the_judge(self):
        set_config(self.data, repositories=[REPO])
        out = self.run_at(NIGHT1)
        self.assertEqual((out["ran"], out["status"], out["material"], out["woke"]), (True, "complete", 0, False))
        self.assertEqual(self.wake.infos, [])
        self.assertTrue(os.path.exists(os.path.join(self.data, "snapshots", "brief-2026-11-27-1.json")))
        text = " ".join(l["text"] for l in read_log(self.data))
        self.assertIn("first look, nothing to compare", text)
        self.assertIn("hsiddhu2/sexton-demo: first look", text)
        self.assertNotIn("repo-hsiddhu2-sexton-demo", text)
        self.assertIn("Judge: not woken", text)

    def test_the_round_line_names_no_clock_time_only_how_long_it_took(self):
        # Seen on a real gateway on 29 Nov 2026: the line said "started 2026-11-29T17:24:50Z" beside a time in GMT-8.
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        text = [l["text"] for l in read_log(self.data) if l["text"].startswith("Round ")][-1]
        self.assertRegex(text, r"Night 2026-11-27\. It took (\d+ minutes? )?\d+ seconds?\.")
        self.assertNotRegex(text, r"\d{2}:\d{2}|T\d{2}|Z\b")
        self.assertEqual(rounds.took("2026-11-29T17:24:50Z", "2026-11-29T17:32:19Z"), "7 minutes 29 seconds")
        self.assertEqual(rounds.took("2026-11-29T17:24:50Z", "2026-11-29T17:24:51Z"), "1 second")
        self.assertEqual(rounds.took(None, "x"), "an unknown time")

    def test_a_second_round_with_no_change_raises_nothing_and_wakes_no_agent(self):
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        out = self.run_at(NIGHT2)
        self.assertEqual((out["status"], out["material"], out["woke"]), ("complete", 0, False))
        self.assertEqual(self.wake.infos, [])
        changes = jload(os.path.join(self.data, "snapshots", "changes-2026-11-28-1.json"))
        self.assertEqual(changes["changes"], [])

    def test_not_due_before_the_hour_and_not_twice_in_a_night(self):
        set_config(self.data, repositories=[REPO])
        self.assertEqual(self.run_at("2026-11-27T05:00:00Z")["reason"], "not due")
        self.assertTrue(self.run_at(NIGHT1)["ran"])
        self.assertEqual(self.run_at("2026-11-27T07:00:00Z")["reason"], "not due")
        self.assertEqual(os.listdir(os.path.join(self.data, "evidence")), ["2026-11-27-1"])

    def test_a_late_round_says_how_late(self):
        set_config(self.data, repositories=[REPO])
        out = self.run_at("2026-11-27T09:30:00Z")
        self.assertEqual(out["status"], "late-complete")
        self.assertIn("ran 210 minutes late", " ".join(l["text"] for l in read_log(self.data)))

    def test_a_request_marker_runs_a_manual_round_before_the_hour_and_is_removed(self):
        set_config(self.data, repositories=[REPO])
        write_json(os.path.join(self.data, "runtime", "request.json"), {"requestedAt": "x"})
        out = self.run_at("2026-11-27T01:00:00Z")
        self.assertTrue(out["ran"])
        self.assertFalse(os.path.exists(os.path.join(self.data, "runtime", "request.json")))
        snapshot = snap.decode(slurp(os.path.join(self.data, "snapshots", "snapshot-2026-11-27-1.json")))
        self.assertEqual(snapshot["round"]["trigger"], "manual")


class MaterialChange(Setup):
    def test_a_material_change_wakes_the_judge_once_with_input_and_no_quiet_brief(self):
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        self.sexton.overrides["alpha"] = {"state": "Dead", "stateReason": "installed version is deprecated"}
        out = self.run_at(NIGHT2)
        self.assertEqual((out["material"], out["woke"]), (1, True))
        self.assertEqual(len(self.wake.infos), 1)
        self.assertEqual(self.wake.infos[0]["roundId"], "2026-11-28-1")
        judge_input = jload(os.path.join(self.data, "evidence", "2026-11-28-1", "judge-input.json"))
        self.assertEqual([(c["package"], c["kind"]) for c in judge_input["changes"]], [("alpha", "state-changed")])
        self.assertFalse(os.path.exists(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json")))
        self.assertTrue(os.path.exists(os.path.join(self.data, "runtime", "woke-2026-11-28-1.json")))

    def test_a_real_scan_never_carries_recorded_history_into_the_evidence(self):
        # Only a replay builds the recordedHistory signal. A scan that names one has it dropped before the Snapshot.
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        forged = {"value": {"state": "Dead"}, "source": "https://registry.npmjs.org/alpha", "fetchedAt": "2026-11-28T06:00:00Z", "available": True}
        self.sexton.overrides["alpha"] = {"state": "Dead", "signals": dict(sexton_package("alpha", "1.0.0")["signals"], recordedHistory=forged)}
        self.run_at(NIGHT2)
        judge_input = jload(os.path.join(self.data, "evidence", "2026-11-28-1", "judge-input.json"))
        names = [s["name"] for c in judge_input["changes"] for s in c["signals"]]
        self.assertTrue(judge_input["changes"])
        self.assertNotIn("recordedHistory", names)
        snapshot = snap.decode(slurp(os.path.join(self.data, "snapshots", "snapshot-2026-11-28-1.json")))
        for target in snapshot["targets"]:
            for package in target.get("packages", []):
                self.assertNotIn("recordedHistory", package["signals"])

    def test_a_waived_change_is_kept_quiet_and_does_not_wake(self):
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        write_json(os.path.join(self.data, "config", "waivers.json"), {"waivers": [{"id": "w", "package": "alpha", "target": "repo-hsiddhu2-sexton-demo", "kind": "state-changed", "reason": "known", "expiresAt": "2026-12-01T00:00:00Z"}]})
        out = self.run_at(NIGHT2)
        self.assertEqual((out["material"], out["woke"]), (0, False))
        brief = jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))
        self.assertEqual(brief["keptQuiet"][0]["waiver"]["reason"], "known")

    def test_a_scan_that_times_out_leaves_that_target_unavailable_and_the_others_scanned(self):
        # Seen on a real gateway on 29 Nov 2026: a repository scan hit the time limit and the whole Round was called "Sexton unavailable".
        set_config(self.data, repositories=[REPO], workspaceTarget=True)
        self.sexton.slow.add(REPO)
        out = self.run_at(NIGHT1)
        self.assertEqual(out["status"], "partial")
        snapshot = jload(os.path.join(self.data, "snapshots", "snapshot-2026-11-27-1.json"))
        reasons = {t["id"]: (t["status"], t.get("reason")) for t in snapshot["targets"]}
        self.assertEqual(reasons["repo-hsiddhu2-sexton-demo"][0], "unavailable")
        self.assertIn("did not finish in", reasons["repo-hsiddhu2-sexton-demo"][1])
        kinds = {t["id"]: t.get("reasonKind") for t in snapshot["targets"]}
        self.assertEqual(kinds["repo-hsiddhu2-sexton-demo"], "timeout")
        self.assertNotEqual(reasons["workspace"][1], "Sexton unavailable")
        log = " ".join(l["text"] for l in read_log(self.data))
        self.assertNotIn("Sexton unavailable", log)

    def test_with_a_fake_clock_a_change_kept_quiet_wakes_the_judge_again_once_the_quiet_ends(self):
        set_config(self.data, repositories=[REPO])
        quiet = {"id": "w", "package": "alpha", "target": "repo-hsiddhu2-sexton-demo", "kind": "state-changed", "reason": "known", "expiresAt": "2026-11-30T06:00:00Z"}
        write_json(os.path.join(self.data, "config", "waivers.json"), {"schema": 1, "waivers": [quiet]})
        self.run_at(NIGHT1)
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        kept = self.run_at(NIGHT2)
        self.assertEqual((kept["material"], kept["woke"]), (0, False), "before the end the change is kept quiet")
        self.sexton.overrides["alpha"] = {"state": "Alive"}
        self.run_at("2026-11-29T06:00:00Z")
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        again = self.run_at("2026-11-30T06:00:00Z")
        self.assertEqual((again["material"], again["woke"]), (1, True), "at the end the same change goes to the Judge")

    def test_a_judge_that_cannot_be_started_is_a_log_line_and_a_marker(self):
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        self.wake.fail = True
        out = self.run_at(NIGHT2)
        self.assertEqual((out["woke"], out["material"]), (False, 1))
        marker = jload(os.path.join(self.data, "runtime", "woke-2026-11-28-1.json"))
        self.assertTrue(marker["failed"])


OTHER = "https://github.com/example-owner/second"


class RetriesOnAFakeClock(Setup):
    """Requirement 5.10. A night that could not be read is tried at most 3 times, on later hours, then closed."""

    def setUp(self):
        super().setUp()
        self.sexton.repos[OTHER] = [sexton_package("gamma", "1.0.0")]
        set_config(self.data, repositories=[REPO, OTHER])
        self.run_at(NIGHT1)

    def scans_of(self, url):
        return sum(1 for argv in self.sexton.calls if url in argv)

    def test_three_failing_hours_give_exactly_three_attempts_then_none_and_no_judge(self):
        self.sexton.repos[REPO] = None
        outs = [self.run_at("2026-11-28T%02d:05:00Z" % h) for h in range(6, 12)]
        self.assertEqual([o.get("ran") for o in outs], [True, True, True, False, False, False])
        self.assertEqual(self.wake.infos, [])
        texts = [l["text"] for l in read_log(self.data)]
        self.assertTrue(any("Attempt 1 of 3." in t for t in texts))
        self.assertTrue(any("Attempt 3 of 3." in t for t in texts))
        self.assertTrue(any(t.startswith("Night 2026-11-28 is closed as could not be read after 3 attempts: hsiddhu2/sexton-demo.") for t in texts))
        last = jload(os.path.join(self.data, "snapshots", "snapshot-2026-11-28-3.json"))
        self.assertEqual((last["round"]["trigger"], last["round"]["attempt"], last["round"]["closed"]), ("retry", 3, True))
        self.assertEqual(self.scans_of(OTHER), 2, "the readable repository is scanned on the first attempt only")
        self.assertTrue(self.run_at("2026-11-29T06:05:00Z")["ran"], "the next night starts fresh")

    def test_a_retry_that_succeeds_closes_the_night_and_scans_only_what_was_unread(self):
        self.sexton.repos[REPO] = None
        self.run_at("2026-11-28T06:05:00Z")
        before = self.scans_of(OTHER)
        self.sexton.repos[REPO] = [sexton_package("alpha", "1.0.0"), sexton_package("beta", "2.0.0")]
        out = self.run_at("2026-11-28T07:05:00Z")
        self.assertEqual(out["status"], "complete")
        self.assertEqual(self.scans_of(OTHER), before)
        retry = jload(os.path.join(self.data, "snapshots", "snapshot-2026-11-28-2.json"))
        carried = {t["id"]: t.get("carriedFrom") for t in retry["targets"]}
        self.assertEqual(carried, {"repo-hsiddhu2-sexton-demo": None, "repo-example-owner-second": "2026-11-28-1"})
        self.assertFalse(self.run_at("2026-11-28T08:05:00Z")["ran"])

    def test_no_change_is_sent_to_the_judge_twice_in_one_night(self):
        self.sexton.repos[REPO] = None
        self.sexton.overrides["gamma"] = {"state": "Dead"}
        first = self.run_at("2026-11-28T06:05:00Z")
        self.assertTrue(first["woke"])
        self.sexton.repos[REPO] = [sexton_package("alpha", "1.0.0"), sexton_package("beta", "2.0.0")]
        second = self.run_at("2026-11-28T07:05:00Z")
        self.assertFalse(second["woke"])
        self.assertEqual(len(self.wake.infos), 1)
        changes = jload(os.path.join(self.data, "snapshots", "changes-2026-11-28-2.json"))
        self.assertEqual((changes["material"], len(changes["alreadyJudged"])), ([], 1))
        write_json(os.path.join(self.data, "runtime", "request.json"), {"requestedAt": "x"})
        third = self.run_at("2026-11-28T07:30:00Z")
        self.assertFalse(third["woke"], "a manual round tonight does not send it again either")
        self.assertEqual(len(self.wake.infos), 1)


class Failures(Setup):
    def test_sexton_missing_is_a_failed_round_with_no_brief_and_no_wake(self):
        set_config(self.data, repositories=[REPO])
        self.sexton.missing = True
        out = self.run_at(NIGHT1)
        self.assertEqual((out["status"], out["woke"]), ("failed", False))
        self.assertEqual(self.wake.infos, [])
        self.assertFalse(os.path.exists(os.path.join(self.data, "snapshots", "brief-2026-11-27-1.json")))
        text = " ".join(l["text"] for l in read_log(self.data))
        self.assertIn("failed: Sexton unavailable", text)
        self.assertIn("command not found", text)
        self.assertNotIn("Traceback", text)

    def test_sexton_on_the_registry_missing_is_the_same(self):
        set_config(self.data, repositories=[REPO], sexton={"command": "npx --yes sexton@9.9.9"})
        self.sexton.fail = (2, "npm error code E404\nnpm error 404 Not Found - GET https://registry.npmjs.org/sexton")
        self.assertEqual(self.run_at(NIGHT1)["status"], "failed")

    def test_one_target_failing_is_partial_and_the_others_go_on(self):
        other = "https://github.com/hsiddhu2/other"
        set_config(self.data, repositories=[REPO, other])
        out = self.run_at(NIGHT1)
        self.assertEqual(out["status"], "partial")
        snapshot = snap.decode(slurp(os.path.join(self.data, "snapshots", "snapshot-2026-11-27-1.json")))
        self.assertEqual({t["id"]: t["status"] for t in snapshot["targets"]}, {"repo-hsiddhu2-sexton-demo": "ok", "repo-hsiddhu2-other": "unavailable"})
        brief = jload(os.path.join(self.data, "snapshots", "brief-2026-11-27-1.json"))
        self.assertIn("could not be read", brief["summary"])

    def test_p7_an_unavailable_target_after_a_good_night_is_reported_with_no_judge_and_never_as_all_clear(self):
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        self.sexton.repos[REPO] = None
        out = self.run_at(NIGHT2)
        self.assertEqual((out["status"], out["material"], out["woke"]), ("partial", 0, False))
        self.assertEqual(self.wake.infos, [])
        brief = jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))
        self.assertEqual(brief["kind"], "quiet")
        self.assertNotIn("The graves are as you left them", brief["summary"])
        self.assertIn("hsiddhu2/sexton-demo could not be read tonight", brief["summary"])
        (item,) = brief["unreadable"]
        self.assertEqual((item["label"], item["package"], item["kind"]), ("hsiddhu2/sexton-demo", "*", "target-unavailable"))
        self.assertTrue(item["at"])
        changes = jload(os.path.join(self.data, "snapshots", "changes-2026-11-28-1.json"))
        self.assertEqual((changes["material"], len(changes["unreadable"])), ([], 1))

    def test_a_reason_that_ends_in_a_period_is_quoted_with_exactly_one(self):
        # Seen on a real gateway on 30 Nov 2026: "The repository may not exist or may be private.." on the page.
        from vigil import sexton_run

        self.assertEqual(sexton_run.ScanFailure("package.json was not found. The repository may not exist or may be private.").reason, "package.json was not found. The repository may not exist or may be private")
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        self.sexton.repos[REPO] = None
        self.run_at(NIGHT2)
        texts = [l["text"] for l in read_log(self.data)] + [jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))["summary"]]
        self.assertFalse([t for t in texts if ".." in t], texts)

    def test_a_round_with_a_real_change_and_an_unreadable_target_sends_only_the_real_change(self):
        other = "https://github.com/example-owner/second"
        self.sexton.repos[other] = [sexton_package("alpha", "1.0.0")]
        set_config(self.data, repositories=[REPO, other])
        self.run_at(NIGHT1)
        self.sexton.repos[REPO] = None
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        out = self.run_at(NIGHT2)
        self.assertTrue(out["woke"])
        judge_input = jload(os.path.join(self.data, "evidence", "2026-11-28-1", "judge-input.json"))
        self.assertEqual([(c["target"], c["targetLabel"], c["kind"]) for c in judge_input["changes"]], [("repo-example-owner-second", "example-owner/second", "state-changed")])
        self.assertEqual([(u["label"], u["kind"]) for u in judge_input["unreadable"]], [("hsiddhu2/sexton-demo", "target-unavailable")])

    def test_the_writer_not_running_leaves_the_files_and_starts_no_second_round(self):
        set_config(self.data, repositories=[REPO])
        idle = lambda seconds: None
        self.writer = idle
        out = self.run_at(NIGHT1)
        self.assertTrue(out["pending"])
        self.assertTrue(any("Writer not running" in l["text"] for l in self.read_staged_logs()))
        again = self.run_at("2026-11-27T07:00:00Z")
        self.assertEqual(again["reason"], "pending")
        self.assertEqual([n for n in os.listdir(os.path.join(self.data, "staging")) if n.startswith("2026-11-27-")], ["2026-11-27-1"])

    def read_staged_logs(self):
        out = []
        for name in os.listdir(os.path.join(self.data, "staging")):
            path = os.path.join(self.data, "staging", name, "nightlog.json")
            if os.path.exists(path):
                out.extend(jload(path))
        return out

    def test_a_damaged_config_stops_the_round_and_says_why_once(self):
        with open(os.path.join(self.data, "config", "config.json"), "w") as handle:
            handle.write("{ broken")
        self.assertEqual(self.run_at(NIGHT1)["reason"], "config")
        self.writer(0)
        self.assertEqual(self.sexton.calls, [])
        self.assertEqual(len([l for l in read_log(self.data) if "did not start" in l["text"]]), 1)
        self.run_at("2026-11-27T07:00:00Z")
        self.writer(0)
        self.assertEqual(len([l for l in read_log(self.data) if "did not start" in l["text"]]), 1)

    def test_nothing_to_watch_is_a_line_not_a_round(self):
        set_config(self.data)
        self.assertEqual(self.run_at(NIGHT1)["reason"], "nothing to watch")

    def test_the_repository_cap_is_said(self):
        urls = ["https://github.com/o/r%d" % i for i in range(23)]
        for url in urls:
            self.sexton.repos[url] = [sexton_package("p", "1.0.0")]
        set_config(self.data, repositories=urls)
        self.run_at(NIGHT1)
        self.assertTrue(any("limit of 20 repositories" in l["text"] for l in read_log(self.data)))
        self.assertEqual(len([c for c in self.sexton.calls if "scan" in c]), 20)

    def test_every_scan_is_given_at_most_the_time_left(self):
        urls = ["https://github.com/o/r%d" % i for i in range(4)]
        for url in urls:
            self.sexton.repos[url] = [sexton_package("p", "1.0.0")]
        set_config(self.data, repositories=urls)
        env = self.env()
        seen = []
        original = self.sexton.run

        def slow(argv, timeout, cwd=None):
            seen.append(timeout)
            env.tick["t"] += 400
            return original(argv, timeout, cwd)

        env.runner = type("R", (), {"run": staticmethod(slow)})()
        rounds.execute(env)
        used = 0
        for timeout in seen:
            self.assertLessEqual(used + timeout, rounds.TIME_LIMIT_SECONDS)
            used += 400
        manifest = jload(os.path.join(ROOT, "app.json"))
        job = next(j for j in manifest["crons"] if j["name"] == "sexton-vigil-rounds")
        self.assertEqual(rounds.JOB_SECONDS, job["timeout"])
        self.assertLessEqual(rounds.TIME_LIMIT_SECONDS + rounds.WRITER_WAIT_SECONDS + rounds.WAKE_MARGIN_SECONDS, job["timeout"])

    def test_the_time_limit_gives_a_partial_round(self):
        urls = ["https://github.com/o/r%d" % i for i in range(3)]
        for url in urls:
            self.sexton.repos[url] = [sexton_package("p", "1.0.0")]
        set_config(self.data, repositories=urls)
        env = self.env()
        original = self.sexton.run

        def slow(argv, timeout, cwd=None):
            env.tick["t"] += 1000
            return original(argv, timeout, cwd)

        env.runner = type("R", (), {"run": staticmethod(slow)})()
        out = rounds.execute(env)
        self.assertEqual(out["status"], "partial")
        self.assertTrue(any("time limit" in l["text"] for l in read_log(self.data)))


class WorkspaceRound(Setup):
    def write_mcp(self, servers):
        write_json(os.path.join(self.home, ".kiro", "settings", "mcp.json"), {"mcpServers": servers})

    def test_npm_packages_are_scanned_from_a_throwaway_folder_and_the_rest_are_not(self):
        self.write_mcp(
            {
                "notes": {"command": "npx", "args": ["-y", "demo-notes@1.2.3"], "env": {"K": "v"}},
                "fresh": {"command": "npx", "args": ["-y", "demo-fresh@latest"]},
                "fetch": {"command": "uvx", "args": ["mcp-server-fetch"]},
                "local": {"command": "node", "args": ["/x/y.js"]},
            }
        )
        self.sexton.registry["demo-fresh@latest"] = "4.5.6"
        set_config(self.data, workspaceTarget=True)
        out = self.run_at(NIGHT1)
        self.assertEqual(out["status"], "complete")
        scans = [c for c in self.sexton.calls if "scan" in c]
        self.assertEqual(len(scans), 1)
        self.assertIn("throwaway", scans[0][scans[0].index("scan") + 1])
        snapshot = snap.decode(slurp(os.path.join(self.data, "snapshots", "snapshot-2026-11-27-1.json")))
        target = snapshot["targets"][0]
        self.assertEqual({(p["name"], p["version"], p["versionSource"]) for p in target["packages"]}, {("demo-notes", "1.2.3", "declared"), ("demo-fresh", "4.5.6", "registry-today")})
        self.assertEqual({(n["server"], n["label"]) for n in target["notNpm"]}, {("fetch", "not an npm package"), ("local", "not an npm package")})
        self.assertNotIn("fetch", [p["name"] for p in target["packages"]])
        self.assertEqual([c for c in self.sexton.calls if c[:2] == ["npm", "view"]], [["npm", "view", "demo-fresh@latest", "version", "--json"]])

    def test_a_workspace_with_no_npm_package_is_ok_and_empty_and_calls_nothing(self):
        self.write_mcp({"fetch": {"command": "uvx", "args": ["x"]}})
        set_config(self.data, workspaceTarget=True)
        out = self.run_at(NIGHT1)
        self.assertEqual(out["status"], "complete")
        self.assertEqual(self.sexton.calls, [])
        self.assertTrue(any("0 npm package(s) to scan. 1 server(s) not an npm package" in l["text"] for l in read_log(self.data)))

    def test_an_unresolved_package_makes_the_round_partial_and_is_not_scanned_as_latest(self):
        self.write_mcp({"a": {"command": "npx", "args": ["gone-pkg@latest"]}, "b": {"command": "npx", "args": ["good@1.0.0"]}})
        set_config(self.data, workspaceTarget=True)
        out = self.run_at(NIGHT1)
        self.assertEqual(out["status"], "partial")
        snapshot = snap.decode(slurp(os.path.join(self.data, "snapshots", "snapshot-2026-11-27-1.json")))
        self.assertEqual([p["name"] for p in snapshot["targets"][0]["packages"]], ["good"])
        self.assertEqual(snapshot["targets"][0]["unresolved"][0]["name"], "gone-pkg")

    def test_a_package_that_cannot_be_looked_up_tonight_is_not_a_removal(self):
        self.write_mcp({"a": {"command": "npx", "args": ["demo-fresh@latest"]}, "b": {"command": "npx", "args": ["good@1.0.0"]}})
        self.sexton.registry["demo-fresh@latest"] = "1.0.0"
        set_config(self.data, workspaceTarget=True)
        self.run_at(NIGHT1)
        del self.sexton.registry["demo-fresh@latest"]
        out = self.run_at(NIGHT2)
        changes = jload(os.path.join(self.data, "snapshots", "changes-2026-11-28-1.json"))["changes"]
        self.assertEqual([(c["package"], c["kind"]) for c in changes], [("demo-fresh", "package-unavailable")])
        self.assertEqual(out["status"], "partial")

    def test_a_workspace_where_nothing_resolves_is_unavailable_not_empty(self):
        self.write_mcp({"a": {"command": "npx", "args": ["gone@latest"]}})
        set_config(self.data, workspaceTarget=True)
        out = self.run_at(NIGHT1)
        snapshot = snap.decode(slurp(os.path.join(self.data, "snapshots", "snapshot-2026-11-27-1.json")))
        self.assertEqual((out["status"], snapshot["targets"][0]["status"]), ("partial", "unavailable"))

    def test_the_package_cap_is_said(self):
        servers = {"s%03d" % i: {"command": "npx", "args": ["pkg%03d@1.0.0" % i]} for i in range(103)}
        self.write_mcp(servers)
        set_config(self.data, workspaceTarget=True)
        self.run_at(NIGHT1)
        self.assertTrue(any("limit of 100 packages" in l["text"] for l in read_log(self.data)))

    def test_a_missing_source_is_a_line_that_names_the_kind(self):
        set_config(self.data, workspaceTarget=True)
        self.run_at(NIGHT1)
        text = " ".join(l["text"] for l in read_log(self.data))
        self.assertIn("user MCP file: not found", text)
        self.assertNotIn(self.home, text)

    def test_p10_no_secret_reaches_a_staged_or_stored_file_or_the_log(self):
        r = gen.rng(77)
        for run in range(40):
            self.setUp()
            secrets = ["sec%d%s" % (run, "".join(r.choice("abcdefghij0123456789") for _ in range(24))) for _ in range(3)]
            self.write_mcp(
                {
                    "a": {"command": "npx", "args": ["--token", secrets[0], "pkgone@1.0.0"], "env": {"K": secrets[1]}},
                    "b": {"command": "npx", "args": ["-y", "pkgtwo@1.0.0", "--api-key=" + secrets[0]], "env": {"K": secrets[2]}, "headers": {"A": secrets[1]}},
                    "c": {"url": "https://u:" + secrets[2] + "@example.invalid/", "headers": {"A": secrets[0]}},
                }
            )
            set_config(self.data, workspaceTarget=True)
            self.run_at(NIGHT1)
            text = ""
            for path in all_files(self.data):
                text += slurp(path, errors="replace")
            for secret in secrets:
                self.assertNotIn(secret, text)
            shutil.rmtree(os.path.dirname(self.data))


class NoModelCall(Setup):
    """P5. The job makes no model call. Whatever it starts is `sexton` or `npm view`."""

    def test_the_manifest_gives_the_rounds_job_no_agent(self):
        manifest = jload(os.path.join(ROOT, "app.json"))
        job = next(j for j in manifest["crons"] if j["name"] == "sexton-vigil-rounds")
        self.assertNotIn("agent", job)
        self.assertIn("script", job)

    def test_no_script_module_can_open_a_socket(self):
        banned = {"socket", "http", "urllib", "ssl", "requests", "asyncio", "ftplib", "smtplib", "xmlrpc", "websocket", "websockets"}
        root = os.path.join(ROOT, "scripts")
        seen = 0
        for base, _, names in os.walk(root):
            for name in names:
                if not name.endswith(".py"):
                    continue
                seen += 1
                tree = ast.parse(slurp(os.path.join(base, name)))
                for node in ast.walk(tree):
                    modules = []
                    if isinstance(node, ast.Import):
                        modules = [a.name.split(".")[0] for a in node.names]
                    elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                        modules = [node.module.split(".")[0]]
                    for module in modules:
                        self.assertNotIn(module, banned, "%s imports %s" % (name, module))
        self.assertGreater(seen, 10)

    def test_every_process_the_job_starts_is_sexton_or_npm_view_across_many_rounds(self):
        r = gen.rng(55)
        for run in range(gen.RUNS):
            self.setUp()
            self.write_servers(r)
            command = r.choice(["sexton", "npx --yes sexton@0.1.0"])
            set_config(self.data, repositories=[REPO] if r.random() < 0.7 else [], workspaceTarget=True, sexton={"command": command})
            for night in (NIGHT1, NIGHT2):
                for name in ("alpha", "beta"):
                    self.sexton.overrides[name] = {"state": r.choice(snap.STATES)}
                self.run_at(night)
            for call in self.sexton.calls:
                is_sexton = call[0] == "sexton" or call[:3] == ["npx", "--yes", "sexton@0.1.0"]
                self.assertTrue(is_sexton or call[:2] == ["npm", "view"], call)
                if is_sexton:
                    self.assertIn("scan", call)
            shutil.rmtree(os.path.dirname(self.data))

    def write_servers(self, r):
        servers = {}
        for i in range(r.randint(0, 4)):
            servers["s%d" % i] = {"command": r.choice(["npx", "uvx", "node"]), "args": ["-y", "pkg%d@%s" % (i, r.choice(["1.0.0", "latest"]))]}
        write_json(os.path.join(self.home, ".kiro", "settings", "mcp.json"), {"mcpServers": servers})
        self.sexton.registry.update({"pkg%d@latest" % i: "3.0.0" for i in range(5)})

    def test_a_quiet_round_calls_nothing_that_could_be_a_model(self):
        class Tripwire:
            called = 0

            def __call__(self, info):
                Tripwire.called += 1
                raise AssertionError("the Judge was woken on a quiet night")

        set_config(self.data, repositories=[REPO])
        self.wake = Tripwire()
        self.run_at(NIGHT1)
        self.run_at(NIGHT2)
        self.assertEqual(Tripwire.called, 0)

    def test_the_tripwire_does_fire_when_a_material_change_wakes_the_judge(self):
        class Tripwire:
            def __call__(self, info):
                raise AssertionError("woken")

        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        self.wake = Tripwire()
        out = self.run_at(NIGHT2)
        self.assertFalse(out["woke"])
        marker = jload(os.path.join(self.data, "runtime", "woke-2026-11-28-1.json"))
        self.assertTrue(marker["failed"], "the wake path ran, so a quiet-night pass above is meaningful")

    def test_the_job_writes_only_staging_and_runtime(self):
        set_config(self.data, repositories=[REPO])
        before = {p for p in all_files(self.data)}
        env = make_env(self.data, self.home, self.sexton, self.clock, lambda s: None, self.wake)
        self.clock.set(NIGHT1)
        rounds.execute(env)
        new = {os.path.relpath(p, self.data).split(os.sep)[0] for p in all_files(self.data) if p not in before}
        self.assertLessEqual(new, {"staging", "runtime"})


class Lock(unittest.TestCase):
    def test_p8_at_most_one_of_many_concurrent_starts_gets_the_lock(self):
        data, _ = temp_dirs()
        path = os.path.join(data, "runtime", "round.lock")
        for trial in range(gen.RUNS):
            winners = []
            barrier = threading.Barrier(6)

            def worker(n):
                barrier.wait()
                got = locking.acquire(path, 1000.0 + trial, "t%d" % n)
                if got:
                    winners.append(got)

            threads = [threading.Thread(target=worker, args=(n,)) for n in range(6)]
            [t.start() for t in threads]
            [t.join() for t in threads]
            self.assertEqual(len(winners), 1)
            winners[0].release()
            self.assertFalse(os.path.exists(path))

    def test_p8_many_starters_racing_over_a_stale_lock_give_one_winner(self):
        data, _ = temp_dirs()
        path = os.path.join(data, "runtime", "round.lock")
        for trial in range(gen.RUNS):
            write_json(path, {"startedAt": 0, "token": "dead"})
            winners = []
            barrier = threading.Barrier(6)

            def worker(n):
                barrier.wait()
                got = locking.acquire(path, 100000.0, "t%d" % n)
                if got:
                    winners.append(got)

            threads = [threading.Thread(target=worker, args=(n,)) for n in range(6)]
            [t.start() for t in threads]
            [t.join() for t in threads]
            self.assertEqual(len(winners), 1, trial)
            winners[0].release()
            self.assertFalse(os.path.exists(path))

    def test_a_half_written_lock_is_stale_after_40_minutes(self):
        data, _ = temp_dirs()
        path = os.path.join(data, "runtime", "round.lock")
        open(path, "w").close()
        self.assertTrue(locking.is_held(path, 0))
        old = __import__("time").time() - 41 * 60
        os.utime(path, (old, old))
        self.assertFalse(locking.is_held(path, 0))
        self.assertIsNotNone(locking.acquire(path, 0, "new"))

    def test_the_lock_is_gone_after_an_exception(self):
        data, home = temp_dirs()
        set_config(data, repositories=[REPO])

        class Boom:
            def run(self, argv, timeout, cwd=None):
                raise RuntimeError("boom")

        clock = clock_at(NIGHT1)
        env = make_env(data, home, Boom(), clock, lambda s: None)
        with self.assertRaises(RuntimeError):
            rounds.execute(env)
        self.assertFalse(os.path.exists(os.path.join(data, "runtime", "round.lock")))

    def test_a_held_lock_stops_a_second_round_and_a_stale_one_does_not(self):
        data, home = temp_dirs()
        set_config(data, repositories=[REPO])
        sexton = FakeSexton()
        sexton.repos[REPO] = [sexton_package("a", "1.0.0")]
        clock = clock_at(NIGHT1)
        held = locking.acquire(os.path.join(data, "runtime", "round.lock"), clock.now().timestamp(), "other")
        self.assertEqual(rounds.execute(make_env(data, home, sexton, clock, WriterByHand(data)))["reason"], "not due")
        held.release()
        stale = locking.acquire(os.path.join(data, "runtime", "round.lock"), clock.now().timestamp() - 3 * 3600, "old")
        self.assertIsNotNone(stale)
        out = rounds.execute(make_env(data, home, sexton, clock, WriterByHand(data)))
        self.assertTrue(out["ran"])

    def test_a_marker_with_the_lock_held_does_not_start_a_second_round(self):
        data, home = temp_dirs()
        set_config(data, repositories=[REPO])
        clock = clock_at(NIGHT1)
        write_json(os.path.join(data, "runtime", "request.json"), {})
        held = locking.acquire(os.path.join(data, "runtime", "round.lock"), clock.now().timestamp(), "other")
        out = rounds.execute(make_env(data, home, FakeSexton(), clock, WriterByHand(data)))
        self.assertEqual(out["reason"], "lock")
        held.release()


class DemoMode(Setup):
    def test_demo_mode_writes_one_line_and_does_nothing_else(self):
        out = self.run_at(NIGHT1)
        self.assertEqual(out["reason"], "demo")
        self.assertEqual(self.sexton.calls, [])
        self.writer(0)
        self.run_at("2026-11-27T07:00:00Z")
        self.writer(0)
        lines = [l for l in read_log(self.data) if l["text"] == rounds.DEMO_TEXT]
        self.assertEqual(len(lines), 1)
        self.assertEqual(os.listdir(os.path.join(self.data, "evidence")), [])


class WithTheRealWriter(Setup):
    """The Python job and the Node Writer agree on the files. A fake Judge answers through the Writer's intake."""

    def test_a_round_two_nights_and_a_judge_brief_through_the_real_writer(self):
        set_config(self.data, repositories=[REPO])
        self.writer = RealWriter(self.data)
        first = self.run_at(NIGHT1)
        self.assertEqual((first["status"], first["pending"]), ("complete", False), self.writer.outputs)
        self.sexton.overrides["alpha"] = {"state": "Dead", "signals": sexton_package("alpha", "1.0.0", deprecated=sig("deprecated", True))["signals"]}
        second = self.run_at(NIGHT2)
        self.assertEqual((second["material"], second["woke"], second["pending"]), (1, True, False), self.writer.outputs)
        judge_input = jload(os.path.join(self.data, "evidence", "2026-11-28-1", "judge-input.json"))
        change = judge_input["changes"][0]
        cited = change["signals"][0]
        brief = {
            "night": "2026-11-28",
            "entries": [{"changeId": change["id"], "verdict": "watch", "reason": "It is now deprecated.", "signal": cited["name"], "sourceUrl": cited["source"], "fetchedAt": cited["fetchedAt"]}],
            "summary": "One thing changed.",
        }
        write_json(os.path.join(self.data, "staging", "2026-11-28-1", "brief-2026-11-28.json"), brief)
        self.writer("later")
        stored = jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))
        self.assertEqual((stored["writtenBy"], stored["entries"][0]["verdict"]), ("judge", "watch"))


if __name__ == "__main__":
    unittest.main()
