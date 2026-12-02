"""Read the configuration the Writer stored. Requirement 3. The Round script only reads it. The Writer is the one that writes it."""
import json
import os

MAX_REPOSITORIES = 20
MAX_PACKAGES = 100
DEFAULT_COMMAND = "npx --yes sexton@0.1.1"


def system_timezone():
    """The local IANA zone name, or UTC when it cannot be told."""
    name = os.environ.get("TZ", "")
    if name and "/" in name:
        return name.lstrip(":")
    try:
        target = os.path.realpath("/etc/localtime")
        marker = "zoneinfo/"
        if marker in target:
            return target.split(marker, 1)[1]
    except OSError:
        pass
    return "UTC"


def defaults():
    return {
        "schema": 1,
        "demoMode": True,
        "repositories": [],
        "workspaceTarget": False,
        "workspaceFolders": [],
        "sexton": {"command": DEFAULT_COMMAND},
        "timezone": system_timezone(),
        "hour": 6,
    }


def load(path):
    """Return (config, problem). A missing file gives the defaults. A damaged file gives the defaults and a plain problem text."""
    base = defaults()
    try:
        with open(path, encoding="utf-8") as handle:
            stored = json.load(handle)
    except FileNotFoundError:
        return base, None
    except (OSError, ValueError):
        return base, "the configuration file could not be read"
    if not isinstance(stored, dict):
        return base, "the configuration file is not an object"
    merged = dict(base)
    merged.update({k: v for k, v in stored.items() if k in base})
    problems = []
    if not isinstance(merged["demoMode"], bool) or not isinstance(merged["workspaceTarget"], bool):
        problems.append("a switch is not true or false")
    if not isinstance(merged["repositories"], list) or not all(isinstance(r, str) for r in merged["repositories"]):
        problems.append("the repository list is not a list of addresses")
    if not isinstance(merged["workspaceFolders"], list) or not all(isinstance(r, str) for r in merged["workspaceFolders"]):
        problems.append("the folder list is not a list of paths")
    command = (merged.get("sexton") or {}).get("command") if isinstance(merged.get("sexton"), dict) else None
    if not isinstance(command, str) or not command.strip():
        problems.append("the Sexton command is missing")
    if not isinstance(merged["hour"], int) or isinstance(merged["hour"], bool) or not 0 <= merged["hour"] <= 23:
        problems.append("the hour is not from 0 to 23")
    if not isinstance(merged["timezone"], str):
        problems.append("the time zone is not text")
    else:
        try:
            from zoneinfo import ZoneInfo

            ZoneInfo(merged["timezone"])
        except Exception:
            problems.append("the time zone is not known")
    if problems:
        return base, "the configuration is not valid: " + problems[0]
    return merged, None


def load_waivers(path):
    try:
        with open(path, encoding="utf-8") as handle:
            value = json.load(handle)
    except (OSError, ValueError):
        return []
    items = value.get("waivers") if isinstance(value, dict) else value
    return [w for w in items if isinstance(w, dict)] if isinstance(items, list) else []
