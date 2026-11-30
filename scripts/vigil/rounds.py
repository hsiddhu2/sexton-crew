"""One Round. The job makes no model call. Its only outside calls are `sexton` and `npm view`, through the runner.

The Judge is woken through `env.wake`, and only when the gate passed a Material change. Requirements 5, 6, 7, 8.1, 13 and 14.
"""
import glob
import json
import os
import re
import uuid
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from . import brief_template, config as cfg, diff, discover as disc, due, gate, locking, redact, sexton_run, stage
from . import snapshot as snap
from . import versions as ver

DEMO_TEXT = "Demo mode is on. The nightly job did not scan, so there was no round for the Judge."
# The job's own `timeout` in app.json. Kiro Crew 0.13.1 needs `timeout_secs` (1500) to be at least `timeout` plus 5.
JOB_SECONDS = 1495
WRITER_WAIT_SECONDS = 180
WAKE_MARGIN_SECONDS = 30
# Scans stop at this point of the run, so that the wait for the Writer and the wake still fit inside the job's own limit.
TIME_LIMIT_SECONDS = JOB_SECONDS - WRITER_WAIT_SECONDS - WAKE_MARGIN_SECONDS
MIN_SCAN_SECONDS = 30
REPO_URL = re.compile(r"^https://github\.com/([A-Za-z0-9][A-Za-z0-9-]{0,38})/([A-Za-z0-9._-]{1,100})$")
MAX_SCAN_BYTES = 4500000
REPLAY_SLUGS = ("axios", "keyv")
REPLAY_RUN_ID = re.compile(r"^\d{10,16}-[0-9a-f]{6}$")


class Paths:
    def __init__(self, data_dir):
        self.data = data_dir
        self.evidence = os.path.join(data_dir, "evidence")
        self.snapshots = os.path.join(data_dir, "snapshots")
        self.config = os.path.join(data_dir, "config")
        self.staging = os.path.join(data_dir, "staging")
        self.runtime = os.path.join(data_dir, "runtime")
        self.config_file = os.path.join(self.config, "config.json")
        self.waivers_file = os.path.join(self.config, "waivers.json")
        self.lock_file = os.path.join(self.runtime, "round.lock")
        self.request_file = os.path.join(self.runtime, "request.json")
        self.replay_request = os.path.join(self.runtime, "replay-judge.json")
        self.replay = os.path.join(data_dir, "replay")
        self.nightlog = os.path.join(self.snapshots, "nightlog.jsonl")


class Env:
    """What a Round needs from the outside. Tests give fakes for each of these."""

    def __init__(self, data_dir, home, now, clock, sleep, runner, wake, cache_root=None):
        self.paths = Paths(data_dir)
        self.home = home
        self.now = now  # () -> aware datetime
        self.clock = clock  # () -> seconds
        self.sleep = sleep  # (seconds) -> None
        self.runner = runner
        self.wake = wake  # (info dict) -> None
        self.cache_root = cache_root or os.path.join(home, ".npm", "_npx")




def took(started, ended):
    """How long a Round ran, in words. The Night log line carries its own time, so the text names no clock time."""
    try:
        seconds = int((datetime.fromisoformat(ended.replace("Z", "+00:00")) - datetime.fromisoformat(started.replace("Z", "+00:00"))).total_seconds())
    except (AttributeError, TypeError, ValueError):
        return "an unknown time"
    seconds = max(0, seconds)
    minutes, rest = divmod(seconds, 60)
    if minutes == 0:
        return "%d second%s" % (rest, "" if rest == 1 else "s")
    return "%d minute%s %d second%s" % (minutes, "" if minutes == 1 else "s", rest, "" if rest == 1 else "s")
def iso(moment):
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def line(env, level, text):
    return {"at": iso(env.now()), "level": level, "text": redact.safe_line(text, 400)}


def recent_log(paths, count=30):
    try:
        with open(paths.nightlog, encoding="utf-8") as handle:
            rows = handle.read().splitlines()[-count:]
    except OSError:
        return []
    out = []
    for row in rows:
        try:
            out.append(json.loads(row))
        except ValueError:
            continue
    return out


def local_date(at, tz):
    try:
        return datetime.fromisoformat(str(at).replace("Z", "+00:00")).astimezone(ZoneInfo(tz)).date().isoformat()
    except (ValueError, TypeError):
        return ""


def already_logged(paths, text, night, tz="UTC"):
    return any(row.get("text") == text and local_date(row.get("at"), tz) >= night for row in recent_log(paths))


def stage_log(env, lines):
    batch = "log-%d-%s" % (int(env.now().timestamp()), uuid.uuid4().hex[:6])
    stage.write_batch(env.paths.staging, batch, {"nightlog.json": lines}, iso(env.now()))
    return batch


def load_history(paths):
    out = []
    for path in sorted(glob.glob(os.path.join(paths.snapshots, "snapshot-*.json"))):
        try:
            with open(path, encoding="utf-8") as handle:
                out.append(snap.decode(handle.read()))
        except (OSError, snap.SnapshotError):
            continue
    return out


def repository_target(url):
    match = REPO_URL.match(url.strip().rstrip("/").removesuffix(".git"))
    if not match:
        return None
    ident = re.sub(r"[^a-z0-9._-]", "-", ("repo-%s-%s" % match.groups()).lower())[:60].strip("-.")
    return {"id": ident, "kind": "repository", "label": "%s/%s" % match.groups(), "url": "https://github.com/%s/%s" % match.groups()}


def execute(env):
    """Run one Round if one is due. Returns a dict that says what happened."""
    paths = env.paths
    for folder in (paths.staging, paths.runtime):
        os.makedirs(folder, exist_ok=True)
    now = env.now()
    config, problem = cfg.load(paths.config_file)
    tz = config["timezone"]
    night_today = due.local_night(now, tz)
    replay_judge(env)
    if problem:
        text = "Rounds did not start. %s. Open the page and reset the configuration." % problem
        if not already_logged(paths, text, night_today, tz):
            stage_log(env, [line(env, "error", text)])
        return {"ran": False, "reason": "config"}
    if config["demoMode"]:
        if not already_logged(paths, DEMO_TEXT, night_today, tz):
            stage_log(env, [line(env, "info", DEMO_TEXT)])
        return {"ran": False, "reason": "demo"}
    history = load_history(paths)
    rounds = [
        {"night": s["night"], "trigger": s["round"].get("trigger"), "status": s["round"]["status"], "unreadable": sum(1 for t in s["targets"] if t["status"] != "ok"), "startedAt": s["round"].get("startedAt")}
        for s in history
    ]
    marker = os.path.exists(paths.request_file)
    decision = due.due(now, tz, config["hour"], rounds, locking.is_held(paths.lock_file, now.timestamp()), marker)
    if not decision.due:
        return {"ran": False, "reason": "not due"}
    repos = [t for t in (repository_target(u) for u in config["repositories"]) if t]
    cap_lines = []
    if len(repos) > cfg.MAX_REPOSITORIES:
        cap_lines.append("The limit of %d repositories was reached. %d were not scanned." % (cfg.MAX_REPOSITORIES, len(repos) - cfg.MAX_REPOSITORIES))
        repos = repos[: cfg.MAX_REPOSITORIES]
    if not repos and not config["workspaceTarget"]:
        text = "Nothing to watch. Add a repository or turn on the Workspace target."
        if not already_logged(paths, text, night_today, tz):
            stage_log(env, [line(env, "info", text)])
        return {"ran": False, "reason": "nothing to watch"}
    if not marker and any(name.startswith(decision.night + "-") for name in stage.pending_batches(paths.staging)):
        text = "A round is waiting for the Writer. It has not started another."
        if not already_logged(paths, text, night_today, tz):
            stage_log(env, [line(env, "warn", text)])
        return {"ran": False, "reason": "pending"}
    lock = locking.acquire(paths.lock_file, now.timestamp(), uuid.uuid4().hex)
    if lock is None:
        return {"ran": False, "reason": "lock"}
    try:
        if marker:
            try:
                os.remove(paths.request_file)
            except FileNotFoundError:
                pass
        return run_round(env, config, decision, repos, cap_lines, history)
    finally:
        lock.release()


def replay_judge(env):
    """The owner pressed "Run it with the Judge" on a replay. Wake the Judge once for that replay, then go on as usual.

    The replay folder is not a protected folder. The Judge reads the replay's input there and writes its Brief there.
    The Writer checks that Brief with the same Brief checks as a Round's. Nothing here touches evidence, snapshots or config.
    """
    paths = env.paths
    try:
        with open(paths.replay_request, encoding="utf-8") as handle:
            asked = json.load(handle)
    except (OSError, ValueError):
        return None
    try:
        os.remove(paths.replay_request)
    except FileNotFoundError:
        pass
    slug, run_id = str(asked.get("slug", "")), str(asked.get("runId", ""))
    if slug not in REPLAY_SLUGS or not REPLAY_RUN_ID.match(run_id):
        return None
    folder = os.path.join(paths.replay, slug, run_id)
    marker = os.path.join(folder, "woke.json")
    try:
        with open(os.path.join(folder, "judge-input.json"), encoding="utf-8") as handle:
            night = str(json.load(handle).get("night", ""))[:10]
    except (OSError, ValueError):
        return None
    if os.path.exists(marker):
        return None
    stage.write_atomic(marker, stage.to_bytes({"id": "replay-%s-%s" % (slug, run_id), "wokenAt": iso(env.now())}))
    try:
        env.wake({"roundId": "replay-%s-%s" % (slug, run_id), "night": night, "evidence": folder, "dropbox": folder})
    except Exception as error:  # the Writer shows the replay's changes as not judged
        stage.write_atomic(marker, stage.to_bytes({"id": "replay-%s-%s" % (slug, run_id), "failed": True, "reason": redact.safe_line(error, 120)}))
        return False
    stage_log(env, [line(env, "info", "The Judge was woken once for the %s replay, because you asked for it." % slug)])
    return True


def run_round(env, config, decision, repos, cap_lines, history):
    paths = env.paths
    started = env.now()
    started_clock = env.clock()
    night = decision.night
    number = stage.next_round_number(night, paths.evidence, paths.snapshots, paths.staging)
    round_id = "%s-%d" % (night, number)
    log = [line(env, "info", l) for l in cap_lines]
    scan_dir = os.path.join(paths.runtime, "scan-out", round_id)
    os.makedirs(scan_dir, exist_ok=True)
    targets, scan_files = [], {}
    time_limit_hit = False
    sexton_down = None
    unresolved_total = 0
    command = config["sexton"]["command"]

    plan = [("repository", r) for r in repos]
    if config["workspaceTarget"]:
        plan.append(("workspace", {"id": "workspace", "kind": "workspace", "label": "Workspace"}))
    # A retry scans only what tonight's earlier attempts could not read. A Target already read tonight is carried over
    # unchanged from the attempt that read it, so the graves stay whole and nothing is scanned twice.
    read_tonight = read_targets_tonight(history, night) if decision.trigger == "retry" else {}
    for index, (kind, item) in enumerate(plan):
        if item["id"] in read_tonight:
            carried, from_round = read_tonight[item["id"]]
            targets.append(dict(carried, carriedFrom=from_round))
            continue
        target = {"id": item["id"], "kind": kind, "label": item["label"], "status": "unavailable", "packages": []}
        targets.append(target)
        if sexton_down:
            target["reason"] = "Sexton unavailable"
            target["reasonKind"] = sexton_run.KIND_SEXTON
            continue
        left = TIME_LIMIT_SECONDS - (env.clock() - started_clock)
        if left < MIN_SCAN_SECONDS:
            time_limit_hit = True
            target["reason"] = "the time limit was reached before this target"
            target["reasonKind"] = "time-limit"
            log.append(line(env, "warn", "%s: not scanned, the time limit was reached." % item["label"]))
            continue
        out_file = os.path.join(scan_dir, item["id"] + ".json")
        try:
            if kind == "repository":
                data = sexton_run.scan(env.runner, command, item["url"], out_file, timeout=min(sexton_run.SCAN_TIMEOUT, int(left)))
                target["packages"] = sexton_run.packages_from_scan(data)
            else:
                data, extra = scan_workspace(env, config, scan_dir, out_file, log, min(sexton_run.SCAN_TIMEOUT, int(left)))
                target.update(extra["target"])
                unresolved_total += len(extra["target"].get("unresolved", []))
            target["status"] = "ok"
            if data is not None:
                scan_files["scan-%s.json" % item["id"]] = trim_scan(out_file)
        except sexton_run.ScanFailure as failure:
            target["reason"] = failure.reason
            target["reasonKind"] = failure.kind
            log.append(line(env, "error", "%s: the scan failed. %s." % (item["label"], failure.reason)))
            if failure.sexton_unavailable and not any(t["status"] == "ok" for t in targets):
                sexton_down = failure.reason
    ended = env.now()
    if sexton_down:
        status = "failed"
    elif any(t["status"] != "ok" for t in targets) or unresolved_total or time_limit_hit:
        status = "partial"
    else:
        status = "late-complete" if decision.late_minutes else "complete"
    info = {"id": round_id, "trigger": decision.trigger, "startedAt": iso(started), "endedAt": iso(ended), "status": status}
    unread_now = [t for t in targets if t["status"] != "ok"]
    # Keep the last full read of each package, so a night with a signal that could not be read never becomes a
    # change on the next night (Requirement 7.8). A carried-over Target already holds its own.
    for target in targets:
        if target["status"] != "ok" or target.get("carriedFrom"):
            continue
        found = diff.baseline_for(history, target["id"], round_id)
        earlier = {p["name"]: p for p in (found[1]["packages"] if found else [])}
        for package in target["packages"]:
            snap.carry_last_read(package, earlier.get(package["name"]), night)
    scheduled = decision.trigger in due.SCHEDULED
    if scheduled:
        info["attempt"] = decision.attempt
        if unread_now and decision.attempt >= due.MAX_ATTEMPTS:
            info["closed"] = True
    if decision.late_minutes:
        info["lateMinutes"] = decision.late_minutes
        log.append(line(env, "warn", "Round %s ran %d minutes late." % (round_id, decision.late_minutes)))
    snapshot = {"schema": 1, "night": night, "round": info, "targets": targets}
    snap.validate(snapshot)

    attempt_text = " Attempt %d of %d." % (decision.attempt, due.MAX_ATTEMPTS) if scheduled and (decision.attempt > 1 or unread_now) else ""
    closing = None
    if info.get("closed"):
        closing = "Night %s is closed as could not be read after %d attempts: %s. The next night starts fresh. You can still press Run tonight's rounds now." % (night, due.MAX_ATTEMPTS, ", ".join(t["label"] for t in unread_now))
    elif scheduled and unread_now:
        closing = "%s could not be read. It is tried again on a later hour, %d more time(s) at most." % (", ".join(t["label"] for t in unread_now), due.MAX_ATTEMPTS - decision.attempt)

    if status == "failed":
        scan_files = {}
        log.append(line(env, "error", "Round %s failed: Sexton unavailable. %s%s" % (round_id, sexton_down, attempt_text)))
        if closing:
            log.append(line(env, "warn", closing))
        files = {"snapshot.json": snap.encode(snapshot), "nightlog.json": log}
        stage.write_batch(paths.staging, round_id, files, iso(ended))
        stage.wait_promoted(paths.snapshots, round_id, WRITER_WAIT_SECONDS, env.clock, env.sleep)
        return {"ran": True, "roundId": round_id, "status": status, "material": 0, "woke": False}

    changes, notes = diff.compare(snapshot, history)
    baselines = {t["id"]: diff.baseline_for(history, t["id"], round_id) for t in targets}
    first_look_parts = [brief_template.first_look_part(t) for t in targets if baselines[t["id"]] is None]
    # Only a Target that was read tonight and compared can be named as "nothing that matters changed".
    compared_labels = [t["label"] for t in targets if baselines[t["id"]] is not None and t["status"] == "ok"]
    baseline_nights = sorted(b[0]["night"] for b in baselines.values() if b is not None)
    waivers = cfg.load_waivers(paths.waivers_file)
    gated = gate.gate(changes, waivers, ended)
    # No change is sent to the Judge twice in one night. One already in tonight's judge input is left out of this one.
    sent = sent_tonight(paths, night)
    already = [c for c in gated["material"] if c["id"] in sent]
    gated["material"] = [c for c in gated["material"] if c["id"] not in sent]
    for note in notes:
        log.append(line(env, "info", note))
    unread_signals = sum(1 for c in changes if c["kind"] == "signal-unavailable")
    unreadable = brief_template.unreadable_items(gated["unreadable"], {t["id"]: t["label"] for t in targets})
    not_comparable = brief_template.not_comparable_items(gated["notComparable"], {t["id"]: t["label"] for t in targets})
    for item in not_comparable:
        if item["nights"] == snap.UNREAD_NIGHTS_REPORTED:
            log.append(line(env, "warn", "%s in %s: %s could not be read for %d nights in a row. Vigil waits for a full read before it judges this package." % (item["package"], item["label"], ", ".join(item["signals"]), item["nights"])))
    counts = {
        "targets": len(targets),
        "packages": sum(len(t["packages"]) for t in targets),
        "unavailable": sum(1 for t in targets if t["status"] != "ok"),
        "firstLook": len(first_look_parts),
        "changes": len(changes),
        "material": len(gated["material"]),
        "keptQuiet": len(gated["keptQuiet"]),
        "leftOut": gated["leftOut"],
        "notMaterial": gated["ignored"],
        "unreadSignals": unread_signals,
        "unreadable": len(gated["unreadable"]),
        "notComparable": len(gated["notComparable"]),
        "alreadyJudged": len(already),
    }
    wakes = bool(gated["material"])
    log.append(
        line(
            env,
            "info",
            "Round %s (%s) %s. Night %s. It took %s. Targets scanned: %d. Changes found: %d. Material changes: %d. Judge: %s.%s%s"
            % (
                round_id,
                decision.trigger,
                status,
                night,
                took(info["startedAt"], info["endedAt"]),
                counts["targets"] - counts["unavailable"],
                counts["changes"],
                counts["material"],
                "woken" if wakes else "not woken",
                " %d change(s) were already sent to the Judge tonight and were not sent again." % len(already) if already else "",
                attempt_text,
            ),
        )
    )
    if closing:
        log.append(line(env, "warn", closing))
    files = dict(scan_files)
    files["snapshot.json"] = snap.encode(snapshot)
    files["changes.json"] = {
        "schema": 1,
        "night": night,
        "roundId": round_id,
        "changes": changes,
        "material": [c["id"] for c in gated["material"]],
        "keptQuiet": gated["keptQuiet"],
        "leftOut": gated["leftOut"],
        "notMaterial": gated["ignored"],
        "unreadable": [c["id"] for c in gated["unreadable"]],
        "notComparable": [c["id"] for c in gated["notComparable"]],
        "alreadyJudged": [c["id"] for c in already],
    }
    if wakes:
        files["judge-input.json"] = {
            "schema": 1,
            "night": night,
            "roundId": round_id,
            "round": {"status": status, "endedAt": info["endedAt"], "trigger": decision.trigger},
            "counts": counts,
            "changes": gated["material"],
            "keptQuiet": gated["keptQuiet"],
            "leftOut": gated["leftOut"],
            "evidence": {"folder": "evidence/" + round_id, "files": sorted(scan_files)},
            "firstLook": first_look_parts,
            "unreadable": unreadable,
            "notComparable": not_comparable,
        }
    elif first_look_parts:
        files["brief.json"] = brief_template.first_look_brief(night, round_id, info, counts, first_look_parts, compared_labels, gated["keptQuiet"], gated["leftOut"], unreadable, not_comparable)
    else:
        files["brief.json"] = brief_template.quiet_brief(night, round_id, info, counts, baseline_nights[-1] if baseline_nights else None, gated["keptQuiet"], gated["leftOut"], unreadable, not_comparable)
    files["nightlog.json"] = log
    stage.write_batch(paths.staging, round_id, files, iso(ended))
    ok = stage.wait_promoted(paths.snapshots, round_id, WRITER_WAIT_SECONDS, env.clock, env.sleep)
    outcome = {"ran": True, "roundId": round_id, "status": status, "material": len(gated["material"]), "woke": False, "pending": not ok}
    if not ok:
        stage_log(env, [line(env, "error", "Round %s failed: Writer not running. Its files wait in staging and are stored when the Writer is back. No Judge was woken for it." % round_id)])
        return outcome
    if wakes:
        marker = os.path.join(paths.runtime, "woke-%s.json" % round_id)
        stage.write_atomic(marker, stage.to_bytes({"id": round_id, "wokenAt": iso(env.now())}))
        try:
            env.wake({"roundId": round_id, "night": night, "evidence": os.path.join(paths.evidence, round_id), "dropbox": os.path.join(paths.staging, round_id)})
            outcome["woke"] = True
        except Exception as error:  # the Judge could not be started. The Writer will show the changes as not judged.
            stage.write_atomic(marker, stage.to_bytes({"id": round_id, "failed": True, "reason": redact.safe_line(error, 120)}))
            stage_log(env, [line(env, "warn", "Round %s: the Judge could not be started. %s" % (round_id, redact.safe_line(error, 160)))])
    return outcome


def read_targets_tonight(history, night):
    """Targets read by tonight's earlier scheduled attempts: id -> (target, round id), from the latest that read it."""
    out = {}
    for item in sorted((h for h in history if h["night"] == night and h["round"].get("trigger") in due.SCHEDULED), key=lambda h: snap.round_key(h["round"]["id"])):
        for target in item["targets"]:
            if target["status"] == "ok":
                clean = {k: v for k, v in target.items() if k != "carriedFrom"}
                out[target["id"]] = (clean, target.get("carriedFrom") or item["round"]["id"])
    return out


def sent_tonight(paths, night):
    """Ids of every change already in a judge input of this night."""
    ids = set()
    for path in glob.glob(os.path.join(paths.evidence, night + "-*", "judge-input.json")):
        try:
            with open(path, encoding="utf-8") as handle:
                ids.update(c.get("id") for c in (json.load(handle).get("changes") or []) if isinstance(c, dict))
        except (OSError, ValueError):
            continue
    return ids


def trim_scan(path):
    with open(path, "rb") as handle:
        data = handle.read()
    if len(data) <= MAX_SCAN_BYTES:
        return data
    value = json.loads(data)
    value.pop("remediations", None)
    value.pop("policy", None)
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode("utf-8")


def scan_workspace(env, config, scan_dir, out_file, log, timeout):
    """Read the Workspace sources, find exact versions, scan a throwaway folder. Returns (scan data or None, extra)."""
    found = disc.discover(env.home, config["workspaceFolders"])
    for text in found.lines:
        log.append(line(env, "info", "Workspace: " + text))
    specs = found.specs
    if len(specs) > cfg.MAX_PACKAGES:
        log.append(line(env, "warn", "Workspace: the limit of %d packages was reached. %d were not scanned." % (cfg.MAX_PACKAGES, len(specs) - cfg.MAX_PACKAGES)))
        specs = specs[: cfg.MAX_PACKAGES]
    cache = ver.npx_cache_versions(env.cache_root)
    pairs, sources, unresolved, used_by = [], {}, [], {}
    for spec in specs:
        version, source = ver.resolve(spec, env.runner, cache)
        if version is None:
            unresolved.append({"name": spec["name"], "reason": source})
            log.append(line(env, "warn", "Workspace: %s was not scanned. %s." % (spec["name"], source)))
            continue
        pairs.append((spec["name"], version))
        sources[spec["name"]] = source
        used_by[spec["name"]] = spec["usedBy"]
    extra = {"target": {"notNpm": found.not_npm, "unresolved": unresolved}}
    log.append(line(env, "info", "Workspace: %d npm package(s) to scan. %d server(s) not an npm package, not scanned." % (len(pairs), len(found.not_npm))))
    if not pairs and specs:
        raise sexton_run.ScanFailure("no package version could be found, so nothing was scanned")
    if not pairs:
        return None, extra
    folder = sexton_run.build_throwaway(os.path.join(env.paths.runtime, "throwaway"), "workspace", pairs)
    data = sexton_run.scan(env.runner, config["sexton"]["command"], folder, out_file, repo=sexton_run.PLACEHOLDER_REPO, timeout=timeout)
    packages = sexton_run.packages_from_scan(data, versions=sources)
    for package in packages:
        package["usedBy"] = used_by.get(package["name"], [])
    extra["target"]["packages"] = packages
    return data, extra
