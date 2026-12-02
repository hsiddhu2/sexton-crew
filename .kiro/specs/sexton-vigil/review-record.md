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
