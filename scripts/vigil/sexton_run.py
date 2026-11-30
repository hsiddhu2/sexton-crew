"""Run `sexton scan` and read its output. Requirements 4.6, 5.3, 5.6, 14.1 and 14.2.

The throwaway folder holds one exact version per npm package. The real folders of the MCP servers and apps are never scanned.
"""
import json
import os
import re
import shlex

from . import redact
from . import snapshot as snap
from .spec_parse import EXACT

PLACEHOLDER_REPO = "https://github.com/sexton-vigil/workspace"
SCAN_TIMEOUT = 300
# Text in the command's own error that means Sexton itself could not start.
UNAVAILABLE = re.compile(r"(ETARGET|EBADENGINE|Unsupported engine|command not found|not found in registry|(E404|404 Not Found)[^\n]*sexton|sexton[^\n]*(E404|404 Not Found))", re.IGNORECASE)


# Why a scan could not finish. The page turns each kind into plain advice for the owner.
KIND_TIMEOUT = "timeout"
KIND_SEXTON = "sexton"
KIND_SCAN = "scan"


class ScanFailure(Exception):
    def __init__(self, reason, sexton_unavailable=False, kind=None):
        # Stored without a closing period, so every sentence that quotes it ends in exactly one.
        reason = str(reason).rstrip(" .") or "the scan failed"
        super().__init__(reason)
        self.reason = reason
        self.sexton_unavailable = sexton_unavailable
        self.kind = kind or (KIND_SEXTON if sexton_unavailable else KIND_SCAN)


def build_throwaway(base_dir, name, pairs):
    """Write package.json with exact dependencies. pairs is [(package name, exact version)]. Returns the folder."""
    folder = os.path.join(base_dir, name)
    os.makedirs(folder, exist_ok=True)
    dependencies = {}
    for package, version in sorted(pairs):
        if not EXACT.match(version):
            raise ValueError("a throwaway folder takes exact versions only")
        dependencies[package] = version
    with open(os.path.join(folder, "package.json"), "w", encoding="utf-8") as handle:
        json.dump({"name": "vigil-throwaway", "version": "0.0.0", "private": True, "dependencies": dependencies}, handle, indent=2)
    return folder


def command_argv(command):
    argv = shlex.split(command)
    if not argv:
        raise ValueError("the Sexton command is empty")
    return argv


def last_line(text):
    lines = [line for line in str(text).splitlines() if line.strip()]
    return redact.safe_line(lines[-1]) if lines else ""


def scan(runner, command, target, out_file, repo=None, timeout=SCAN_TIMEOUT):
    """Run one scan. target is a folder or a GitHub repository address. Returns the parsed output file.

    Raises ScanFailure with one plain line, and marks it when Sexton itself is unavailable.
    """
    argv = command_argv(command) + ["scan", target]
    if repo:
        argv += ["--repo", repo]
    argv += ["--out", out_file]
    try:
        os.remove(out_file)
    except FileNotFoundError:
        pass
    result = runner.run(argv, timeout)
    text = result.stderr or result.stdout
    if result.returncode not in (0, 1) or not os.path.exists(out_file):
        line = last_line(text) or "the scan wrote nothing"
        # A timeout (124) says this one scan took too long, not that Sexton cannot start. The other targets still run.
        if result.returncode == 124:
            raise ScanFailure("the scan did not finish in %d seconds" % timeout, kind=KIND_TIMEOUT)
        raise ScanFailure(line, sexton_unavailable=result.returncode in (126, 127) or bool(UNAVAILABLE.search(text or "")))
    try:
        with open(out_file, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        raise ScanFailure("the scan output could not be read")
    packages = ((data or {}).get("report") or {}).get("packages")
    if not isinstance(packages, list):
        raise ScanFailure("the scan output has no packages")
    return data


def packages_from_scan(data, versions=None, locked_default="registry-today"):
    """Snapshot packages from a Sexton scan.

    versions maps package name to its version source, for the throwaway folders of the Workspace target.
    For a repository scan, Sexton says which packages it resolved from ranges, and those are "registry-today". The rest are "lock".
    """
    report = data["report"]
    unlocked = set((report.get("scan") or {}).get("unlockedPackages") or [])
    remedies = remedies_from_scan(data)
    out = []
    for raw in report["packages"]:
        if versions is not None:
            source = versions.get(raw["name"], "registry-today")
        else:
            source = locked_default if raw["name"] in unlocked else "lock"
        package = snap.package_from_sexton(raw, source)
        if raw["name"] in remedies:
            package["remedy"] = remedies[raw["name"]]
        out.append(package)
    return sorted(out, key=lambda p: p["name"])


def remedy_of(item):
    """The part of one Sexton remediation that the Brief may name: the kind, the safe version and Sexton's own summary."""
    if not isinstance(item, dict) or not isinstance(item.get("packageName"), str):
        return None
    out = {"kind": str(item.get("kind", ""))[:40], "status": str(item.get("status", ""))[:40], "summary": str(item.get("summary", ""))[:300], "safeVersion": None}
    if item.get("status") == "proposed" and isinstance(item.get("chosenVersion"), str):
        out["safeVersion"] = item["chosenVersion"][:80]
    for edit in ((item.get("intent") or {}).get("files") or []):
        if isinstance(edit, dict) and edit.get("op") == "add-dependency" and isinstance(edit.get("name"), str):
            out["replacement"] = {"name": edit["name"][:200], "range": str(edit.get("range", ""))[:80]}
    return out


def remedies_from_scan(data):
    """Sexton's proposed remediations, by package name. Nothing is changed in any repository."""
    out = {}
    for item in data.get("remediations") or []:
        remedy = remedy_of(item)
        if remedy is not None:
            out[item["packageName"]] = remedy
    return out
