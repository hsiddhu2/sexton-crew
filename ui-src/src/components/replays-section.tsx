import { useState } from "react";
import type { Api } from "../api";
import { ApiError } from "../api";
import type { ReplayFile, ReplayRun } from "../types";
import { ReplayView } from "./replay-view";
import { REPLAY_LABEL, ReplayRunView } from "./replay-run";

// The two Replays. Each runs through the real diff, gate and Brief checks, or is told step by step from Sexton's
// replay file. Both come from the app's own seed folder, never from the network. Requirement 12.
export function ReplaysSection({ replays, api, timeZone = "UTC" }: { readonly replays: readonly { readonly slug: string; readonly title: string }[]; readonly api: Api; readonly timeZone?: string }) {
  const [story, setStory] = useState<ReplayFile | null>(null);
  const [run, setRun] = useState<ReplayRun | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const open = story || run;
  return (
    <section className="sv-section" aria-labelledby="sv-replays">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-replays">
          Replays
        </h2>
        <p className="sv-meta">{REPLAY_LABEL}</p>
      </div>
      {run ? <ReplayRunView run={run} api={api} timeZone={timeZone} onClose={() => setRun(null)} /> : null}
      {story ? <ReplayView file={story} onClose={() => setStory(null)} /> : null}
      {open ? null : (
        <div className="sv-replays">
          {replays.map((r) => (
            <div className="sv-box" key={r.slug}>
              <h3 className="sv-h3">{r.title}</h3>
              <p className="sv-note">Runs the recorded snapshots through the same diff, gate and Brief checks as a real round. No network call and no model call.</p>
              <div className="sv-step-nav">
                <button
                  type="button"
                  className="sv-btn sv-btn-small"
                  disabled={busy !== null}
                  onClick={async () => {
                    setProblem(null);
                    setBusy(r.slug);
                    try {
                      setRun(await api.runReplay(r.slug));
                    } catch (err) {
                      setProblem(err instanceof ApiError ? err.message : "The replay could not run.");
                    }
                    setBusy(null);
                  }}
                >
                  {busy === r.slug ? "Replaying the night" : `Replay this night: ${r.slug}`}
                </button>
                <button
                  type="button"
                  className="sv-btn sv-btn-small"
                  onClick={async () => {
                    setProblem(null);
                    try {
                      setStory(await api.replay(r.slug));
                    } catch {
                      setProblem("The replay file could not be read.");
                    }
                  }}
                >
                  Read the {r.slug} story step by step
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {problem ? <p className="sv-level-error">{problem}</p> : null}
    </section>
  );
}
