"""Manifest checks. Requirements 1.1, 1.2, 1.3, 1.6, 5.1, 8.6 and 18.1."""
import copy
import json
import os
import unittest

from test import ROOT

FORBIDDEN_PERMISSIONS = ("network", "spawn", "jobs", "sessionApproval", "memberThreads")
ALLOWED_PERMISSIONS = {"cron", "api", "events", "storage"}


def load():
    with open(os.path.join(ROOT, "app.json"), encoding="utf-8") as handle:
        return json.load(handle)


def violations(manifest, root=ROOT):
    """Return a list of plain-language problems. An empty list means the manifest passes."""
    found = []
    if manifest.get("name") != "sexton-vigil":
        found.append("name is not sexton-vigil")
    if manifest.get("minKiroCrewVersion") != "0.13.0":
        found.append("minKiroCrewVersion is not 0.13.0")
    if "onInstall" in manifest.get("setup", {}):
        found.append("setup.onInstall is declared")
    if os.path.exists(os.path.join(root, "package.json")):
        found.append("package.json at the app root")
    if os.path.exists(os.path.join(root, "backend", "package.json")):
        found.append("package.json in backend")
    if "mcpServers" in manifest:
        found.append("mcpServers is declared")
    permissions = manifest.get("permissions", {})
    for key in FORBIDDEN_PERMISSIONS:
        if key in permissions:
            found.append("forbidden permission " + key)
    for key in permissions:
        if key not in ALLOWED_PERMISSIONS and key not in FORBIDDEN_PERMISSIONS:
            found.append("unlisted permission " + key)
    if permissions.get("cron") is not True or permissions.get("storage") is not True:
        found.append("cron and storage must be true")
    if manifest.get("agentReadOnlyDirs") != ["evidence", "snapshots", "config"]:
        found.append("agentReadOnlyDirs is not evidence, snapshots, config")
    for job in manifest.get("crons", []):
        if not job.get("name", "").startswith("sexton-vigil"):
            found.append("job name does not start with sexton-vigil")
        if job.get("name") == "sexton-vigil-rounds":
            if "agent" in job:
                found.append("the rounds job has an agent field")
            if job.get("strict_schedule") is not True:
                found.append("the rounds job is not strict_schedule")
            if job.get("timeout_secs") != 1500:
                found.append("the rounds job timeout_secs is not 1500")
            if not isinstance(job.get("timeout"), int) or isinstance(job["timeout"], bool) or job["timeout"] + 5 > job.get("timeout_secs", 0):
                found.append("the rounds job timeout plus 5 is more than timeout_secs, which Kiro Crew refuses")
            if job.get("script") != "scripts/nightly.py:run":
                found.append("the rounds job script is not scripts/nightly.py:run")
            if "timezone" in job:
                found.append("the rounds job sets a manifest timezone")
    for path in manifest.get("agents", []):
        if not os.path.basename(path).startswith("sexton-vigil-"):
            found.append("agent file name does not start with sexton-vigil-")
    return found


class ManifestTest(unittest.TestCase):
    def setUp(self):
        self.manifest = load()

    def test_the_manifest_passes(self):
        self.assertEqual(violations(self.manifest), [])

    def test_each_rule_fails_when_broken(self):
        cases = {
            "setup.onInstall": lambda m: m.setdefault("setup", {}).update({"onInstall": "echo x"}),
            "mcpServers": lambda m: m.update({"mcpServers": {"x": {}}}),
            "forbidden permission network": lambda m: m["permissions"].update({"network": True}),
            "forbidden permission spawn": lambda m: m["permissions"].update({"spawn": True}),
            "forbidden permission jobs": lambda m: m["permissions"].update({"jobs": True}),
            "forbidden permission sessionApproval": lambda m: m["permissions"].update({"sessionApproval": True}),
            "agentReadOnlyDirs": lambda m: m.update({"agentReadOnlyDirs": ["evidence", "snapshots"]}),
            "the rounds job has an agent field": lambda m: m.update({"crons": [self.rounds_job(agent="x")]}),
            "not strict_schedule": lambda m: m.update({"crons": [self.rounds_job(strict_schedule=False)]}),
            "agent file name": lambda m: m.update({"agents": ["agents/other.json"]}),
            "timeout plus 5": lambda m: m.update({"crons": [self.rounds_job(timeout=1500)]}),
        }
        for expected, mutate in cases.items():
            broken = copy.deepcopy(self.manifest)
            mutate(broken)
            found = violations(broken)
            self.assertTrue(any(expected in text for text in found), (expected, found))

    def test_package_json_at_the_root_or_in_the_backend_is_caught(self):
        import tempfile
        with tempfile.TemporaryDirectory() as root:
            self.assertEqual(violations(self.manifest, root), [])
            open(os.path.join(root, "package.json"), "w").close()
            self.assertIn("package.json at the app root", violations(self.manifest, root))
            os.remove(os.path.join(root, "package.json"))
            os.makedirs(os.path.join(root, "backend"))
            open(os.path.join(root, "backend", "package.json"), "w").close()
            self.assertIn("package.json in backend", violations(self.manifest, root))

    @staticmethod
    def rounds_job(**extra):
        job = {"name": "sexton-vigil-rounds", "script": "scripts/nightly.py:run", "strict_schedule": True, "timeout": 1495, "timeout_secs": 1500}
        job.update(extra)
        return job

    def test_no_package_json_in_this_repository_where_the_gateway_looks(self):
        self.assertFalse(os.path.exists(os.path.join(ROOT, "package.json")))
        self.assertFalse(os.path.exists(os.path.join(ROOT, "backend", "package.json")))

    def test_every_referenced_file_exists(self):
        manifest = self.manifest
        for path in manifest.get("agents", []) + manifest.get("skills", []):
            self.assertTrue(os.path.exists(os.path.join(ROOT, path)), path)
        backend = manifest.get("backend")
        if backend:
            self.assertTrue(os.path.exists(os.path.join(ROOT, backend["entryPoint"])))
        for job in manifest.get("crons", []):
            if "script" in job:
                self.assertTrue(os.path.exists(os.path.join(ROOT, job["script"].split(":")[0])))
        ui = manifest.get("ui")
        if ui:
            self.assertTrue(os.path.exists(os.path.join(ROOT, "ui", ui["entry"])))

    def test_the_page_and_the_writer_routes_are_the_only_api_grants(self):
        self.assertEqual(self.manifest["permissions"]["api"], ["/apps/sexton-vigil/api", "/apps/sexton-vigil/api/*", "/api/crons"])

    def test_notification_channel(self):
        self.assertEqual([c["id"] for c in self.manifest["notifications"]["channels"]], ["morning-brief"])

    def test_ui_source_pins_exact_versions(self):
        with open(os.path.join(ROOT, "ui-src", "package.json"), encoding="utf-8") as handle:
            package = json.load(handle)
        for group in ("dependencies", "devDependencies"):
            for name, version in package.get(group, {}).items():
                self.assertRegex(version, r"^\d+\.\d+\.\d+$", name)


if __name__ == "__main__":
    unittest.main()
