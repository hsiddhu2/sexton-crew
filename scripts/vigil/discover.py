"""Read the agent workspace's npm packages. Requirements 4.1 to 4.3, 4.7 and 4.8.

Only the fields `command`, `args`, `mcpServers` and `backend` are read. No `env` value, no header value and no token is read,
stored or logged. A server not started through `npx` or `npm exec` is listed as "not an npm package" and is not scanned.
"""
import glob
import os

from .spec_parse import parse_launch, split_spec, EXACT, NOT_NPM
from .versions import read_json, lock_versions

SOURCE_USER = "user MCP file"
SOURCE_WORKSPACE = "workspace MCP file"
SOURCE_APP = "Crew app"
SOURCE_POWER = "Kiro Power"


class Discovery:
    def __init__(self):
        self.specs = []  # {"name", "requested", "exact", "usedBy": [{"server", "source", "app"?}], "lock"?}
        self.not_npm = []  # {"server", "launcher", "source", "label"}
        self.lines = []  # plain Night log texts
        self.cap_hit = False

    def add_spec(self, parsed, server, source, app=None, locked=None):
        use = {"server": server, "source": source}
        if app:
            use["app"] = app
        for existing in self.specs:
            if existing["name"] == parsed["name"]:
                if existing["usedBy"] and use not in existing["usedBy"]:
                    existing["usedBy"].append(use)
                if (existing.get("exact") or existing.get("requested")) != (parsed.get("exact") or parsed.get("requested")):
                    note = "%s is started with two different versions. The first one is scanned." % parsed["name"]
                    if note not in self.lines:
                        self.lines.append(note)
                return
        entry = {"name": parsed["name"], "requested": parsed.get("requested"), "exact": parsed.get("exact"), "usedBy": [use]}
        if locked:
            entry["lock"] = locked
        self.specs.append(entry)

    def add_not_npm(self, server, launcher, source, app=None):
        item = {"server": str(server)[:80], "launcher": launcher, "source": source, "label": NOT_NPM}
        if app:
            item["app"] = app
        if item not in self.not_npm:
            self.not_npm.append(item)


def mcp_servers(document):
    """(server name, command, args) for each server. Reads nothing else from a server."""
    servers = document.get("mcpServers") if isinstance(document, dict) else None
    out = []
    if isinstance(servers, dict):
        for name in sorted(servers):
            body = servers[name]
            if isinstance(body, dict):
                command = body.get("command")
                args = body.get("args")
                out.append((str(name), command if isinstance(command, str) else "", args if isinstance(args, list) else []))
    return out


def _add_servers(found, document, source, app=None):
    for name, command, args in mcp_servers(document):
        if not command:
            found.add_not_npm(name, "remote", source, app)
            continue
        parsed = parse_launch(command, args)
        if parsed["kind"] == "npm":
            found.add_spec(parsed, name, source, app)
        else:
            found.add_not_npm(name, parsed["launcher"], source, app)


def _read_source(found, path, kind):
    document = read_json(path)
    if document is None:
        found.lines.append("%s: not found or not readable." % kind)
    return document


def _backend_packages(found, app_dir, app_name, backend):
    """The npm packages a Node backend of a Crew app installs for itself. Reads package.json and package-lock.json only."""
    entry = backend.get("entryPoint") if isinstance(backend, dict) else None
    if not isinstance(entry, str) or not entry.endswith((".mjs", ".js", ".cjs")) or entry.startswith(("/", "..")):
        return
    folder = os.path.dirname(os.path.join(app_dir, entry))
    package = read_json(os.path.join(folder, "package.json"))
    if not package or not isinstance(package.get("dependencies"), dict):
        return
    locked = lock_versions(os.path.join(folder, "package-lock.json"))
    for name, requested in sorted(package["dependencies"].items()):
        parsed = split_spec("%s@%s" % (name, requested) if isinstance(requested, str) else name)
        if parsed is None:
            found.add_not_npm(name, "other", SOURCE_APP, app_name)
            continue
        pname, req = parsed
        exact = req if req and EXACT.match(req) else None
        spec = {"name": pname, "requested": None if exact else req, "exact": exact}
        found.add_spec(spec, "backend", SOURCE_APP, app_name, locked=locked.get(pname))


def discover(home, workspace_folders=()):
    """Read every Workspace source under `home` and the named folders. Returns a Discovery."""
    found = Discovery()
    user_file = os.path.join(home, ".kiro", "settings", "mcp.json")
    document = _read_source(found, user_file, SOURCE_USER)
    if document is not None:
        _add_servers(found, document, SOURCE_USER)
    for folder in workspace_folders:
        document = _read_source(found, os.path.join(folder, ".kiro", "settings", "mcp.json"), SOURCE_WORKSPACE)
        if document is not None:
            _add_servers(found, document, SOURCE_WORKSPACE)
    app_files = sorted(glob.glob(os.path.join(home, ".kiro", "crew", "apps", "*", "app.json")))
    if not app_files:
        found.lines.append("%s: none found." % SOURCE_APP)
    for path in app_files:
        document = read_json(path)
        app_name = os.path.basename(os.path.dirname(path))
        if document is None:
            found.lines.append("%s: one app.json could not be read." % SOURCE_APP)
            continue
        _add_servers(found, document, SOURCE_APP, app_name)
        _backend_packages(found, os.path.dirname(path), app_name, document.get("backend"))
    power_files = sorted(glob.glob(os.path.join(home, ".kiro", "powers", "installed", "*", "mcp.json")))
    if not power_files:
        found.lines.append("%s: none found." % SOURCE_POWER)
    for path in power_files:
        document = read_json(path)
        if document is None:
            found.lines.append("%s: one mcp.json could not be read." % SOURCE_POWER)
            continue
        _add_servers(found, document, SOURCE_POWER, os.path.basename(os.path.dirname(path)))
    found.specs.sort(key=lambda s: s["name"])
    found.not_npm.sort(key=lambda s: (s["source"], s.get("app", ""), s["server"]))
    return found
