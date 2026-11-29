"""Pure core: snapshot, diff, gate, waiver, due, brief template.
Properties P1, P2, P3, P7, P9, P15. Requirements 5.2, 6.1 to 6.5, 7.1 to 7.6, 13.2, 14.5, 16.1 to 16.4.
"""
import copy
import unittest
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from test import gen
from vigil import brief_template, diff, due, gate, snapshot as snap, waiver

NOW = datetime(2026, 11, 28, 7, 0, tzinfo=timezone.utc)


def quiet_package(name="p", version="1.0.0", state="Alive"):
    return {"name": name, "version": version, "versionSource": "declared", "state": state, "reason": "r", "signals": {}}


def snapshot_with(packages, round_id="2026-11-27-1", kind="workspace", status="ok", round_status="complete"):
    return {
        "schema": 1,
        "night": round_id[:10],
        "round": {"id": round_id, "trigger": "scheduled", "startedAt": "x", "endedAt": round_id[:10] + "T06:05:00Z", "status": round_status},
        "targets": [{"id": "t", "kind": kind, "label": "t", "status": status, "packages": packages}],
    }


class SnapshotTest(unittest.TestCase):
    def test_roundtrip_and_canonical_text(self):
        r = gen.rng(1)
        for _ in range(gen.RUNS):
            s = gen.gen_snapshot(r)
            text = snap.encode(s)
            self.assertEqual(snap.decode(text), s)
            self.assertEqual(snap.encode(snap.decode(text)), text)

    def test_rejects_bad_shapes(self):
        good = snapshot_with([quiet_package()])
        for mutate in (
            lambda s: s.update(schema=2),
            lambda s: s["round"].update(status="done"),
            lambda s: s["targets"][0]["packages"][0].update(versionSource="latest"),
            lambda s: s["targets"][0]["packages"][0].update(state="Fine"),
            lambda s: s["targets"][0]["packages"].append(quiet_package()),
            lambda s: s["targets"][0].update(status="unavailable"),
        ):
            broken = copy.deepcopy(good)
            mutate(broken)
            with self.assertRaises(snap.SnapshotError):
                snap.validate(broken)
        with self.assertRaises(snap.SnapshotError):
            snap.decode("not json")

    def test_complete_round_cannot_hold_an_unavailable_target(self):
        broken = snapshot_with([], status="unavailable", round_status="complete")
        with self.assertRaises(snap.SnapshotError):
            snap.validate(broken)
        snap.validate(snapshot_with([], status="unavailable", round_status="partial"))


class DiffTest(unittest.TestCase):
    def test_p1_equal_snapshots_give_no_change_and_nothing_passes_the_gate(self):
        r = gen.rng(11)
        for _ in range(gen.RUNS):
            s = gen.gen_snapshot(r)
            self.assertEqual(diff.diff(s, s), [])
            out = gate.gate(diff.diff(s, s), [], NOW)
            self.assertEqual((out["material"], out["keptQuiet"], out["leftOut"]), ([], [], 0))

    def test_p2_diff_and_gate_are_deterministic_and_order_free(self):
        r = gen.rng(12)
        for _ in range(gen.RUNS):
            old = gen.gen_snapshot(r)
            new = gen.evolve(r, old)
            first = diff.diff(old, new)
            self.assertEqual(first, diff.diff(copy.deepcopy(old), copy.deepcopy(new)))
            shuffled = copy.deepcopy(new)
            for target in shuffled["targets"]:
                r.shuffle(target["packages"])
            self.assertEqual(first, diff.diff(old, shuffled))
            self.assertEqual(gate.gate(first, [], NOW), gate.gate(copy.deepcopy(first), [], NOW))
            for change in first:
                self.assertEqual(change["id"], diff.change_id(change["target"], change["package"], change["kind"], change["from"], change["to"]))

    def test_the_change_id_depends_only_on_its_fields(self):
        a = diff.change_id("t", "p", "version-changed", "1.0.0", "1.0.1")
        self.assertEqual(a, diff.change_id("t", "p", "version-changed", "1.0.0", "1.0.1"))
        self.assertNotEqual(a, diff.change_id("t", "p", "version-changed", "1.0.0", "1.0.2"))
        self.assertNotEqual(a, diff.change_id("u", "p", "version-changed", "1.0.0", "1.0.1"))

    def test_p7_an_unavailable_target_is_never_read_as_empty_or_better(self):
        r = gen.rng(13)
        hit = 0
        for _ in range(gen.RUNS):
            old = gen.gen_snapshot(r)
            new = gen.evolve(r, old)
            victim = r.choice(new["targets"])
            victim["status"], victim["packages"], victim["reason"] = "unavailable", [], "scan failed"
            new["round"]["status"] = "partial"
            changes = diff.diff(old, new)
            for change in changes:
                if change["target"] == victim["id"]:
                    self.assertEqual(change["kind"], "target-unavailable")
                    self.assertNotIn(change["kind"], ("removed-package", "state-changed"))
            was_ok = next(t for t in old["targets"] if t["id"] == victim["id"])["status"] == "ok"
            if was_ok:
                hit += 1
                self.assertEqual([c["kind"] for c in changes if c["target"] == victim["id"]], ["target-unavailable"])
            with self.assertRaises(snap.SnapshotError):
                broken = copy.deepcopy(new)
                broken["round"]["status"] = "complete"
                snap.validate(broken)
        self.assertGreater(hit, 20)

    def test_unavailable_before_means_baseline_not_a_comparison(self):
        old = snapshot_with([], status="unavailable", round_status="partial")
        new = snapshot_with([quiet_package()])
        self.assertEqual(diff.diff(old, new), [])

    def test_each_kind_of_change(self):
        old = snapshot_with([quiet_package("a"), quiet_package("gone"), quiet_package("b", state="Restless")])
        a = quiet_package("a", "2.0.0")
        a["signals"] = {"newInstallScript": gen.sig(gen.rng(1), "newInstallScript", [{"version": "2.0.0", "publishTime": "x"}])}
        new_pkg = quiet_package("fresh")
        b = quiet_package("b", state="Dead")
        new = snapshot_with([a, new_pkg, b], round_id="2026-11-28-1")
        kinds = sorted((c["package"], c["kind"]) for c in diff.diff(old, new))
        self.assertEqual(
            kinds,
            [("a", "new-install-script"), ("a", "version-changed"), ("b", "state-changed"), ("fresh", "new-package"), ("gone", "removed-package")],
        )

    def test_an_advisory_is_added_only_when_both_sides_could_be_read(self):
        def with_adv(items, available=True):
            p = quiet_package()
            p["signals"] = {"advisories": {"value": items if available else None, "source": "s", "fetchedAt": "t", "available": available}}
            return p

        adv = [{"id": "X-1", "severity": "High", "summary": "s"}]
        self.assertEqual([c["kind"] for c in diff.diff(snapshot_with([with_adv([])]), snapshot_with([with_adv(adv)], round_id="2026-11-28-1"))], ["advisory-added"])
        self.assertEqual(diff.diff(snapshot_with([with_adv([], False)]), snapshot_with([with_adv(adv)], round_id="2026-11-28-1")), [])
        gone = diff.diff(snapshot_with([with_adv([])]), snapshot_with([with_adv(adv, False)], round_id="2026-11-28-1"))
        self.assertEqual([c["kind"] for c in gone], ["signal-unavailable"])
        self.assertFalse(gate.is_material(gone[0]))

    def test_a_signal_that_was_readable_and_is_not_any_more_is_never_a_clean_night(self):
        old_pkg = quiet_package()
        old_pkg["signals"] = {"maintainerChange": {"value": {"status": "history-sufficient", "events": [{"recent": True}]}, "source": "s", "fetchedAt": "t", "available": True}}
        new_pkg = quiet_package()
        new_pkg["signals"] = {"maintainerChange": {"value": None, "source": "s", "fetchedAt": "t2", "available": False}}
        changes = diff.diff(snapshot_with([old_pkg]), snapshot_with([new_pkg], round_id="2026-11-28-1"))
        self.assertEqual([(c["kind"], c["from"]) for c in changes], [("signal-unavailable", "maintainerChange")])
        brief = brief_template.quiet_brief("2026-11-28", "2026-11-28-1", {"status": "complete"}, {"packages": 1, "targets": 1, "unreadSignals": 1})
        self.assertIn("could not be read tonight", brief["summary"])
        self.assertNotIn("coffee", brief["summary"])

    def test_a_second_install_script_in_a_new_version_is_a_change(self):
        def with_scripts(versions):
            p = quiet_package()
            p["signals"] = {"newInstallScript": {"value": [{"version": v, "publishTime": "x"} for v in versions], "source": "s", "fetchedAt": "t", "available": True}}
            return p

        changes = diff.diff(snapshot_with([with_scripts(["1.0.0"])]), snapshot_with([with_scripts(["1.0.0", "1.1.0"])], round_id="2026-11-28-1"))
        self.assertEqual([(c["kind"], c["to"]) for c in changes], [("new-install-script", "1.1.0")])
        self.assertTrue(gate.is_material(changes[0]))

    def test_round_ten_is_later_than_round_nine(self):
        self.assertLess(snap.round_key("2026-11-28-9"), snap.round_key("2026-11-28-10"))
        new = snapshot_with([quiet_package("a", "3.0.0")], round_id="2026-11-29-1")
        nine = snapshot_with([quiet_package("a", "1.0.0")], round_id="2026-11-28-9")
        ten = snapshot_with([quiet_package("a", "2.0.0")], round_id="2026-11-28-10")
        changes, _ = diff.compare(new, [ten, nine])
        self.assertEqual([(c["from"], c["to"]) for c in changes], [("2.0.0", "3.0.0")])

    def test_the_signal_that_a_change_cites_keeps_its_source_and_time(self):
        old = snapshot_with([quiet_package()])
        p = quiet_package()
        p["signals"] = {"newInstallScript": {"value": [{"version": "1.0.0"}], "source": "https://registry.npmjs.org/p", "fetchedAt": "2026-11-28T00:00:00.000Z", "available": True}}
        change = diff.diff(old, snapshot_with([p], round_id="2026-11-28-1"))[0]
        self.assertEqual((change["signals"][0]["source"], change["signals"][0]["fetchedAt"]), ("https://registry.npmjs.org/p", "2026-11-28T00:00:00.000Z"))

    def test_compare_first_look_and_baseline_choice(self):
        new = snapshot_with([quiet_package("a", "2.0.0")], round_id="2026-11-28-1")
        changes, notes = diff.compare(new, [])
        self.assertEqual(changes, [])
        self.assertIn("first look, nothing to compare", notes[0])
        good = snapshot_with([quiet_package("a", "1.0.0")], round_id="2026-11-26-1")
        partial = snapshot_with([quiet_package("a", "1.5.0")], round_id="2026-11-27-1", round_status="partial")
        changes, notes = diff.compare(new, [good, partial])
        self.assertEqual([(c["from"], c["to"]) for c in changes], [("1.0.0", "2.0.0")])
        self.assertIn("compared with the round of 2026-11-26", notes[0])


class GateTest(unittest.TestCase):
    def change(self, kind, **extra):
        base = {"id": "id-" + kind + str(extra), "target": "t", "targetKind": "workspace", "package": "p", "kind": kind, "from": "a", "to": "b", "state": "Alive", "possessing": False, "severity": None, "triage": {"severity": 0, "reach": 0}, "signals": []}
        base.update(extra)
        return base

    def test_the_rules_of_requirement_7_1_and_7_2(self):
        material = [
            self.change("state-changed", **{"from": "Alive", "to": "Dead"}),
            self.change("maintainer-change", possessing=True, targetKind="repository"),
            self.change("advisory-added", severity="High", targetKind="repository"),
            self.change("advisory-added", severity="Critical", targetKind="repository"),
            self.change("version-changed"),
            self.change("publisher-change"),
            self.change("new-package"),
            self.change("removed-package"),
        ]
        quiet = [
            self.change("version-changed", targetKind="repository"),
            self.change("state-changed", targetKind="repository", **{"from": "Dead", "to": "Alive"}),
            self.change("advisory-added", severity="Moderate", targetKind="repository"),
            self.change("advisory-added", severity="Low", targetKind="repository"),
            self.change("new-package", targetKind="repository"),
            self.change("publisher-change", targetKind="repository"),
            self.change("target-unavailable", package="*"),
            self.change("package-unavailable"),
        ]
        for change in material:
            self.assertTrue(gate.is_material(change), change["kind"])
        for change in quiet:
            self.assertFalse(gate.is_material(change), change["kind"])

    def test_property_no_unreadable_change_is_ever_sent_to_the_judge(self):
        # Requirement 7.7. 1000 runs: whatever the mix and the waivers, the Judge's list holds no unreadable kind.
        r = gen.rng(707)
        kinds = ["state-changed", "maintainer-change", "advisory-added", "version-changed", "new-package", "removed-package", "publisher-change", "target-unavailable", "package-unavailable", "signal-unavailable"]
        for run in range(1000):
            changes = []
            for i in range(r.randint(0, 12)):
                kind = r.choice(kinds)
                changes.append(self.change(kind, id="c%d-%d" % (run, i), package="*" if kind == "target-unavailable" else "p%d" % i, possessing=r.random() < 0.3, severity=r.choice([None, "High", "Low"]), targetKind=r.choice(["workspace", "repository"]), **{"from": r.choice(["Alive", "Dead"]), "to": r.choice(["Alive", "Dead"])}))
            waivers = [{"id": "w", "package": "*", "target": "t", "kind": "target-unavailable", "reason": "x", "expiresAt": "2099-01-01T00:00:00Z"}] if r.random() < 0.3 else []
            out = gate.gate(changes, waivers, NOW)
            self.assertFalse([c for c in out["material"] if c["kind"] in gate.UNREADABLE_KINDS])
            self.assertFalse([k for k in out["keptQuiet"] if k["change"]["kind"] in gate.UNREADABLE_KINDS])
            self.assertEqual(sorted(c["id"] for c in out["unreadable"]), sorted(c["id"] for c in changes if c["kind"] in gate.UNREADABLE_KINDS))

    def test_the_gate_caps_at_25_in_triage_order_and_counts_the_rest(self):
        changes = [self.change("new-package", package="p%02d" % i, id="i%02d" % i) for i in range(30)]
        changes.append(self.change("maintainer-change", possessing=True, package="zzz", id="top", state="Possessed"))
        out = gate.gate(changes, [], NOW)
        self.assertEqual(len(out["material"]), 25)
        self.assertEqual(out["leftOut"], 6)
        self.assertEqual(out["material"][0]["id"], "top")
        self.assertEqual(out["materialTotal"], 31)

    def test_p3_waiver_window(self):
        r = gen.rng(31)
        ran = 0
        for _ in range(gen.RUNS * 3):
            old = gen.gen_snapshot(r)
            changes = diff.diff(old, gen.evolve(r, old))
            material = [c for c in changes if gate.is_material(c)]
            if not material:
                continue
            ran += 1
            target = r.choice(material)
            expires = NOW + timedelta(minutes=r.randint(-600, 600))
            w = {"id": "w", "package": target["package"], "target": target["target"], "kind": target["kind"], "reason": "r", "createdAt": "x", "expiresAt": expires.isoformat()}
            for t in (NOW, expires - timedelta(seconds=1), expires, expires + timedelta(seconds=1)):
                out = gate.gate(changes, [w], t)
                ids_pass = {c["id"] for c in out["material"]}
                ids_kept = {k["change"]["id"] for k in out["keptQuiet"]}
                matching = {c["id"] for c in material if c["package"] == w["package"] and c["target"] == w["target"] and c["kind"] == w["kind"]}
                if t < expires:
                    self.assertTrue(matching <= ids_kept and not (matching & ids_pass))
                else:
                    self.assertTrue(matching <= ids_pass and not ids_kept)
                others = {c["id"] for c in material} - matching
                self.assertFalse(others & ids_kept, "a waiver held back a change it was not given for")
                base = {c["id"] for c in gate.gate(changes, [], t)["material"]}
                self.assertTrue(ids_pass <= base, "adding a waiver added a material change")
        self.assertGreater(ran, 100, "the generator rarely reached a material change")

    def test_a_waiver_for_another_kind_does_not_hold_this_one(self):
        c = self.change("version-changed")
        w = {"id": "w", "package": "p", "target": "t", "kind": "publisher-change", "reason": "r", "expiresAt": (NOW + timedelta(days=1)).isoformat()}
        self.assertEqual(len(gate.gate([c], [w], NOW)["material"]), 1)

    def test_the_kept_quiet_entry_carries_reason_and_expiry(self):
        c = self.change("version-changed")
        w = {"id": "w1", "package": "p", "target": "t", "kind": "version-changed", "reason": "known", "expiresAt": (NOW + timedelta(days=1)).isoformat()}
        kept = gate.gate([c], [w], NOW)["keptQuiet"][0]["waiver"]
        self.assertEqual((kept["reason"], kept["expiresAt"]), ("known", w["expiresAt"]))


class KeptQuietWordsTest(unittest.TestCase):
    def test_the_template_brief_says_kept_quiet_by_you_until_a_date_and_never_waiver(self):
        kept = [{"change": {"package": "alpha"}, "waiver": {"reason": "known", "expiresAt": "2026-12-15T00:00:00Z"}}]
        quiet = brief_template.quiet_brief("2026-11-28", "2026-11-28-2", {"status": "complete"}, {"packages": 1, "targets": 1}, "2026-11-27", kept)
        first = brief_template.first_look_brief("2026-11-28", "2026-11-28-1", {"status": "complete"}, {}, [], [], kept)
        for brief in (quiet, first):
            self.assertIn("alpha is kept quiet by you until 2026-12-15.", brief["summary"])
            self.assertNotIn("waiver", brief["summary"].lower())
        many = [{"change": {"package": "p%d" % i}, "waiver": {"expiresAt": "2026-12-15T00:00:00Z"}} for i in range(7)]
        self.assertIn("2 more are kept quiet by you.", brief_template.kept_quiet_text(many))


class WaiverValidationTest(unittest.TestCase):
    def test_p15_reason_and_expiry_bounds(self):
        r = gen.rng(15)
        for _ in range(gen.RUNS):
            length = r.choice([0, 1, 2, 150, 299, 300, 301, 400])
            days = r.choice([-10, -1, 0, 1, 30, 89, 90, 91, 120])
            seconds = r.choice([0, 0, 1, -1]) if days in (0, 90) else 0
            expires = NOW + timedelta(days=days, seconds=seconds)
            candidate = {"package": "p", "target": "t", "kind": "version-changed", "reason": "x" * length, "expiresAt": expires.isoformat()}
            ok = 1 <= length <= 300 and NOW < expires <= NOW + timedelta(days=90)
            self.assertEqual(waiver.validate_waiver(candidate, NOW) == [], ok, (length, days, seconds))

    def test_a_reason_of_spaces_and_an_unknown_kind_are_refused(self):
        base = {"package": "p", "target": "t", "kind": "version-changed", "reason": "ok", "expiresAt": (NOW + timedelta(days=1)).isoformat()}
        self.assertEqual(waiver.validate_waiver(base, NOW), [])
        self.assertTrue(waiver.validate_waiver(dict(base, reason="   "), NOW))
        self.assertTrue(waiver.validate_waiver(dict(base, kind="made-up"), NOW))

    def test_missing_fields_and_bad_times(self):
        self.assertTrue(waiver.validate_waiver({}, NOW))
        self.assertTrue(waiver.validate_waiver({"package": "p", "target": "t", "kind": "k", "reason": "r", "expiresAt": "soon"}, NOW))
        self.assertTrue(waiver.validate_waiver("x", NOW))


class DueTest(unittest.TestCase):
    def oracle(self, now, tz, hour, rounds, lock, marker):
        if marker:
            return True
        local = now.astimezone(ZoneInfo(tz))
        night = local.date().isoformat()
        if local.hour < hour or lock:
            return False
        tried = [x for x in rounds if x["night"] == night and x["trigger"] in ("scheduled", "retry")]
        if any(x["status"] in ("complete", "late-complete") or (x["status"] == "partial" and x["unreadable"] == 0) for x in tried):
            return False
        if len(tried) >= 3:
            return False
        for x in tried:
            at = datetime.fromisoformat(x["startedAt"].replace("Z", "+00:00")).astimezone(ZoneInfo(tz))
            if (at.date(), at.hour) >= (local.date(), local.hour):
                return False
        return True

    def test_p9_due_matches_the_rule(self):
        r = gen.rng(91)
        zones = ["UTC", "Europe/London", "America/New_York", "Asia/Kolkata", "Pacific/Auckland"]
        for _ in range(gen.RUNS):
            now = datetime(2026, 11, 1, tzinfo=timezone.utc) + timedelta(minutes=r.randint(0, 60 * 24 * 40))
            tz = r.choice(zones)
            local_night = now.astimezone(ZoneInfo(tz)).date().isoformat()
            rounds = []
            for _ in range(r.randint(0, 4)):
                started = now - timedelta(minutes=r.randint(0, 600))
                night = started.astimezone(ZoneInfo(tz)).date().isoformat() if r.random() < 0.8 else "2026-10-01"
                rounds.append({"night": night, "trigger": r.choice(["scheduled", "retry", "manual"]), "status": r.choice(["complete", "partial", "failed", "late-complete"]), "unreadable": r.choice([0, 1]), "startedAt": started.strftime("%Y-%m-%dT%H:%M:%SZ")})
            args = (now, tz, r.randint(0, 23), rounds, r.random() < 0.3, r.random() < 0.2)
            self.assertEqual(due.due(*args).due, self.oracle(*args), (args, local_night))
            self.assertEqual(due.due(*args), due.due(*args))

    def test_p9_a_night_gets_at_most_three_scheduled_attempts_and_one_that_reads_everything(self):
        r = gen.rng(92)
        for _ in range(gen.RUNS):
            tz = r.choice(["UTC", "Europe/London", "America/New_York"])
            hour = r.randint(0, 23)
            rounds = []
            start = datetime(2026, 11, 1, tzinfo=timezone.utc)
            for step in range(24 * 6):
                now = start + timedelta(hours=step, minutes=r.randint(0, 50))
                decision = due.due(now, tz, hour, rounds, False, False)
                if decision.due and r.random() < 0.85:
                    status = r.choice(["complete", "partial", "failed"])
                    rounds.append({"night": decision.night, "trigger": decision.trigger, "status": status, "unreadable": 0 if status == "complete" else r.choice([0, 1, 1]), "startedAt": now.strftime("%Y-%m-%dT%H:%M:%SZ")})
            nights = {x["night"] for x in rounds}
            for night in nights:
                tried = [x for x in rounds if x["night"] == night]
                self.assertLessEqual(len(tried), 3)
                self.assertLessEqual(sum(1 for x in tried if due.settled(x)), 1)
                self.assertEqual([x["trigger"] for x in tried], ["scheduled"] + ["retry"] * (len(tried) - 1))

    def test_three_failing_hours_give_three_attempts_and_then_none(self):
        rounds = []
        triggers = []
        for hour in range(6, 14):
            now = datetime(2026, 11, 28, hour, 5, tzinfo=timezone.utc)
            d = due.due(now, "UTC", 6, rounds, False, False)
            if d.due:
                triggers.append((hour, d.trigger, d.attempt))
                rounds.append({"night": d.night, "trigger": d.trigger, "status": "failed", "unreadable": 1, "startedAt": now.strftime("%Y-%m-%dT%H:%M:%SZ")})
        self.assertEqual(triggers, [(6, "scheduled", 1), (7, "retry", 2), (8, "retry", 3)])
        closed = due.due(datetime(2026, 11, 28, 9, 5, tzinfo=timezone.utc), "UTC", 6, rounds, False, False)
        self.assertEqual((closed.due, closed.closed), (False, True))
        self.assertTrue(due.due(datetime(2026, 11, 28, 9, 5, tzinfo=timezone.utc), "UTC", 6, rounds, False, True).due, "the run button still works")
        self.assertEqual(due.due(datetime(2026, 11, 29, 6, 5, tzinfo=timezone.utc), "UTC", 6, rounds, False, False).trigger, "scheduled", "the next night starts fresh")

    def test_a_retry_waits_for_a_later_hour(self):
        rounds = [{"night": "2026-11-28", "trigger": "scheduled", "status": "partial", "unreadable": 1, "startedAt": "2026-11-28T06:05:00Z"}]
        self.assertFalse(due.due(datetime(2026, 11, 28, 6, 50, tzinfo=timezone.utc), "UTC", 6, rounds, False, False).due)
        self.assertTrue(due.due(datetime(2026, 11, 28, 7, 0, tzinfo=timezone.utc), "UTC", 6, rounds, False, False).due)

    def test_a_request_marker_makes_a_manual_round_and_is_due_before_the_hour(self):
        d = due.due(datetime(2026, 11, 28, 1, 0, tzinfo=timezone.utc), "UTC", 6, [], False, True)
        self.assertEqual((d.due, d.trigger), (True, "manual"))

    def test_late_minutes(self):
        on_time = due.due(datetime(2026, 11, 28, 6, 0, tzinfo=timezone.utc), "UTC", 6, [], False, False)
        late = due.due(datetime(2026, 11, 28, 9, 0, tzinfo=timezone.utc), "UTC", 6, [], False, False)
        self.assertEqual(on_time.late_minutes, 0)
        self.assertEqual(late.late_minutes, 180)

    def test_before_the_hour_and_with_the_lock_held_it_is_not_due(self):
        self.assertFalse(due.due(datetime(2026, 11, 28, 5, 59, tzinfo=timezone.utc), "UTC", 6, [], False, False).due)
        self.assertFalse(due.due(datetime(2026, 11, 28, 7, 0, tzinfo=timezone.utc), "UTC", 6, [], True, False).due)


class BriefTemplateTest(unittest.TestCase):
    def test_p2_deterministic_and_has_no_verdict(self):
        args = ("2026-11-28", "2026-11-28-1", {"endedAt": "x", "status": "complete"}, {"packages": 5, "targets": 2, "unavailable": 0, "firstLook": 0})
        a = brief_template.quiet_brief(*args)
        self.assertEqual(a, brief_template.quiet_brief(*args))
        self.assertEqual(a["entries"], [])
        self.assertEqual(a["writtenBy"], "template")
        self.assertIn("Quiet night", a["summary"])

    def test_a_partial_night_says_what_could_not_be_read_and_makes_no_joke(self):
        b = brief_template.quiet_brief("2026-11-28", "i", {"status": "partial"}, {"packages": 3, "targets": 2, "unavailable": 1})
        self.assertIn("could not be read", b["summary"])
        self.assertNotIn("coffee", b["summary"])


if __name__ == "__main__":
    unittest.main()


class SafeVersionTest(unittest.TestCase):
    """Requirement 9.8: the safe version Sexton proposes is carried from the scan into the evidence."""

    def setUp(self):
        from test import ROOT
        import json, os

        with open(os.path.join(ROOT, "test", "fixtures", "remediations.json"), encoding="utf-8") as handle:
            self.remediations = json.load(handle)["remediations"]

    def test_a_recorded_scan_gives_each_package_its_remedy(self):
        from vigil import sexton_run

        remedies = sexton_run.remedies_from_scan({"remediations": self.remediations})
        self.assertEqual(remedies["uuid"]["safeVersion"], "11.1.1")
        self.assertEqual(remedies["uuid"]["summary"], "Bump uuid from 9.0.1 to 11.1.1")
        self.assertIsNone(remedies["left-pad"]["safeVersion"], "no safe version found is not a version")
        self.assertIsNone(remedies["lodash"]["safeVersion"], "a removal names no version")
        self.assertEqual(remedies["node-sass"]["replacement"], {"name": "sass", "range": "^1.108.2"})

    def test_the_change_carries_the_remedy_of_the_package_after(self):
        from vigil import sexton_run

        remedy = sexton_run.remedies_from_scan({"remediations": self.remediations})["uuid"]
        old = snapshot_with([quiet_package("uuid", "9.0.1")])
        after = quiet_package("uuid", "9.0.1", state="Dead")
        after["remedy"] = remedy
        change = [c for c in diff.diff(old, snapshot_with([after], round_id="2026-11-28-2")) if c["kind"] == "state-changed"][0]
        self.assertEqual(change["remedy"]["safeVersion"], "11.1.1")

    def test_a_first_look_names_the_safe_version_of_a_dead_package(self):
        from vigil import sexton_run

        remedy = sexton_run.remedies_from_scan({"remediations": self.remediations})
        dead = quiet_package("uuid", "9.0.1", state="Dead")
        dead["remedy"] = remedy["uuid"]
        other = quiet_package("left-pad", "1.3.0", state="Dead")
        other["remedy"] = remedy["left-pad"]
        part = brief_template.first_look_part({"id": "r", "label": "r", "kind": "repository", "status": "ok", "packages": [dead, other]})
        byname = {p["name"]: p for p in part["packages"]}
        self.assertEqual((byname["uuid"]["safeVersion"], byname["uuid"]["remedySummary"]), ("11.1.1", "Bump uuid from 9.0.1 to 11.1.1"))
        self.assertNotIn("safeVersion", byname["left-pad"])
