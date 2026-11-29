"""First look and Quiet night Briefs. Property P16. Requirements 6.4, 7.5, 9.6 and 9.7."""
import json
import os
import unittest

from test import gen
from test.fakes import FakeSexton, RealWriter, WriterByHand, make_env, set_config, sexton_package, sig, temp_dirs, write_json
from test.scripts.vigil.test_round import NIGHT1, NIGHT2, REPO, clock_at, jload
from vigil import brief_template, rounds, snapshot as snap

QUIET_WORDS = ("Quiet night", brief_template.QUIET_LINE, "Nothing rose", "all clear", "healthy", "nothing to worry")
INFO = {"endedAt": "2026-11-28T06:05:00Z", "status": "complete"}


class FirstLookProperty(unittest.TestCase):
    def test_p16_a_first_night_lists_every_bad_package_with_proof_and_never_sounds_quiet(self):
        r = gen.rng(1616)
        listed_total = 0
        for _ in range(gen.RUNS):
            snapshot = gen.gen_snapshot(r, unavailable_chance=0.2)
            parts = [brief_template.first_look_part(t) for t in snapshot["targets"]]
            brief = brief_template.first_look_brief("2026-11-28", "2026-11-28-1", INFO, {"targets": len(parts)}, parts)
            self.assertEqual(brief["kind"], "first-look")
            self.assertEqual(brief["entries"], [])
            for word in QUIET_WORDS:
                self.assertNotIn(word.lower(), brief["summary"].lower())
            self.assertIn("Changes are reported from the next night.", brief["summary"])
            for target, part in zip(snapshot["targets"], brief["firstLook"]):
                if target["status"] != "ok":
                    self.assertEqual(part["packages"], [])
                    self.assertIn("could not be read", brief["summary"])
                    continue
                bad = {p["name"] for p in target["packages"] if p["state"] in ("Possessed", "Dead", "Haunted")}
                self.assertEqual({p["name"] for p in part["packages"]}, bad)
                listed_total += len(bad)
                for p in part["packages"]:
                    source = next(x for x in target["packages"] if x["name"] == p["name"])
                    self.assertEqual(p["reason"], source["reason"][:300])
                    for proof in p["proof"]:
                        signal = source["signals"][proof["signal"]]
                        self.assertTrue(signal["available"])
                        self.assertEqual((proof["source"], proof["fetchedAt"]), (signal["source"], signal["fetchedAt"]))
                ranks = [snap.STATE_RANK[p["state"]] for p in part["packages"]]
                self.assertEqual(ranks, sorted(ranks), "Possessed first, then Dead, then Haunted")
        self.assertGreater(listed_total, 50, "the generator reached bad packages")

    def test_p16_mixed_rounds_never_name_an_unread_target_as_unchanged(self):
        r = gen.rng(1619)
        ran = 0
        for _ in range(gen.RUNS):
            data, home = temp_dirs()
            sexton = FakeSexton()
            urls = ["https://github.com/example-owner/r%d" % i for i in range(3)]
            for url in urls:
                sexton.repos[url] = [sexton_package("p", "1.0.0", r.choice(snap.STATES)), sexton_package("q", "2.0.0", advisories=sig("advisories", None, available=r.random() < 0.7))]
            first = r.sample(urls, r.randint(1, 2))
            set_config(data, repositories=first)
            clock = clock_at(NIGHT1)
            rounds.execute(make_env(data, home, sexton, clock, WriterByHand(data)))
            for url in urls:
                if r.random() < 0.3:
                    sexton.repos[url] = None
            set_config(data, repositories=urls)
            clock.set(NIGHT2)
            rounds.execute(make_env(data, home, sexton, clock, WriterByHand(data)))
            path = os.path.join(data, "snapshots", "brief-2026-11-28-1.json")
            if not os.path.exists(path):
                continue
            brief = jload(path)
            snapshot = jload(os.path.join(data, "snapshots", "snapshot-2026-11-28-1.json"))
            unread = [t["label"] for t in snapshot["targets"] if t["status"] != "ok"]
            if brief["kind"] != "first-look":
                continue
            ran += 1
            named = brief["summary"].split("nothing that matters changed in ")[-1].split(".")[0] if "nothing that matters changed in " in brief["summary"] else ""
            for label in unread:
                self.assertNotIn(label, named)
            for part in brief["firstLook"]:
                if part["status"] == "ok" and part["unreadPackages"]:
                    self.assertIn("could not be read", brief["summary"])
        self.assertGreater(ran, 20)

    def test_p16_a_quiet_night_never_says_a_package_is_healthy(self):
        r = gen.rng(1617)
        for _ in range(gen.RUNS):
            counts = {"targets": r.randint(1, 4), "packages": r.randint(0, 50), "unavailable": r.choice([0, 0, 1]), "unreadSignals": r.choice([0, 0, 2])}
            brief = brief_template.quiet_brief("2026-11-28", "2026-11-28-2", INFO, counts, r.choice([None, "2026-11-27"]))
            text = brief["summary"].lower()
            self.assertEqual(brief["kind"], "quiet")
            self.assertEqual(brief["firstLook"], [])
            self.assertIn("nothing that matters changed", text)
            for word in ("healthy", "no dead", "none possessed", "nothing rose", "all clear", "safe"):
                self.assertNotIn(word, text)
            if counts["unavailable"] or counts["unreadSignals"]:
                self.assertNotIn(brief_template.QUIET_LINE.lower(), text)

    def test_p2_both_templates_are_deterministic(self):
        r = gen.rng(1618)
        snapshot = gen.gen_snapshot(r)
        parts = [brief_template.first_look_part(t) for t in snapshot["targets"]]
        self.assertEqual(brief_template.first_look_brief("n", "i", INFO, {}, parts), brief_template.first_look_brief("n", "i", INFO, {}, parts))
        self.assertEqual(brief_template.quiet_brief("n", "i", INFO, {}, "x"), brief_template.quiet_brief("n", "i", INFO, {}, "x"))

    def test_a_part_with_unread_signals_never_says_none_plainly(self):
        target = {"id": "t", "kind": "repository", "label": "t", "status": "ok", "packages": [sexton_package("a", "1.0.0", advisories=sig("advisories", None, available=False))]}
        part = brief_template.first_look_part(target)
        self.assertEqual(part["unreadPackages"], 1)
        text = brief_template.first_look_brief("n", "i", INFO, {}, [part])["summary"]
        self.assertIn("from what could be read", text)
        self.assertIn("could not be read", text)

    def test_state_proof_cites_the_signal_behind_each_state(self):
        dead = sexton_package("a", "1.0.0", "Dead", deprecated=sig("deprecated", True))
        self.assertEqual([p["signal"] for p in brief_template.state_proof(dict(dead, version="1.0.0"))], ["deprecated"])
        haunted = sexton_package("b", "1.0.0", "Haunted")
        self.assertEqual([p["signal"] for p in brief_template.state_proof(haunted)], ["advisories"])
        possessed = sexton_package("c", "1.0.0", "Possessed", newInstallScript=sig("newInstallScript", [{"version": "1.0.0"}]))
        self.assertEqual([p["signal"] for p in brief_template.state_proof(possessed)], ["newInstallScript"])
        unread = sexton_package("d", "1.0.0", "Haunted", advisories=sig("advisories", None, available=False))
        self.assertEqual(brief_template.state_proof(unread), [])


class FirstLookRound(unittest.TestCase):
    def setUp(self):
        self.data, self.home = temp_dirs()
        self.sexton = FakeSexton()
        self.sexton.repos[REPO] = [
            sexton_package("alpha", "1.0.0"),
            sexton_package("gone", "0.1.0", "Dead", deprecated=sig("deprecated", True)),
            sexton_package("ghost", "2.0.0", "Haunted", advisories=sig("advisories", [{"id": "X-1", "severity": "High", "summary": "s"}])),
        ]
        self.clock = clock_at(NIGHT1)

    def run_at(self, iso, writer=None):
        self.clock.set(iso)
        return rounds.execute(make_env(self.data, self.home, self.sexton, self.clock, writer or WriterByHand(self.data)))

    def test_the_first_round_writes_a_first_look_brief_and_the_second_a_quiet_one(self):
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        first = jload(os.path.join(self.data, "snapshots", "brief-2026-11-27-1.json"))
        self.assertEqual(first["kind"], "first-look")
        self.assertEqual([(p["name"], p["state"]) for p in first["firstLook"][0]["packages"]], [("gone", "Dead"), ("ghost", "Haunted")])
        self.assertNotIn("Quiet night", first["summary"])
        self.run_at(NIGHT2)
        second = jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))
        self.assertEqual(second["kind"], "quiet")
        self.assertIn("since the round of 2026-11-27", second["summary"])

    def test_a_new_target_beside_a_known_one_gets_a_first_look_part_and_the_other_is_named(self):
        other = "https://github.com/example-owner/other"
        self.sexton.repos[other] = [sexton_package("p", "1.0.0", "Dead", deprecated=sig("deprecated", True))]
        set_config(self.data, repositories=[REPO])
        self.run_at(NIGHT1)
        set_config(self.data, repositories=[REPO, other])
        self.run_at(NIGHT2)
        brief = jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))
        self.assertEqual(brief["kind"], "first-look")
        self.assertEqual([p["target"] for p in brief["firstLook"]], ["repo-example-owner-other"])
        self.assertIn("nothing that matters changed in hsiddhu2/sexton-demo", brief["summary"])

    def test_the_real_writer_stores_the_first_look_brief_and_keeps_it_beside_a_judged_one(self):
        set_config(self.data, repositories=[REPO])
        writer = RealWriter(self.data)
        out = self.run_at(NIGHT1, writer)
        self.assertFalse(out["pending"], writer.outputs)
        stored = jload(os.path.join(self.data, "snapshots", "brief-2026-11-27-1.json"))
        self.assertEqual((stored["kind"], len(stored["firstLook"][0]["packages"])), ("first-look", 2))
        other = "https://github.com/example-owner/other"
        self.sexton.repos[other] = [sexton_package("p", "1.0.0", "Dead", deprecated=sig("deprecated", True))]
        self.sexton.overrides["alpha"] = {"state": "Dead"}
        set_config(self.data, repositories=[REPO, other])
        out = self.run_at(NIGHT2, writer)
        self.assertTrue(out["woke"])
        judge_input = jload(os.path.join(self.data, "evidence", "2026-11-28-1", "judge-input.json"))
        self.assertEqual([p["target"] for p in judge_input["firstLook"]], ["repo-example-owner-other"])
        write_json(os.path.join(self.data, "staging", "2026-11-28-1", "brief-2026-11-28.json"), {"night": "2026-11-28", "entries": [], "summary": "s"})
        writer("later")
        judged = jload(os.path.join(self.data, "snapshots", "brief-2026-11-28-1.json"))
        self.assertEqual(judged["kind"], "judged")
        self.assertEqual([p["target"] for p in judged["firstLook"]], ["repo-example-owner-other"])


if __name__ == "__main__":
    unittest.main()
