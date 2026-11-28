"""Find the exact version of each npm package. Requirements 4.4 and 4.5.

Order: an exact version in the spec (declared), a lock file (lock), the npx cache lock (cache), the registry today (registry-today).
A tag or a range is never scanned as a version.
"""
import json
import os
import re

from .spec_parse import EXACT

RANGE_LIKE = re.compile(r"^[\^~<>=*xX0-9| .-]")
MAX_FILE = 4 * 1024 * 1024


def read_json(path):
    try:
        if os.path.getsize(path) > MAX_FILE:
            return None
        with open(path, encoding="utf-8") as handle:
            value = json.load(handle)
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def npx_cache_versions(root):
    """Map package name to the version the newest npx cache folder holds for it. Reads only package.json and package-lock.json."""
    found = {}
    try:
        folders = [os.path.join(root, name) for name in os.listdir(root)]
    except OSError:
        return found
    folders = [f for f in folders if os.path.isdir(f)]
    folders.sort(key=lambda f: os.path.getmtime(f))
    for folder in folders:
        package = read_json(os.path.join(folder, "package.json"))
        lock = read_json(os.path.join(folder, "package-lock.json"))
        if not package or not lock:
            continue
        wanted = package.get("dependencies")
        packages = lock.get("packages")
        if not isinstance(wanted, dict) or not isinstance(packages, dict):
            continue
        for name in wanted:
            entry = packages.get("node_modules/" + name)
            version = entry.get("version") if isinstance(entry, dict) else None
            if isinstance(version, str) and EXACT.match(version):
                found[name] = version
    return found


def lock_versions(lock_path):
    """Versions from a package-lock.json file, by package name."""
    lock = read_json(lock_path)
    out = {}
    packages = lock.get("packages") if lock else None
    if isinstance(packages, dict):
        for key, entry in packages.items():
            if key.startswith("node_modules/") and "/node_modules/" not in key[1:] and isinstance(entry, dict):
                version = entry.get("version")
                if isinstance(version, str) and EXACT.match(version):
                    out[key[len("node_modules/"):]] = version
    return out


def registry_version(runner, name, requested, timeout=60):
    """The version the registry gives today for name@requested, or None. Runs `npm view`."""
    spec = "%s@%s" % (name, requested or "latest")
    result = runner.run(["npm", "view", spec, "version", "--json"], timeout)
    if result.returncode != 0:
        return None
    try:
        value = json.loads(result.stdout)
    except ValueError:
        return None
    if isinstance(value, list):
        value = value[-1] if value else None
    return value if isinstance(value, str) and EXACT.match(value) else None


def resolve(spec, runner, cache, lock=None):
    """Return (version, source) for a spec {"name", "requested", "exact"}, or (None, reason)."""
    if spec.get("exact"):
        return spec["exact"], "declared"
    name, requested = spec["name"], spec.get("requested")
    if isinstance(spec.get("lock"), str) and EXACT.match(spec["lock"]):
        return spec["lock"], "lock"
    if lock and name in lock:
        return lock[name], "lock"
    is_range = bool(requested) and bool(RANGE_LIKE.match(requested))
    if not is_range and name in cache:
        return cache[name], "cache"
    version = registry_version(runner, name, requested)
    if version:
        return version, "registry-today"
    return None, "the registry gave no version"
