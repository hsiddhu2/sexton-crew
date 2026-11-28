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


class ScanFailure(Exception):
    def __init__(self, reason, sexton_unavailable=False):
        super().__init__(reason)
        self.reason = reason
        self.sexton_unavailable = sexton_unavailable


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
        raise ScanFailure(line, sexton_unavailable=result.returncode in (124, 126, 127) or bool(UNAVAILABLE.search(text or "")))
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
    out = []
    for raw in report["packages"]:
        if versions is not None:
            source = versions.get(raw["name"], "registry-today")
        else:
            source = locked_default if raw["name"] in unlocked else "lock"
        out.append(snap.package_from_sexton(raw, source))
    return sorted(out, key=lambda p: p["name"])
