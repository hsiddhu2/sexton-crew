import type { FirstLookPart } from "../types";
import { OutsideText } from "./outside-text";
import { SourceTime } from "./source-time";
import { StateChip } from "./state-chip";
import { bareReason } from "../logic/unreadable";

// What each target already held on its first night. Never an all-clear. Requirement 9.6.
export function FirstLook({ parts, timeZone }: { readonly parts: readonly FirstLookPart[]; readonly timeZone: string }) {
  return (
    <div>
      {parts.map((part) => (
        <div className="sv-part" key={part.target}>
          <h3 className="sv-h3">
            First look at <OutsideText value={part.label} max={120} />
          </h3>
          {part.status !== "ok" ? (
            <p>Could not be read on its first night: <OutsideText value={bareReason(part.reason)} max={500} />. Nothing is known about it yet.</p>
          ) : (
            <>
              <p className="sv-meta">
                {part.scanned ?? 0} package(s) scanned.{" "}
                {part.packages.length ? `${part.packages.length} already Possessed, Dead or Haunted.` : "None Possessed, Dead or Haunted from what could be read."}
                {part.unreadPackages ? ` ${part.unreadPackages} package(s) had signals that could not be read.` : ""}
              </p>
              {part.packages.length ? (
                <ul className="sv-list">
                  {part.packages.map((p) => (
                    <li key={p.name}>
                      <div className="sv-entry-top">
                        <StateChip state={p.state} />
                        <span className="sv-entry-pkg">
                          <OutsideText value={p.name} max={200} />
                        </span>
                        <span className="sv-mono">{p.version}</span>
                      </div>
                      <div className="sv-entry-reason">
                        <OutsideText value={p.reason} max={300} />
                      </div>
                      {p.safeVersion ? (
                        <div className="sv-proof">
                          Safe version to move to: <strong className="sv-mono">
                            <OutsideText value={p.safeVersion} max={80} />
                          </strong>
                          {p.remedySummary ? (
                            <>
                              . Sexton: <OutsideText value={p.remedySummary} max={300} />
                            </>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="sv-proof">
                        {p.proof.length
                          ? p.proof.map((c) => (
                              <div key={c.signal}>
                                <strong>{c.signal}</strong>, <SourceTime source={c.source} fetchedAt={c.fetchedAt} timeZone={timeZone} />
                              </div>
                            ))
                          : "No readable signal backs this State tonight."}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </div>
      ))}
      <p className="sv-note" style={{ marginTop: 12 }}>
        Changes are reported from the next night.
      </p>
    </div>
  );
}
