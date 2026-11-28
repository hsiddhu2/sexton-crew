"""Gate for marking a spec task done.

Kiro runs this before the `taskStatus` tool. The tool call arrives as JSON on
standard input. When it asks for the status `completed`, this script runs the
manifest check and then the full test suite. A failure exits with code 2, which
blocks the status change and shows the message on standard error. Every other
call passes.
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


def wants_done(payload):
    tool_input = payload.get("tool_input") or payload.get("toolInput") or {}
    return str(tool_input.get("status", "")).lower() in ("completed", "complete", "done")


def run(argv):
    result = subprocess.run(argv, cwd=ROOT, capture_output=True, text=True)
    return result.returncode, (result.stdout + result.stderr)[-3000:]


def main():
    try:
        payload = json.load(sys.stdin)
    except (ValueError, OSError):
        payload = {}
    if not wants_done(payload):
        return 0
    steps = []
    if os.path.exists(os.path.join(ROOT, "app.json")):
        steps.append(("manifest check", [sys.executable, "-m", "unittest", "test.test_manifest"]))
    if os.path.isdir(os.path.join(ROOT, "test")):
        steps.append(("python tests", [sys.executable, "-m", "unittest", "discover", "-s", "test", "-t", ".", "-p", "test_*.py"]))
        node_tests = sorted(
            os.path.join(folder, name)
            for folder, _, names in os.walk(os.path.join(ROOT, "test"))
            for name in names
            if name.endswith(".test.mjs")
        )
        if node_tests:
            steps.append(("node tests", ["node", "--test"] + node_tests))
    vitest = os.path.join(ROOT, "ui-src", "node_modules", ".bin", "vitest")
    if os.path.exists(vitest):
        steps.append(("page tests", [vitest, "run", "--root", os.path.join(ROOT, "ui-src")]))
    for label, argv in steps:
        code, text = run(argv)
        if code != 0:
            sys.stderr.write("Not marking the task done. %s failed.\n%s\n" % (label, text))
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
