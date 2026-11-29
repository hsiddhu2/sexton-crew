"""Fakes for the Round tests. No network, no model, no real Sexton."""
import json
import os
import shutil
import subprocess
import tempfile
from collections import namedtuple
from datetime import datetime, timezone

from vigil import rounds

Result = namedtuple("Result", "returncode stdout stderr")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FETCHED = "2026-11-28T00:00:00.000Z"


def write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(value, handle)


def sig(name, value, available=True):
    out = {"value": value, "source": "https://registry.example/" + name, "fetchedAt": FETCHED, "available": available}
    if not available:
        out["value"] = None
        out["reason"] = "not reachable"
    return out


def sexton_package(name, version, state="Alive", **signals):
    base = {
        "lastPublish": sig("lastPublish", "2026-01-01T00:00:00.000Z"),
        "deprecated": sig("deprecated", False),
        "advisories": sig("advisories", []),
        "transitiveReach": sig("transitiveReach", {"reach": 0, "graphsMissing": 0}),
        "maintainerChange": sig("maintainerChange", {"status": "history-insufficient", "events": []}),
        "newInstallScript": sig("newInstallScript", []),
        "publisherChange": sig("publisherChange", {"status": "same"}),
    }
    base.update(signals)
    return {"name": name, "installedVersion": version, "state": state, "stateReason": "r", "signals": base, "missingSignals": []}


class FakeSexton:
    """Stands in for the `sexton` command and for `npm view`. Records every call."""

    def __init__(self):
        self.calls = []
        self.repos = {}  # url -> list of sexton packages, or None for a failing scan
        self.overrides = {}  # package name -> dict of changes to the sexton package
        self.registry = {}  # "name@tag" -> version
        self.missing = False
        self.fail = None  # (returncode, stderr)
        self.slow = set()  # repository addresses whose scan times out

    def run(self, argv, timeout, cwd=None):
        self.calls.append(list(argv))
        if argv[:2] == ["npm", "view"]:
            if argv[2] in self.registry:
                return Result(0, json.dumps(self.registry[argv[2]]), "")
            return Result(1, "", "npm error code E404")
        if self.missing:
            return Result(127, "", "command not found: sexton")
        if self.fail:
            return Result(self.fail[0], "", self.fail[1])
        index = argv.index("scan")
        target = argv[index + 1]
        if target in self.slow:
            return Result(124, "", "timed out after %d seconds" % timeout)
        out = argv[argv.index("--out") + 1]
        if os.path.isdir(target):
            with open(os.path.join(target, "package.json"), encoding="utf-8") as handle:
                deps = json.load(handle)["dependencies"]
            packages = [sexton_package(n, v) for n, v in sorted(deps.items())]
        else:
            if target not in self.repos or self.repos[target] is None:
                return Result(2, "", "usage error: could not read the repository")
            packages = [dict(p) for p in self.repos[target]]
        packages = [dict(p, **self.overrides.get(p["name"], {})) for p in packages]
        write_json(out, {"report": {"generatedAt": FETCHED, "packages": packages, "scan": {"unlockedPackages": []}}, "policy": {"pass": True}, "remediations": []})
        return Result(0, "table", "")


class WriterByHand:
    """Stands in for the Writer: when the job waits, it moves staged batches the way the Writer does."""

    def __init__(self, data_dir):
        self.data = data_dir
        self.calls = 0

    def __call__(self, seconds):
        self.calls += 1
        staging = os.path.join(self.data, "staging")
        for batch in sorted(os.listdir(staging)):
            folder = os.path.join(staging, batch)
            if batch == "rejected" or not os.path.exists(os.path.join(folder, "READY")):
                continue
            for name in sorted(os.listdir(folder)):
                src = os.path.join(folder, name)
                if name in ("READY", "manifest.json"):
                    continue
                if name == "snapshot.json":
                    dst = os.path.join(self.data, "snapshots", "snapshot-%s.json" % batch)
                elif name in ("changes.json", "brief.json"):
                    dst = os.path.join(self.data, "snapshots", "%s-%s.json" % (name[:-5], batch))
                elif name == "nightlog.json":
                    with open(src, encoding="utf-8") as handle:
                        lines = json.load(handle)
                    os.makedirs(os.path.join(self.data, "snapshots"), exist_ok=True)
                    with open(os.path.join(self.data, "snapshots", "nightlog.jsonl"), "a", encoding="utf-8") as log:
                        for entry in lines:
                            log.write(json.dumps(entry) + "\n")
                    continue
                else:
                    dst = os.path.join(self.data, "evidence", batch, name)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copyfile(src, dst)
            os.makedirs(os.path.join(self.data, "snapshots"), exist_ok=True)
            write_json(os.path.join(self.data, "snapshots", batch + ".promoted"), {"id": batch})
            os.remove(os.path.join(folder, "READY"))


class RealWriter:
    """Runs the real Node Writer once per wait."""

    def __init__(self, data_dir, now_iso="2026-11-28T09:00:00Z"):
        self.data = data_dir
        self.now_iso = now_iso
        self.outputs = []

    def __call__(self, seconds):
        done = subprocess.run(["node", os.path.join(ROOT, "test", "backend", "promote_cli.mjs"), self.data, self.now_iso], capture_output=True, text=True, timeout=60)
        self.outputs.append(done.stdout.strip() or done.stderr.strip())


class Clock:
    def __init__(self, start):
        self.moment = start

    def now(self):
        return self.moment

    def set(self, iso):
        self.moment = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(timezone.utc)


class Wake:
    def __init__(self, fail=False):
        self.infos = []
        self.fail = fail

    def __call__(self, info):
        self.infos.append(info)
        if self.fail:
            raise RuntimeError("the gateway refused to open a session")


def make_env(data, home, sexton, clock, writer, wake=None, ticks=None):
    tick = {"t": 0.0}

    def clock_fn():
        return tick["t"]

    def sleep(seconds):
        tick["t"] += seconds
        writer(seconds)

    env = rounds.Env(data_dir=data, home=home, now=clock.now, clock=clock_fn, sleep=sleep, runner=sexton, wake=wake or Wake(), cache_root=os.path.join(home, ".npm", "_npx"))
    env.tick = tick
    return env


def set_config(data, **values):
    config = {"schema": 1, "demoMode": False, "repositories": [], "workspaceTarget": False, "workspaceFolders": [], "sexton": {"command": "sexton"}, "timezone": "UTC", "hour": 6}
    config.update(values)
    write_json(os.path.join(data, "config", "config.json"), config)


def temp_dirs():
    base = tempfile.mkdtemp()
    data = os.path.join(base, "data")
    home = os.path.join(base, "home")
    for sub in ("evidence", "snapshots", "config", "staging", "runtime"):
        os.makedirs(os.path.join(data, sub))
    os.makedirs(home)
    return data, home
