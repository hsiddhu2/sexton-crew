import { useState } from "react";
import type { ReplayFile } from "../types";
import { OutsideText } from "./outside-text";

import { REPLAY_LABEL } from "./replay-run";

export const RECONSTRUCTED = REPLAY_LABEL;

// One Replay, told from Sexton's replay file only. Opens at Step 1 and moves only on a press. Requirement 12.
export function ReplayView({ file, onClose }: { readonly file: ReplayFile; readonly onClose: () => void }) {
  const [step, setStep] = useState(0);
  const r = file.replay;
  const s = r.steps[step];
  return (
    <article className="sv-box" aria-label={r.title}>
      <div className="sv-section-head">
        <h3 className="sv-h3">{r.title}</h3>
        <button type="button" className="sv-btn sv-btn-small" onClick={onClose}>
          Close the replay
        </button>
      </div>
      <p className="sv-meta">{RECONSTRUCTED}</p>
      <p>
        <OutsideText value={r.summary} max={2000} />
      </p>
      {s ? (
        <div className="sv-step" aria-live="polite">
          <p className="sv-meta">
            Step {step + 1} of {r.steps.length}
          </p>
          <h4 className="sv-h3">{s.title}</h4>
          <p>
            <strong>What happened. </strong>
            <OutsideText value={s.happened} max={2000} />
          </p>
          <p>
            <strong>What Sexton shows. </strong>
            <OutsideText value={s.shows} max={2000} />
          </p>
          <div className="sv-step-nav">
            <button type="button" className="sv-btn sv-btn-small" disabled={step === 0} onClick={() => setStep(step - 1)}>
              Previous step
            </button>
            <button type="button" className="sv-btn sv-btn-small" disabled={step === r.steps.length - 1} onClick={() => setStep(step + 1)}>
              Next step
            </button>
          </div>
        </div>
      ) : null}
      <p style={{ marginTop: 12 }}>
        <strong>Why it matters. </strong>
        <OutsideText value={r.why} max={2000} />
      </p>
      <h4 className="sv-h3">Sources</h4>
      <ul>
        {r.sources.map((src) => (
          <li key={src.url}>
            <a href={src.url} target="_blank" rel="noreferrer noopener">
              <OutsideText value={src.label} max={200} />
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}
