import { useState } from "react";
import type { Api } from "../api";
import { ApiError } from "../api";
import type { Change, StateDoc } from "../types";
import { kindText } from "../logic/state-look";
import { formatDate, localNight } from "../logic/time";
import { OutsideText } from "./outside-text";
import { UNREADABLE_KINDS, useTargetName } from "./target-names";

export const DEMO_QUIET = "This is Demo data. Turn Demo mode off to keep a real change quiet.";
const DAY = 24 * 60 * 60 * 1000;

function QuietForm({ change, api, now, onDone }: { readonly change: Change; readonly api: Api; readonly now: Date; readonly onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(localNight(new Date(now.getTime() + 7 * DAY), "UTC"));
  const [errors, setErrors] = useState<readonly string[]>([]);
  const min = localNight(new Date(now.getTime() + DAY), "UTC");
  const max = localNight(new Date(now.getTime() + 90 * DAY), "UTC");
  return (
    <form
      className="sv-box"
      aria-label={`Keep ${change.package} quiet`}
      onSubmit={async (event) => {
        event.preventDefault();
        setErrors([]);
        try {
          await api.keepQuiet(change.id, reason, `${until}T00:00:00Z`);
          onDone();
        } catch (err) {
          setErrors(err instanceof ApiError ? (err.errors.length ? err.errors : [err.message]) : ["The Writer could not answer."]);
        }
      }}
    >
      <label className="sv-field">
        Your reason (1 to 300 characters)
        <textarea value={reason} maxLength={300} required onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="sv-field">
        Keep it quiet until
        <input type="date" value={until} min={min} max={max} required onChange={(e) => setUntil(e.target.value)} />
      </label>
      <div className="sv-step-nav">
        <button type="submit" className="sv-btn sv-btn-small">
          Keep it quiet
        </button>
        <button type="button" className="sv-btn sv-btn-small" onClick={onDone}>
          Cancel
        </button>
      </div>
      {errors.map((e) => (
        <p key={e} className="sv-level-error">
          {e}
        </p>
      ))}
    </form>
  );
}

// Keep a material change quiet until a date, with a reason, and see and end what is kept quiet. Requirement 16.
export function KeepQuiet({ api, doc, timeZone, onChanged }: { readonly api: Api; readonly doc: StateDoc; readonly timeZone: string; readonly onChanged: () => unknown }) {
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const material = new Set(doc.changes?.material ?? []);
  // Keep quiet applies only to a change on a package. A target that could not be read is never offered.
  const changes = (doc.changes?.changes ?? []).filter((c) => material.has(c.id) && c.package !== "*" && !UNREADABLE_KINDS.has(c.kind));
  const targetName = useTargetName();
  const quiet = doc.quiet ?? [];
  const now = new Date(doc.now);
  return (
    <div className="sv-box" style={{ marginTop: 12 }}>
      <h3 className="sv-h3">Keep a change quiet</h3>
      {doc.demo ? <p className="sv-note">{DEMO_QUIET}</p> : null}
      {changes.length ? (
        <ul className="sv-list">
          {changes.map((c) => (
            <li key={c.id}>
              <strong>
                <OutsideText value={c.package} max={200} />
              </strong>{" "}
              in <OutsideText value={targetName(c.target, c.targetLabel)} max={200} />, {kindText(c.kind)}.{" "}
              <button type="button" className="sv-btn sv-btn-small" disabled={doc.demo} onClick={() => setOpen(c.id)} aria-label={`Keep ${c.package} quiet`}>
                Keep quiet
              </button>
              {open === c.id && !doc.demo ? (
                <QuietForm
                  change={c}
                  api={api}
                  now={now}
                  onDone={() => {
                    setOpen(null);
                    void onChanged();
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="sv-note">No material change in the latest round.</p>
      )}
      <h4 className="sv-h3">Kept quiet by you</h4>
      {quiet.length ? (
        <ul className="sv-list">
          {quiet.map((w) => (
            <li key={w.id}>
              <strong>
                <OutsideText value={w.package} max={200} />
              </strong>{" "}
              in <OutsideText value={targetName(w.target)} max={200} />, {kindText(w.kind)}. Kept quiet by you until {formatDate(w.expiresAt, timeZone)}. Your reason: <OutsideText value={w.reason} max={300} />{" "}
              <button
                type="button"
                className="sv-btn sv-btn-small"
                disabled={doc.demo}
                aria-label={`Stop keeping ${w.package} quiet`}
                onClick={async () => {
                  setProblem(null);
                  try {
                    await api.stopQuiet(w.id);
                    await onChanged();
                  } catch (err) {
                    setProblem(err instanceof ApiError ? err.message : "The Writer could not answer.");
                  }
                }}
              >
                Stop keeping it quiet
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sv-note">Nothing is kept quiet.</p>
      )}
      {problem ? <p className="sv-level-error">{problem}</p> : null}
    </div>
  );
}
