"""Read the npm Package spec out of a launch command. Pure. Requirements 4.2 and 4.3.

Only `npx` and `npm exec` start an npm package here. Every other launcher is "not an npm package" and is not scanned.
The result never holds an argument other than the package spec itself, so an argument that carries a token is never kept.
"""
import os
import re

NOT_NPM = "not an npm package"
NAME = re.compile(r"^(@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._~-]*$")
EXACT = re.compile(r"^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$")
REQUEST = re.compile(r"^[A-Za-z0-9._^~<>=*| -]{1,50}$")
# Flags of npx and npm exec that take a value in the next argument.
# Flags that take no value. A flag that is in neither set makes the command unreadable, because its next argument could be a secret.
PLAIN_FLAGS = {"-y", "--yes", "-n", "--no", "--no-install", "--prefer-online", "--prefer-offline", "--offline", "-q", "--quiet", "--silent", "--verbose", "--no-warnings", "--ws", "--workspaces", "--include-workspace-root", "--no-yes"}
UNREADABLE = "package spec unreadable"
VALUE_FLAGS = {"-p", "--package", "-c", "--call", "--registry", "--prefix", "--cache", "--userconfig", "--loglevel", "-w", "--workspace", "--node-options"}
PACKAGE_FLAGS = {"-p", "--package"}


def launcher_name(command):
    base = os.path.basename(str(command or "")).lower()
    for suffix in (".cmd", ".exe", ".bat"):
        if base.endswith(suffix):
            base = base[: -len(suffix)]
    return base


KNOWN_LAUNCHERS = ("uvx", "uv", "pipx", "pip", "node", "deno", "bun", "bunx", "pnpm", "yarn", "docker", "podman", "python", "python3", "java", "bash", "sh", "zsh", "kirocrew", "go", "cargo", "dotnet", "ruby", "remote")


def public_launcher(name):
    """Only a well-known launcher name is kept, so an odd command name cannot carry a secret into a file."""
    return name if name in KNOWN_LAUNCHERS else "other"


def split_spec(text):
    """Split `name`, `name@tag`, `@scope/name@1.2.3`. Return (name, requested) or None when it is not a registry spec."""
    if not isinstance(text, str) or not text or len(text) > 214:
        return None
    if "://" in text or text.startswith((".", "/", "~", "file:", "git+", "github:", "gitlab:", "bitbucket:", "npm:")) or "\\" in text:
        return None
    at = text.rfind("@")
    if at > 0:
        name, requested = text[:at], text[at + 1 :]
    else:
        name, requested = text, ""
    if not NAME.match(name):
        return None
    if requested and not REQUEST.match(requested) and not EXACT.match(requested):
        return None
    return name, requested or None


def _collect_package(args):
    """Return the first package spec in an argument list after the flags, or None."""
    packages = []
    index = 0
    while index < len(args):
        arg = args[index]
        if not isinstance(arg, str):
            index += 1
            continue
        if arg == "--":
            break
        if arg.startswith("-"):
            flag, eq, value = arg.partition("=")
            if flag in PACKAGE_FLAGS:
                if eq:
                    packages.append(value)
                elif index + 1 < len(args):
                    packages.append(str(args[index + 1]))
                    index += 1
            elif flag in VALUE_FLAGS and not eq:
                index += 1
            elif flag not in VALUE_FLAGS and flag not in PLAIN_FLAGS:
                return None
            index += 1
            continue
        if not packages:
            packages.append(arg)
        break
    return packages[0] if packages else None


def parse_launch(command, args):
    """Return {"kind": "npm", "name", "requested", "exact"} or {"kind": "not-npm", "launcher"}."""
    launcher = launcher_name(command)
    args = list(args) if isinstance(args, (list, tuple)) else []
    spec = None
    if launcher == "npx":
        spec = _collect_package(args)
    elif launcher == "npm" and args and str(args[0]) in ("exec", "x"):
        spec = _collect_package(args[1:])
    else:
        return {"kind": "not-npm", "launcher": public_launcher(launcher), "label": NOT_NPM}
    parsed = split_spec(spec) if spec else None
    if parsed is None:
        return {"kind": "not-npm", "launcher": launcher, "label": UNREADABLE}
    name, requested = parsed
    exact = requested if requested and EXACT.match(requested) else None
    return {"kind": "npm", "name": name, "requested": None if exact else requested, "exact": exact}
