import { useEffect, useState } from "react";
import type { Api } from "../api";
import { ApiError } from "../api";
import type { Brief, BriefEntry, ReplayRun, ReplaySnapshot } from "../types";
import { kindText } from "../logic/state-look";
import { formatTime } from "../logic/time";
import { BriefEntryCard } from "./brief-entry";
import { OutsideText } from "./outside-text";
import { StateChip } from "./state-chip";

export const REPLAY_LABEL = "Recorded registry history. Reconstructed from public reports. Not a live scan.";
export const JUDGE_WARNING = "This wakes the Judge once. It is a model call and uses credits. Nothing else is started.";
export const STORED_NOTE = "A stored Brief, written in advance in the Judge's format. The Judge did not write it. The Writer checked it with the same checks as a real Brief.";
export const POLL_MS = 5000;
// After this many failed polls in a row the page stops asking and says so.
export const POLL_LIMIT = 5;
export const POLL_GAVE_UP = `The Writer did not answer ${POLL_LIMIT} times in a row, so the page stopped asking where the Judge is.`;
// Recorded history is told in UTC on every replay screen, whatever the owner's zone.
export const REPLAY_ZONE = "UTC";

function Side({ title, snap, timeZone }: { readonly title: string; readonly snap: ReplaySnapshot; readonly timeZone: string }) {
  const p = snap.targets[0]?.packages[0];
  if (!p) return null;
  return (
    <div className="sv-box">
      <h5 className="sv-h3">{title}</h5>
      <p>
        <strong>
          <OutsideText value={p.name} max={200} />
        </strong>{" "}
        <span className="sv-mono">
          <OutsideText value={p.version} max={80} />
        </span>{" "}
        <StateChip state={p.state} />
      </p>
      <p className="sv-note">
        Sexton's reason: <OutsideText value={p.reason} max={300} />
      </p>
      <p className="sv-meta">
        Recorded at <time dateTime={snap.round.startedAt}>{formatTime(snap.round.startedAt, timeZone)}</time>
      </p>
    </div>
  );
}

function CheckedBrief({ brief, run, timeZone, note }: { readonly brief: Brief & { readonly notes?: readonly string[] }; readonly run: ReplayRun; readonly timeZone: string; readonly note: string }) {
  const entries = brief.entries as readonly BriefEntry[];
  return (
    <div>
      <p className="sv-meta">{note}</p>
      <p>
        <OutsideText value={brief.summary} max={2000} />
      </p>
      {entries.map((e) => (
        <BriefEntryCard key={e.changeId} entry={{ ...e, target: run.before.targets[0]?.label ?? e.target }} timeZone={timeZone} />
      ))}
      {brief.notes && brief.notes.length ? (
        <ul className="sv-note">
          {brief.notes.map((n, i) => (
            <li key={i}>
              <OutsideText value={n} max={300} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// A replay fed through the real pipeline: the Snapshot before, the Snapshot after, what the diff and the gate found,
// and the Brief as the Brief checks left it. Requirement 12.6 to 12.10.
export function ReplayRunView({ run: first, api, onClose }: { readonly run: ReplayRun; readonly api: Api; readonly onClose: () => void }) {
  const timeZone = REPLAY_ZONE;
  const [run, setRun] = useState<ReplayRun>(first);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [misses, setMisses] = useState(0);
  const material = new Set(run.material);
  const waiting = run.judge.state === "asked" || run.judge.state === "reading";

  useEffect(() => {
    if (!waiting || misses >= POLL_LIMIT) return;
    const timer = setTimeout(async () => {
      try {
        setRun(await api.replayRun(run.slug, run.runId));
        setMisses(0);
      } catch {
        // A failed poll counts as a miss, and the changed count arms the timer again.
        setMisses((m) => m + 1);
      }
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [api, run, waiting, misses]);

  async function askJudge() {
    setProblem(null);
    try {
      const res = await api.askJudgeForReplay(run.slug, run.runId);
      if (!res.started && res.reason) setProblem(res.reason);
      setRun(await api.replayRun(run.slug, run.runId));
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "The Writer could not answer.");
    }
    setConfirming(false);
  }

  return (
    <article className="sv-box" aria-label={`${run.title}, run through the real pipeline`}>
      <div className="sv-section-head">
        <h3 className="sv-h3">
          <OutsideText value={run.title} max={200} />
        </h3>
        <button type="button" className="sv-btn sv-btn-small" onClick={onClose}>
          Close the replay
        </button>
      </div>
      <p className="sv-meta">{REPLAY_LABEL}</p>
      <h4 className="sv-h3">The two snapshots</h4>
      <div className="sv-replays">
        <Side title="Before" snap={run.before} timeZone={timeZone} />
        <Side title="After" snap={run.after} timeZone={timeZone} />
      </div>
      {run.gapMinutes !== null ? (
        <p>
          From the first bad signal to the public advisory: <strong>{run.gapMinutes} minutes</strong>.
        </p>
      ) : null}
      <h4 className="sv-h3">What the diff and the gate found</h4>
      <div className="sv-table-wrap">
        <table className="sv-table">
          <thead>
            <tr>
              <th scope="col">Change</th>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Sent to the Judge</th>
            </tr>
          </thead>
          <tbody>
            {run.changes.map((c) => (
              <tr key={c.id}>
                <td>{kindText(c.kind)}</td>
                <td className="sv-mono">
                  <OutsideText value={c.from ?? "none"} max={80} />
                </td>
                <td className="sv-mono">
                  <OutsideText value={c.to ?? "none"} max={80} />
                </td>
                <td>{material.has(c.id) ? "Yes, material" : "No, not material"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {run.afterwards && run.afterwards.length ? (
        <>
          <h4 className="sv-h3">What the recorded history shows next</h4>
          {run.afterwards.map((a) => (
            <p key={a.at} className="sv-note">
              <time dateTime={a.at}>{formatTime(a.at, timeZone)}</time>: <OutsideText value={a.happened} max={500} /> <OutsideText value={a.shows} max={500} />
            </p>
          ))}
        </>
      ) : null}
      <h4 className="sv-h3">The Brief, after the Brief checks</h4>
      <CheckedBrief brief={run.brief} run={run} timeZone={timeZone} note={STORED_NOTE} />
      <h4 className="sv-h3">Run it with the Judge</h4>
      {run.judge.state === "not asked" ? (
        confirming ? (
          <div className="sv-step-nav" role="group" aria-label="Wake the Judge">
            <p className="sv-note">{JUDGE_WARNING}</p>
            <button type="button" className="sv-btn sv-btn-small" onClick={askJudge}>
              Wake the Judge once
            </button>
            <button type="button" className="sv-btn sv-btn-small" onClick={() => setConfirming(false)}>
              Do not wake it
            </button>
          </div>
        ) : (
          <>
            <p className="sv-note">{JUDGE_WARNING}</p>
            <button type="button" className="sv-btn sv-btn-small" onClick={() => setConfirming(true)}>
              Run it with the Judge
            </button>
          </>
        )
      ) : null}
      {waiting ? (
        <p role="status">{run.judge.state === "asked" ? "The Judge was asked. The rounds job wakes it." : `The Judge is reading, since ${formatTime(run.judge.wokenAt, timeZone)}.`}</p>
      ) : null}
      {waiting && misses >= POLL_LIMIT ? (
        <div role="alert">
          <p className="sv-level-error">{POLL_GAVE_UP}</p>
          <button type="button" className="sv-btn sv-btn-small" onClick={() => setMisses(0)}>
            Ask the Writer again
          </button>
        </div>
      ) : null}
      {run.judge.state === "failed" ? <p className="sv-level-error">The Judge could not be started.</p> : null}
      {run.judge.brief ? <CheckedBrief brief={run.judge.brief} run={run} timeZone={timeZone} note={run.judge.state === "judged" ? "Written by the Judge. The Writer checked it with the same checks as a real Brief." : "The Judge gave no Brief that passed the checks."} /> : null}
      {problem ? <p className="sv-level-error">{problem}</p> : null}
    </article>
  );
}
