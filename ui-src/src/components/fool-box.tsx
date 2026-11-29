import { useState } from "react";
import type { Api } from "../api";
import { ApiError } from "../api";
import type { FoolResult } from "../types";
import { claimText, plainProblem } from "../logic/fool-words";
import { OutsideText } from "./outside-text";

export const FOOL_NOTE = "This sends a prepared false Brief for the current round to the Writer's Brief checks. It cites a source that is not in the evidence, gives a verdict that does not exist and judges a change that was never sent. It is never stored and never shown as a Brief.";

// "Try to fool it". The result is a list of refusals, never a Brief. Requirement 8.10.
export function FoolBox({ api }: { readonly api: Api }) {
  const [result, setResult] = useState<FoolResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="sv-box" style={{ marginTop: 12 }}>
      <h3 className="sv-h3" id="sv-fool">
        Try to fool it
      </h3>
      <p className="sv-note">{FOOL_NOTE}</p>
      <button
        type="button"
        className="sv-btn sv-btn-small"
        onClick={async () => {
          setProblem(null);
          try {
            setResult(await api.fool());
          } catch (err) {
            setProblem(err instanceof ApiError ? err.message : "The Writer could not answer.");
          }
        }}
      >
        Send a false Brief to the checks
      </button>
      {result ? (
        <div role="status" aria-labelledby="sv-fool">
          <p>
            <strong>{result.refused ? "Refused." : "Not all of it was refused."}</strong>
          </p>
          <p>
            <strong>Nothing was stored.</strong>
          </p>
          {result.noPackageChange ? (
            <p className="sv-meta">No round has sent a change on a package to the Judge yet, so the false Brief only judges a change that was never sent.</p>
          ) : result.usedOlder ? (
            <p className="sv-meta">
              The newest round, {result.latestRoundId}, sent no change on a package to the Judge. So the false Brief lies about round {result.roundId}, the newest round that did.
            </p>
          ) : (
            <p className="sv-meta">The false Brief was written for round {result.roundId}.</p>
          )}
          <ol>
            {result.entries.map((e, i) => (
              <li key={i} className="sv-fool-claim">
                <p>
                  <OutsideText value={claimText(e)} max={300} />
                </p>
                <p>
                  <strong>Refused:</strong> <OutsideText value={e.problems.map((p) => plainProblem(p, e)).join(" ")} max={500} />
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {problem ? <p className="sv-level-error">{problem}</p> : null}
    </div>
  );
}
