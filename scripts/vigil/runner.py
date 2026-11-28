"""The one place the Round script starts a process. Tests replace it with a recorder.

The Round script may start only `sexton` (and the launcher the configured command names) and `npm view`.
Requirement 5.8 and property P5.
"""
import subprocess
from collections import namedtuple

Result = namedtuple("Result", "returncode stdout stderr")


class SubprocessRunner:
    def run(self, argv, timeout, cwd=None):
        try:
            done = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, cwd=cwd, stdin=subprocess.DEVNULL)
        except FileNotFoundError:
            return Result(127, "", "command not found: %s" % (argv[0] if argv else ""))
        except subprocess.TimeoutExpired:
            return Result(124, "", "timed out after %d seconds" % timeout)
        except OSError as error:
            return Result(126, "", "could not start: %s" % error.strerror)
        return Result(done.returncode, done.stdout, done.stderr)
