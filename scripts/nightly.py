"""The nightly job. A `script` cron of the Kiro Crew gateway runs `run(ctx)` every hour. It makes no model call.

It starts a Round only when one is due. The Judge agent is woken only through `wake_judge`, and only when the gate passed a Material change.
"""
import os
import sys
import time
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from vigil import rounds  # noqa: E402
from vigil.runner import SubprocessRunner  # noqa: E402


def data_dir():
    return os.environ.get("VIGIL_DATA_DIR") or os.path.join(os.path.dirname(HERE), "data")


def make_wake(ctx):
    def wake(info):
        from vigil import wake as wake_module

        wake_module.wake_judge(ctx, info)

    return wake


def run(ctx=None):
    env = rounds.Env(
        data_dir=data_dir(),
        home=os.environ.get("VIGIL_HOME") or os.path.expanduser("~"),
        now=lambda: datetime.now(timezone.utc),
        clock=time.monotonic,
        sleep=time.sleep,
        runner=SubprocessRunner(),
        wake=make_wake(ctx),
    )
    outcome = rounds.execute(env)
    return outcome
