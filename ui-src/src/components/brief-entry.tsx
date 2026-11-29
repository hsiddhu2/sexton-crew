import type { BriefEntry } from "../types";
import { kindText, VERDICT_LOOK } from "../logic/state-look";
import { Icon } from "./icon";
import { OutsideText } from "./outside-text";
import { SourceTime } from "./source-time";
import { useTargetName } from "./target-names";

// One judged change: verdict in words, package, target, what changed, the Judge's reason and the proof. Requirement 9.1.
export function BriefEntryCard({ entry, timeZone }: { readonly entry: BriefEntry; readonly timeZone: string }) {
  const look = VERDICT_LOOK[entry.verdict] ?? VERDICT_LOOK["not-judged"];
  const targetName = useTargetName()(entry.target, entry.targetLabel);
  const whole = entry.kind === "target-unavailable";
  const change = whole ? "could not be read tonight" : `${kindText(entry.kind)}${entry.from || entry.to ? `: ${entry.from ?? "none"} to ${entry.to ?? "none"}` : ""}`;
  return (
    <article className={`sv-entry sv-entry-${entry.verdict}`} aria-label={`${look.label}: ${entry.package}`}>
      <div className="sv-entry-top">
        <span className={`sv-chip sv-chip-${entry.verdict}`}>
          <Icon name={look.icon} size={13} />
          {look.label}
        </span>
        <span className="sv-entry-pkg">
          <OutsideText value={whole ? targetName : entry.package} max={200} />
        </span>
        <span className="sv-note">
          {whole ? change : <>in <OutsideText value={targetName} max={200} />, {change}</>}
        </span>
      </div>
      <p className="sv-entry-reason">
        <OutsideText value={entry.reason} max={400} />
      </p>
      {entry.safeVersion ? (
        <p className="sv-proof">
          Safe version to move to: <strong className="sv-mono">
            <OutsideText value={entry.safeVersion} max={80} />
          </strong>
          {entry.remedySummary ? (
            <>
              . Sexton: <OutsideText value={entry.remedySummary} max={300} />
            </>
          ) : null}
        </p>
      ) : null}
      {entry.verdict === "not-judged" ? null : (
        <p className="sv-proof">
          Proof: <strong>{entry.signal}</strong>, <SourceTime source={entry.sourceUrl} fetchedAt={entry.fetchedAt} timeZone={timeZone} />
        </p>
      )}
    </article>
  );
}
