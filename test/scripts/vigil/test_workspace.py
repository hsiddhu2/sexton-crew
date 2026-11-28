"""Workspace discovery and version resolution. Properties P10 (1000 runs) and P11. Requirements 4.1 to 4.8 and 19.2."""
import json
import os
import tempfile
import unittest
from collections import namedtuple

from test import gen
from vigil import discover, redact, sexton_run, spec_parse, versions

Result = namedtuple("Result", "returncode stdout stderr")


def write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(value, handle)


class FakeRunner:
    def __init__(self, answers=None):
        self.calls = []
        self.answers = answers or {}

    def run(self, argv, timeout, cwd=None):
        self.calls.append(list(argv))
        key = argv[2] if len(argv) > 2 and argv[:2] == ["npm", "view"] else None
        if key in self.answers:
            return Result(0, json.dumps(self.answers[key]), "")
        return Result(1, "", "E404")


class SpecParseTest(unittest.TestCase):
    def test_table(self):
        cases = [
            ("npx", ["-y", "left-pad@1.3.0"], ("npm", "left-pad", None, "1.3.0")),
            ("npx", ["--yes", "@scope/pkg"], ("npm", "@scope/pkg", None, None)),
            ("npx", ["-y", "pkg@latest", "--flag"], ("npm", "pkg", "latest", None)),
            ("npx", ["-y", "pkg@^1.2.0"], ("npm", "pkg", "^1.2.0", None)),
            ("npx", ["-p", "pkg@2.0.0", "other-cmd"], ("npm", "pkg", None, "2.0.0")),
            ("npx", ["--package=pkg@2.0.0", "cmd"], ("npm", "pkg", None, "2.0.0")),
            ("/usr/local/bin/npx", ["--registry", "https://r.example", "pkg@1.0.0"], ("npm", "pkg", None, "1.0.0")),
            ("npx.cmd", ["pkg@1.0.0"], ("npm", "pkg", None, "1.0.0")),
            ("npm", ["exec", "--", "pkg"], None),
            ("npm", ["exec", "pkg@3.1.4", "--", "arg"], ("npm", "pkg", None, "3.1.4")),
            ("npm", ["x", "-y", "pkg"], ("npm", "pkg", None, None)),
        ]
        for command, args, expected in cases:
            got = spec_parse.parse_launch(command, args)
            if expected is None:
                self.assertEqual(got["kind"], "not-npm", (command, args))
            else:
                self.assertEqual((got["kind"], got["name"], got["requested"], got["exact"]), expected, (command, args))

    def test_other_launchers_are_not_an_npm_package(self):
        for command, args in [("uvx", ["mcp-server-fetch"]), ("node", ["/x/server.js"]), ("docker", ["run", "x"]), ("python3", ["-m", "x"]), ("npm", ["run", "start"]), ("bunx", ["pkg"]), ("pnpm", ["dlx", "pkg"])]:
            got = spec_parse.parse_launch(command, args)
            self.assertEqual((got["kind"], got["label"]), ("not-npm", "not an npm package"), command)

    def test_url_git_and_path_specs_are_not_registry_packages(self):
        for spec in ["https://example.com/p.tgz", "git+https://x/y.git", "github:a/b", "./local", "/abs/path", "file:../x", "npm:other@1", "UPPER", "a b"]:
            self.assertEqual(spec_parse.parse_launch("npx", ["-y", spec])["kind"], "not-npm", spec)

    def test_a_secret_after_an_unknown_flag_is_never_taken_as_the_package(self):
        for args in (["--token", "s3cr3tvalue", "pkg@1.0.0"], ["--api-key", "s3cr3tvalue", "pkg"], ["-y", "--registry-token", "abcdefg", "pkg@1.0.0"]):
            got = spec_parse.parse_launch("npx", args)
            self.assertEqual(got["kind"], "not-npm", args)
            self.assertNotIn("s3cr3tvalue", json.dumps(got))
        self.assertEqual(spec_parse.parse_launch("npx", ["--", "pkg"])["label"], "package spec unreadable")

    def test_an_odd_command_name_is_not_kept(self):
        got = spec_parse.parse_launch("/opt/SECRETNAME-abc123", [])
        self.assertEqual(got["launcher"], "other")


class DiscoverTest(unittest.TestCase):
    def build_home(self, secret="s3cr3t-value-9f8e7d"):
        home = tempfile.mkdtemp()
        write_json(
            os.path.join(home, ".kiro", "settings", "mcp.json"),
            {
                "mcpServers": {
                    "memory": {"command": "npx", "args": ["-y", "@demo/mcp-memory@1.4.2"], "env": {"API_KEY": secret}},
                    "notes": {"command": "npx", "args": ["-y", "demo-notes@latest", "--token=" + secret]},
                    "fetch": {"command": "uvx", "args": ["mcp-server-fetch"], "env": {"X": secret}},
                    "local": {"command": "node", "args": ["/some/where/server.js"]},
                    "remote": {"url": "https://example.invalid/mcp", "headers": {"Authorization": "Bearer " + secret}},
                }
            },
        )
        write_json(
            os.path.join(home, ".kiro", "crew", "apps", "demoapp", "app.json"),
            {"name": "demoapp", "mcpServers": {"tool": {"command": "npx", "args": ["demo-tool@2.0.0"], "env": {"K": secret}}}, "backend": {"entryPoint": "backend/server.mjs", "type": "node"}},
        )
        write_json(os.path.join(home, ".kiro", "crew", "apps", "demoapp", "backend", "package.json"), {"dependencies": {"demo-dep": "3.0.1", "ranged": "^1.0.0"}})
        write_json(os.path.join(home, ".kiro", "crew", "apps", "demoapp", "backend", "package-lock.json"), {"packages": {"node_modules/ranged": {"version": "1.5.0"}, "node_modules/demo-dep": {"version": "3.0.1"}}})
        write_json(os.path.join(home, ".kiro", "powers", "installed", "demopower", "mcp.json"), {"mcpServers": {"p": {"command": "node", "args": ["server/x.mjs"]}}})
        return home

    def test_reads_every_source_and_labels_the_rest(self):
        home = self.build_home()
        found = discover.discover(home)
        names = {s["name"]: s for s in found.specs}
        self.assertEqual(sorted(names), ["@demo/mcp-memory", "demo-dep", "demo-notes", "demo-tool", "ranged"])
        self.assertEqual(names["@demo/mcp-memory"]["exact"], "1.4.2")
        self.assertEqual(names["demo-notes"]["requested"], "latest")
        self.assertEqual(names["ranged"]["lock"], "1.5.0")
        self.assertEqual(names["demo-dep"]["usedBy"][0]["app"], "demoapp")
        launchers = {(n["server"], n["launcher"]) for n in found.not_npm}
        self.assertEqual(launchers, {("fetch", "uvx"), ("local", "node"), ("remote", "remote"), ("p", "node")})
        self.assertTrue(all(n["label"] == "not an npm package" for n in found.not_npm))

    def test_nothing_that_is_not_an_npm_package_is_ever_a_spec(self):
        found = discover.discover(self.build_home())
        spec_names = {s["name"] for s in found.specs}
        for item in found.not_npm:
            self.assertNotIn(item["server"], spec_names)

    def test_no_secret_is_read_or_kept(self):
        secret = "s3cr3t-value-9f8e7d"
        found = discover.discover(self.build_home(secret))
        text = json.dumps([found.specs, found.not_npm, found.lines])
        self.assertNotIn(secret, text)

    def test_a_missing_source_is_a_line_with_the_kind_and_no_path(self):
        home = tempfile.mkdtemp()
        found = discover.discover(home, [os.path.join(home, "nowhere")])
        self.assertIn("user MCP file: not found or not readable.", found.lines)
        self.assertIn("workspace MCP file: not found or not readable.", found.lines)
        self.assertIn("Crew app: none found.", found.lines)
        self.assertIn("Kiro Power: none found.", found.lines)
        for line in found.lines:
            self.assertNotIn(home, line)

    def test_a_damaged_file_does_not_stop_the_others(self):
        home = self.build_home()
        with open(os.path.join(home, ".kiro", "settings", "mcp.json"), "w") as handle:
            handle.write("{ broken")
        found = discover.discover(home)
        self.assertTrue(any(s["name"] == "demo-tool" for s in found.specs))
        self.assertIn("user MCP file: not found or not readable.", found.lines)

    def test_two_versions_of_one_package_scan_the_first_and_say_so(self):
        home = tempfile.mkdtemp()
        write_json(os.path.join(home, ".kiro", "settings", "mcp.json"), {"mcpServers": {"a": {"command": "npx", "args": ["x@1.0.0"]}, "b": {"command": "npx", "args": ["x@2.0.0"]}}})
        found = discover.discover(home)
        self.assertEqual([(s["name"], s["exact"]) for s in found.specs], [("x", "1.0.0")])
        self.assertTrue(any("two different versions" in line for line in found.lines))

    def test_p10_no_secret_reaches_any_output_1000_runs(self):
        r = gen.rng(1010)
        alphabet = "abcdefghijklmnopqrstuvwxyz0123456789-_"
        for run in range(gen.RUNS_HIGH):
            home = tempfile.mkdtemp()
            secrets = ["".join(r.choice(alphabet) for _ in range(r.randint(12, 40))) + "Z%d" % run for _ in range(4)]
            servers = {}
            for index in range(r.randint(1, 5)):
                kind = r.choice(["npx", "uvx", "remote", "node", "weird"])
                body = {"env": {"A": secrets[0], "B": secrets[1]}, "headers": {"Authorization": "Bearer " + secrets[2]}}
                if kind == "npx":
                    lead = r.choice([[], ["-y"], ["--token", secrets[3]], ["--api-key=" + secrets[3]]])
                    body.update(command="npx", args=lead + ["pkg%d@%s" % (index, r.choice(["1.0.0", "latest", "^2"])), "--api-key=" + secrets[3]])
                elif kind == "uvx":
                    body.update(command="uvx", args=["tool", "--token", secrets[3]])
                elif kind == "node":
                    body.update(command="node", args=["x.js"])
                elif kind == "weird":
                    body.update(command="/opt/" + secrets[3], args=[])
                else:
                    body = {"url": "https://u:" + secrets[0] + "@example.invalid/", "headers": {"X": secrets[1]}}
                servers["s%d" % index] = body
            write_json(os.path.join(home, ".kiro", "settings", "mcp.json"), {"mcpServers": servers})
            found = discover.discover(home)
            pairs = [(s["name"], s["exact"]) for s in found.specs if s["exact"]]
            folder = sexton_run.build_throwaway(os.path.join(home, "runtime"), "w", pairs)
            with open(os.path.join(folder, "package.json")) as handle:
                throwaway = handle.read()
            everything = json.dumps([found.specs, found.not_npm, found.lines]) + throwaway
            for secret in secrets:
                self.assertNotIn(secret, everything)


class RedactTest(unittest.TestCase):
    def test_a_line_is_plain_and_has_no_secret(self):
        samples = [
            "failed https://user:hunter2@host/x",
            "TOKEN=abcdef123456",
            "Authorization: Bearer abcdefghijklmnop",
            "key " + "A" * 40,
            "at /Users/someone/project/file",
        ]
        for text in samples:
            out = redact.safe_line("line1\n" + text + "\x00")
            self.assertNotIn("\n", out)
            self.assertNotIn("hunter2", out)
            self.assertNotIn("abcdef123456", out)
            self.assertNotIn("A" * 40, out)
            self.assertNotIn("abcdefghijklmnop", out)
            if "/Users" in text:
                self.assertNotIn("someone", out)
        self.assertLessEqual(len(redact.safe_line("x" * 1000)), 300)


class VersionsTest(unittest.TestCase):
    def test_declared_beats_everything(self):
        runner = FakeRunner()
        self.assertEqual(versions.resolve({"name": "p", "requested": None, "exact": "1.2.3"}, runner, {"p": "9.9.9"}), ("1.2.3", "declared"))
        self.assertEqual(runner.calls, [])

    def test_lock_then_cache_then_registry(self):
        runner = FakeRunner({"p@latest": "5.0.0"})
        spec = {"name": "p", "requested": "latest", "exact": None}
        self.assertEqual(versions.resolve(spec, runner, {"p": "4.0.0"}, {"p": "3.0.0"}), ("3.0.0", "lock"))
        self.assertEqual(versions.resolve(spec, runner, {"p": "4.0.0"}), ("4.0.0", "cache"))
        self.assertEqual(versions.resolve(spec, runner, {}), ("5.0.0", "registry-today"))
        self.assertEqual(runner.calls, [["npm", "view", "p@latest", "version", "--json"]])

    def test_a_range_is_not_answered_from_the_cache(self):
        runner = FakeRunner({"p@^1.0.0": ["1.0.0", "1.4.0"]})
        got = versions.resolve({"name": "p", "requested": "^1.0.0", "exact": None}, runner, {"p": "9.0.0"})
        self.assertEqual(got, ("1.4.0", "registry-today"))

    def test_no_answer_is_no_version(self):
        got = versions.resolve({"name": "p", "requested": None, "exact": None}, FakeRunner(), {})
        self.assertIsNone(got[0])

    def test_npx_cache_reads_the_lock_of_the_newest_folder(self):
        root = tempfile.mkdtemp()
        for name, version, age in (("a", "1.0.0", 100), ("b", "2.0.0", 200)):
            folder = os.path.join(root, name)
            write_json(os.path.join(folder, "package.json"), {"dependencies": {"p": "latest"}})
            write_json(os.path.join(folder, "package-lock.json"), {"packages": {"node_modules/p": {"version": version}}})
            os.utime(folder, (age, age))
        self.assertEqual(versions.npx_cache_versions(root), {"p": "2.0.0"})

    def test_p11_a_version_is_exact_and_the_source_is_known(self):
        r = gen.rng(1111)
        for _ in range(gen.RUNS):
            exact = r.choice([None, "1.0.0", "2.3.4-beta.1"])
            requested = None if exact else r.choice([None, "latest", "next", "^1", "~2.1", "1.x", ">=1 <3", "beta"])
            spec = {"name": "p", "requested": requested, "exact": exact}
            cache = r.choice([{}, {"p": "7.7.7"}])
            lock = r.choice([None, {"p": "8.8.8"}])
            answer = r.choice([None, "6.6.6", ["6.0.0", "6.6.6"], "latest", "^1"])
            runner = FakeRunner({} if answer is None else {"p@%s" % (requested or "latest"): answer})
            version, source = versions.resolve(spec, runner, cache, lock)
            if version is None:
                continue
            self.assertIn(source, ("declared", "lock", "cache", "registry-today"))
            if exact:
                self.assertEqual((version, source), (exact, "declared"))
            elif lock and "p" in lock:
                self.assertEqual(source, "lock")
            self.assertRegex(version, r"^\d+\.\d+\.\d+")
            self.assertNotIn(version, ("latest", "next", "beta"))
            self.assertFalse(version.startswith(("^", "~")))
            for call in runner.calls:
                self.assertEqual(call[:2], ["npm", "view"])


class DiscoverToVersionsTest(unittest.TestCase):
    def test_a_lock_found_by_discovery_is_used(self):
        home = DiscoverTest().build_home()
        found = discover.discover(home)
        spec = next(s for s in found.specs if s["name"] == "ranged")
        self.assertEqual(versions.resolve(spec, FakeRunner(), {}), ("1.5.0", "lock"))

    def test_a_backend_dependency_that_is_not_a_registry_spec_is_listed_as_not_npm(self):
        home = tempfile.mkdtemp()
        write_json(os.path.join(home, ".kiro", "crew", "apps", "a", "app.json"), {"backend": {"entryPoint": "backend/server.mjs"}})
        write_json(os.path.join(home, ".kiro", "crew", "apps", "a", "backend", "package.json"), {"dependencies": {"local-thing": "file:../x"}})
        found = discover.discover(home)
        self.assertEqual([(n["server"], n["label"]) for n in found.not_npm], [("local-thing", "not an npm package")])


class ScanTest(unittest.TestCase):
    def scan_runner(self, code=0, write=True, stderr=""):
        outer = self

        class R:
            calls = []

            def run(self, argv, timeout, cwd=None):
                self.calls.append(argv)
                out = argv[argv.index("--out") + 1]
                if write:
                    write_json(out, {"report": {"packages": [{"name": "a", "installedVersion": "1.0.0", "state": "Alive", "signals": {}}, {"name": "b", "installedVersion": "2.0.0", "state": "Dead", "signals": {}}], "scan": {"unlockedPackages": ["b"]}}})
                return Result(code, "", stderr)

        return R()

    def test_success_and_version_sources(self):
        out = os.path.join(tempfile.mkdtemp(), "o.json")
        data = sexton_run.scan(self.scan_runner(), "sexton", "/x", out, repo="https://github.com/a/b")
        pkgs = sexton_run.packages_from_scan(data)
        self.assertEqual([(p["name"], p["versionSource"]) for p in pkgs], [("a", "lock"), ("b", "registry-today")])
        pkgs = sexton_run.packages_from_scan(data, versions={"a": "declared"})
        self.assertEqual([p["versionSource"] for p in pkgs], ["declared", "registry-today"])

    def test_failures_say_one_line_and_mark_an_unavailable_sexton(self):
        out = os.path.join(tempfile.mkdtemp(), "o.json")
        with self.assertRaises(sexton_run.ScanFailure) as caught:
            sexton_run.scan(self.scan_runner(127, False, "command not found: sexton"), "sexton", "/x", out)
        self.assertTrue(caught.exception.sexton_unavailable)
        with self.assertRaises(sexton_run.ScanFailure) as caught:
            sexton_run.scan(self.scan_runner(2, False, "npm error code E404\nnpm error 404 Not Found - GET https://registry.npmjs.org/sexton"), "npx --yes sexton@9.9.9", "/x", out)
        self.assertTrue(caught.exception.sexton_unavailable)
        with self.assertRaises(sexton_run.ScanFailure) as caught:
            sexton_run.scan(self.scan_runner(2, False, "usage error: repository not found"), "sexton", "https://github.com/a/b", out)
        self.assertFalse(caught.exception.sexton_unavailable)

    def test_a_stale_output_file_is_not_accepted(self):
        out = os.path.join(tempfile.mkdtemp(), "o.json")
        write_json(out, {"report": {"packages": []}})
        with self.assertRaises(sexton_run.ScanFailure):
            sexton_run.scan(self.scan_runner(0, False), "sexton", "/x", out)


class ThrowawayTest(unittest.TestCase):
    def test_exact_versions_only(self):
        base = tempfile.mkdtemp()
        folder = sexton_run.build_throwaway(base, "w", [("b", "2.0.0"), ("a", "1.0.0")])
        with open(os.path.join(folder, "package.json")) as handle:
            deps = json.load(handle)["dependencies"]
        self.assertEqual(list(deps), ["a", "b"])
        with self.assertRaises(ValueError):
            sexton_run.build_throwaway(base, "x", [("a", "^1.0.0")])
        with self.assertRaises(ValueError):
            sexton_run.build_throwaway(base, "x", [("a", "latest")])


if __name__ == "__main__":
    unittest.main()
