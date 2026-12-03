# Review record

Date: 2 Dec 2026, in UTC.

The review agent `vigil-reviewer` reviewed the diff from commit `41d0c2e`, which ticked task 11, to commit `8d48cb5`. That diff holds every task ticked after task 11: 13, 17 and 19 to 31. The agent had the read tool only.

The diff was split into five groups. The built page bundle was left out, and its source was reviewed in the page group. Each group was reviewed once, one at a time.

| Group | Files | Defects | Notes |
|---|---|---|---|
| The Round script and the gate | 19 | 1 | 9 |
| The Writer and the Brief checks | 13 | 0 | 8 |
| The replays | 7 | 1 | 6 |
| The page | 28 | 4 | 9 |
| The spec, the steering and the README | 7 | 2 | 11 |

In all, the agent gave 8 defects and 43 notes.

No code was changed in the review. Each defect is reported and is not repaired here.

The defect in the Round script group says that a replay can wake the Judge in Demo mode. Requirements 2.2 and 12.9 allow exactly that, and the design says the job reads the replay request before the Demo mode check. So that finding disagrees with the spec, and the owner decides which one is right.

## Since the review (3 Dec 2026)

Defects fixed:

- The stored axios replay Brief no longer says that no one can trace who built 1.14.1. Its reason ends where the recorded reason ends.
- The page keeps asking for the replay Judge's result after a failed poll. It stops after five misses in a row and offers a button to ask again.
- The replay screen cuts the Brief summary at 500 characters.
- The morning brief cuts the Brief summary at 500 characters.
- Every target label and reason on the screens of a night that could not be read is shown as outside text, cut at 500 characters.
- The two replay sections of the README name the source of each fact, from the sources the replay files list.
- The test counts in the README match a dated run recorded in the tasks file.

The defect that a replay can wake the Judge in Demo mode is closed with no code change. Requirements 2.2 and 12.9 allow that one labelled action, "Run it with the Judge". The steering, requirements 5.1, 5.8 and 8.1 and the README now state it as the one exception.

Notes fixed:

- A package whose scan returned no signal now counts as not read.
- The steering and requirements 5.1 and 8.1 name the replay exception to the Judge wake.
- The design names the findings F1 to F32.
- In part: "What it watches" in the README names the replay action. "What it never does" does not yet.

What is left: 39 notes are still open, and one is fixed in part, among them the retry that can write a "Quiet night" Brief on a night that already has a Brief with an alarm.
