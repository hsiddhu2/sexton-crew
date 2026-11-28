import { useState } from "react";
import type { ReplayFile } from "../types";
import { ReplayView, RECONSTRUCTED } from "./replay-view";

// The two Replays from Sexton's replay data. The files come from the app's own seed folder, never from the network.
export function ReplaysSection({ replays, load }: { readonly replays: readonly { readonly slug: string; readonly title: string }[]; readonly load: (slug: string) => Promise<ReplayFile> }) {
  const [open, setOpen] = useState<ReplayFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section className="sv-section" aria-labelledby="sv-replays">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-replays">
          Replays
        </h2>
        <p className="sv-meta">{RECONSTRUCTED}</p>
      </div>
      {open ? (
        <ReplayView file={open} onClose={() => setOpen(null)} />
      ) : (
        <div className="sv-replays">
          {replays.map((r) => (
            <div className="sv-box" key={r.slug}>
              <h3 className="sv-h3">{r.title}</h3>
              <p className="sv-note">Told step by step from Sexton's own replay file.</p>
              <button
                type="button"
                className="sv-btn sv-btn-small"
                onClick={async () => {
                  setProblem(null);
                  try {
                    setOpen(await load(r.slug));
                  } catch {
                    setProblem("The replay file could not be read.");
                  }
                }}
              >
                Open the {r.slug} replay
              </button>
            </div>
          ))}
        </div>
      )}
      {problem ? <p className="sv-level-error">{problem}</p> : null}
    </section>
  );
}
