"""Leave a finished Round in the Staging folder for the Writer. Requirement 5.3 and design "Writing the protected folders".

The job writes only to data/staging and data/runtime. The Writer verifies each file against the manifest and moves it.
"""
import hashlib
import json
import os


def to_bytes(value):
    if isinstance(value, bytes):
        return value
    if isinstance(value, str):
        return value.encode("utf-8")
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def write_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = os.path.join(os.path.dirname(path), ".tmp-%d-%s" % (os.getpid(), os.path.basename(path)))
    with open(tmp, "wb") as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp, path)


def write_batch(staging_dir, batch_id, files, created_at):
    """Write the files, then manifest.json, then an empty READY. files maps a file name to bytes or a JSON value."""
    folder = os.path.join(staging_dir, batch_id)
    os.makedirs(folder, exist_ok=True)
    listed = []
    for name in sorted(files):
        data = to_bytes(files[name])
        write_atomic(os.path.join(folder, name), data)
        listed.append({"name": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    write_atomic(os.path.join(folder, "manifest.json"), to_bytes({"batch": batch_id, "createdAt": created_at, "files": listed}))
    write_atomic(os.path.join(folder, "READY"), b"")
    return folder


def promoted(snapshots_dir, batch_id):
    return os.path.exists(os.path.join(snapshots_dir, batch_id + ".promoted"))


def wait_promoted(snapshots_dir, batch_id, timeout_seconds, clock, sleep, poll_seconds=5):
    """Wait, reading only, until the Writer has promoted the batch. clock() gives seconds and sleep(seconds) waits."""
    deadline = clock() + timeout_seconds
    while True:
        if promoted(snapshots_dir, batch_id):
            return True
        if clock() >= deadline:
            return False
        sleep(poll_seconds)


def next_round_number(night, *folders):
    """One more than the highest round number of the night that any folder already holds."""
    highest = 0
    prefix = night + "-"
    for folder in folders:
        try:
            names = os.listdir(folder)
        except OSError:
            continue
        for name in names:
            if name.startswith(prefix):
                digits = name[len(prefix):].split(".")[0].split("-")[0]
                if digits.isdigit():
                    highest = max(highest, int(digits))
    return highest + 1


def pending_batches(staging_dir):
    """Names of staged Round batches that are READY and not yet promoted."""
    out = []
    try:
        names = sorted(os.listdir(staging_dir))
    except OSError:
        return out
    for name in names:
        if name in ("rejected",):
            continue
        if os.path.exists(os.path.join(staging_dir, name, "READY")):
            out.append(name)
    return out
