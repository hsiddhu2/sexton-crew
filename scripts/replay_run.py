"""Run one replay through the real diff and gate. The Writer starts it with a fixed argument list and reads stdout.

Usage: replay_run.py <slug> <replay file>. It reads one file, prints one JSON document and makes no other call.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from vigil import replay  # noqa: E402


def main(argv):
    if len(argv) != 3:
        sys.stderr.write("usage: replay_run.py <slug> <replay file>\n")
        return 2
    slug, path = argv[1], argv[2]
    try:
        with open(path, encoding="utf-8") as handle:
            record = json.load(handle)
        out = replay.run(record, slug)
    except (OSError, ValueError) as error:
        sys.stdout.write(json.dumps({"error": str(error)[:200]}) + "\n")
        return 1
    sys.stdout.write(json.dumps(out, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
