"""Seed data. Requirements 2.1, 2.6, 12.1 and 12.2. Property P6 for the nightly job: Demo mode makes no network call."""
import hashlib
import json
import os
import re
import socket
import subprocess
import unittest
from unittest import mock

from test import ROOT
from test.fakes import Clock, make_env, temp_dirs
from vigil import diff, snapshot as snap

SEED = os.path.join(ROOT, "seed")
# SHA-256 of the two replay files as Sexton publishes them in its repository (packages/web/public/replay).
REPLAY_SHA256 = {
    "axios.json": "46664d1b205828ac19383ff6bd3a4a4666e97fb3e5afaa4681627bbf30e1c515",
    "keyv.json": "ddfb05925eb90b4de3e791b01e61e44cce62cb323f8c14c6a64824b0a3208206",
}


def load(name):
    with open(os.path.join(SEED, name), encoding="utf-8") as handle:
        return json.load(handle)


class ReplayFiles(unittest.TestCase):
    def test_the_replays_are_sextons_files_unchanged(self):
        for name, digest in REPLAY_SHA256.items():
            with open(os.path.join(SEED, "replay", name), "rb") as handle:
                self.assertEqual(hashlib.sha256(handle.read()).hexdigest(), digest, name)

    def test_the_seed_readme_names_the_source_file_of_each_replay(self):
        with open(os.path.join(SEED, "README.md"), encoding="utf-8") as handle:
            text = handle.read()
        for name, digest in REPLAY_SHA256.items():
            self.assertIn("packages/web/public/replay/" + name, text)
            self.assertIn(digest, text)

    def test_every_time_in_the_seeded_demo_is_not_taken_from_a_replay(self):
        # The demo night is made up. It must not borrow a replay's dates, so nothing reads as a replay fact.
        replay_text = ""
        for name in REPLAY_SHA256:
            with open(os.path.join(SEED, "replay", name), encoding="utf-8") as handle:
                replay_text += handle.read()
        demo = json.dumps([load("brief.json"), load("changes.json"), load("nightlog.json"), load("targets.json")])
        for stamp in set(re.findall(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}", demo)):
            self.assertNotIn(stamp, replay_text)


class DemoSeed(unittest.TestCase):
    def test_the_brief_has_one_entry_of_each_verdict_with_proof(self):
        brief = load("brief.json")
        self.assertEqual(sorted(e["verdict"] for e in brief["entries"]), ["alarm", "ignore", "watch"])
        changes = {c["id"]: c for c in load("changes.json")["changes"]}
        for entry in brief["entries"]:
            change = changes[entry["changeId"]]
            self.assertTrue(any(s["name"] == entry["signal"] and s["source"] == entry["sourceUrl"] and s["fetchedAt"] == entry["fetchedAt"] for s in change["signals"]))
        self.assertTrue(brief["keptQuiet"])

    def test_the_targets_are_valid_snapshot_targets(self):
        targets = load("targets.json")
        snap.validate({"schema": 1, "night": "2026-11-27", "round": {"id": "2026-11-27-1", "status": "complete"}, "targets": targets})

    def test_the_workspace_shows_npm_packages_behind_mcp_servers_and_the_rest_as_not_npm(self):
        workspace = next(t for t in load("targets.json") if t["kind"] == "workspace")
        self.assertTrue(workspace["packages"])
        for package in workspace["packages"]:
            self.assertTrue(package["usedBy"])
        self.assertTrue(workspace["notNpm"])
        names = {p["name"] for p in workspace["packages"]}
        for item in workspace["notNpm"]:
            self.assertEqual(item["label"], "not an npm package")
            self.assertNotIn(item["server"], names)

    def test_the_change_ids_are_what_diff_would_compute(self):
        for change in load("changes.json")["changes"]:
            self.assertEqual(change["id"], diff.change_id(change["target"], change["package"], change["kind"], change["from"], change["to"]))

    def test_every_seeded_signal_has_a_source_and_time_and_names_no_real_registry(self):
        text = json.dumps(load("targets.json"))
        self.assertNotIn("registry.npmjs.org", text)
        for target in load("targets.json"):
            for package in target["packages"]:
                self.assertTrue(package["name"].startswith("@demo/"))
                for signal in package["signals"].values():
                    self.assertTrue(signal["source"].startswith("seed:"))
                    self.assertTrue(signal["fetchedAt"])


class DemoNightlyJob(unittest.TestCase):
    """P6 for the nightly job: with sockets and process starts made to fail, a Demo mode run still finishes."""

    def test_p6_demo_mode_nightly_job_makes_no_network_call_and_starts_no_process(self):
        import sys

        sys.path.insert(0, os.path.join(ROOT, "scripts"))
        import nightly

        attempts = []

        def refuse(*args, **kwargs):
            attempts.append(args[:1])
            raise AssertionError("blocked")

        for run in range(100):
            data, home = temp_dirs()
            os.environ["VIGIL_DATA_DIR"] = data
            os.environ["VIGIL_HOME"] = home
            try:
                with mock.patch.object(socket, "socket", refuse), mock.patch.object(socket, "create_connection", refuse), mock.patch.object(socket, "getaddrinfo", refuse), mock.patch.object(subprocess, "run", refuse), mock.patch.object(subprocess, "Popen", refuse), mock.patch.object(os, "system", refuse), mock.patch.object(os, "posix_spawn", refuse), mock.patch.object(os, "posix_spawnp", refuse), mock.patch.object(os, "execv", refuse), mock.patch.object(os, "execvp", refuse), mock.patch.object(os, "fork", refuse):
                    out = nightly.run(None)
            finally:
                del os.environ["VIGIL_DATA_DIR"]
                del os.environ["VIGIL_HOME"]
            self.assertEqual(out["reason"], "demo")
            staged = []
            for name in os.listdir(os.path.join(data, "staging")):
                path = os.path.join(data, "staging", name, "nightlog.json")
                if os.path.exists(path):
                    with open(path, encoding="utf-8") as handle:
                        staged.extend(json.load(handle))
            self.assertEqual([l["text"] for l in staged], ["Demo mode is on. The nightly job did not scan, so there was no round for the Judge."])
            for sub in ("evidence", "snapshots", "config"):
                self.assertEqual(os.listdir(os.path.join(data, sub)), [])
        self.assertEqual(attempts, [])

    def test_p6_control_the_patch_does_catch_a_process_start(self):
        with mock.patch.object(subprocess, "run", lambda *a, **k: (_ for _ in ()).throw(AssertionError("blocked"))):
            with self.assertRaises(AssertionError):
                subprocess.run(["true"])


if __name__ == "__main__":
    unittest.main()
