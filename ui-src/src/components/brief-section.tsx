import { forwardRef } from "react";
import type { Brief, HistoryRound } from "../types";
import { briefKind, briefTitle, groupBrief } from "../logic/brief-groups";
import { VERDICT_LOOK, kindText } from "../logic/state-look";
import type { NightRow } from "../logic/nights";
import { formatDate, formatTime } from "../logic/time";
import { BriefEntryCard } from "./brief-entry";
import { DemoTag } from "./demo-tag";
import { FirstLook } from "./first-look";
import { Icon } from "./icon";
import { OutsideText } from "./outside-text";
import { bareReason, unreadableAdvice } from "../logic/unreadable";
import { useTargetName } from "./target-names";

export interface BriefSectionProps {
  readonly brief: Brief | null;
  readonly demo: boolean;
  readonly timeZone: string;
  readonly nights: readonly NightRow[];
  readonly shownRound: string | null;
  readonly onPickRound: (round: HistoryRound) => void;
  readonly emptyAction: { readonly label: string; readonly onPress: () => void } | null;
}

function roundLabel(r: HistoryRound): string {
  if (r.closed) return "could not be read";
  if (!r.brief) return r.status === "failed" ? "failed" : "no brief";
  if (r.brief.kind === "first-look") return "first look";
  const a = r.brief.verdicts.alarm ?? 0;
  if (a) return `${a} alarm${a === 1 ? "" : "s"}`;
  if (r.brief.kind === "quiet") return "quiet";
  return "judged";
}

// The morning Brief: the latest at the top, the earlier nights below. Requirement 9.
export const BriefSection = forwardRef<HTMLHeadingElement, BriefSectionProps>(function BriefSection({ brief, demo, timeZone, nights, shownRound, onPickRound, emptyAction }, headingRef) {
  return (
    <section className="sv-section" aria-labelledby="sv-brief">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-brief" ref={headingRef} tabIndex={-1}>
          {brief ? `Morning brief: ${briefTitle(brief)}` : "Morning brief"}
        </h2>
        {demo ? <DemoTag /> : null}
      </div>
      {!brief ? (
        <div className="sv-empty">
          <p>No rounds yet. The sexton is still lacing his boots.</p>
          {emptyAction ? (
            <button type="button" className="sv-btn" onClick={emptyAction.onPress}>
              {emptyAction.label}
            </button>
          ) : null}
        </div>
      ) : (
        <BriefBody brief={brief} timeZone={timeZone} />
      )}
      {nights.length ? (
        <nav aria-label="Earlier nights">
          <h3 className="sv-h3" style={{ marginTop: 20 }}>
            Earlier nights
          </h3>
          <div className="sv-nights">
            {nights.map((n) =>
              n.missed ? (
                <span key={n.night} className="sv-night sv-night-missed">
                  <strong>{n.night}</strong>
                  missed
                </span>
              ) : (
                n.rounds.map((r) => (
                  <button key={r.id} type="button" className="sv-night" aria-current={r.id === shownRound} onClick={() => onPickRound(r)}>
                    <strong>{n.night}</strong>
                    {n.rounds.length > 1 ? `round ${r.id.slice(11)}, ` : ""}
                    {roundLabel(r)}
                  </button>
                ))
              ),
            )}
          </div>
        </nav>
      ) : null}
    </section>
  );
});

function BriefBody({ brief, timeZone }: { readonly brief: Brief; readonly timeZone: string }) {
  const kind = briefKind(brief);
  const { groups, keptQuiet } = groupBrief(brief);
  const targetName = useTargetName();
  return (
    <>
      <p className="sv-meta">
        Night {brief.night}{brief.roundId ? `, round ${brief.roundId.slice(11)}` : ""}. Round finished {formatTime(brief.finishedAt, timeZone)}, {brief.roundStatus ?? "status unknown"}. Written by {brief.writtenBy === "judge" ? "the Judge" : brief.writtenBy === "writer" ? "the Writer, because the Judge gave no usable answer" : "the nightly job, with no model"}.
      </p>
      <p className="sv-summary">
        <OutsideText value={brief.summary} max={3000} />
      </p>
      {brief.firstLook && brief.firstLook.length ? <FirstLook parts={brief.firstLook} timeZone={timeZone} /> : null}
      {brief.unreadable && brief.unreadable.length ? (
        <div className="sv-group">
          <h3 className="sv-group-head">
            Could not be read tonight <span className="sv-count">{brief.unreadable.length}</span>
          </h3>
          <p className="sv-note">No model was asked about these. There was nothing to judge.</p>
          <ul className="sv-list">
            {brief.unreadable.map((u) => (
              <li key={u.changeId}>
                <strong>
                  <OutsideText value={u.package === "*" ? u.label : `${u.package} in ${u.label}`} max={300} />
                </strong>{" "}
                could not be read at <time dateTime={u.at}>{formatTime(u.at, timeZone)}</time>. Reason: <OutsideText value={bareReason(u.reason)} max={200} />. {unreadableAdvice(u.reasonKind)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {brief.notComparable && brief.notComparable.length ? (
        <div className="sv-group">
          <h3 className="sv-group-head">
            Could not be compared tonight <span className="sv-count">{brief.notComparable.length}</span>
          </h3>
          <p className="sv-note">Some signals of these packages could not be read, so tonight is not compared with the last full read. No model was asked about them. They are judged again after a full read.</p>
          <ul className="sv-list">
            {brief.notComparable.map((n) => (
              <li key={n.changeId}>
                <strong>
                  <OutsideText value={n.package} max={200} />
                </strong>{" "}
                in <OutsideText value={n.label} max={200} />. Could not be read: <OutsideText value={n.signals.join(", ")} max={400} />.
                {n.nights >= 3 ? ` Not fully read for ${n.nights} nights in a row.` : ""}
                {n.lastReadNight ? ` Last full read: night ${n.lastReadNight}.` : " There is no full read yet."}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {groups.map((g) => (
        <div className="sv-group" key={g.verdict}>
          <h3 className="sv-group-head">
            <Icon name={VERDICT_LOOK[g.verdict].icon} />
            {VERDICT_LOOK[g.verdict].heading} <span className="sv-count">{g.entries.length}</span>
          </h3>
          {g.verdict === "ignore" ? (
            <details className="sv-details">
              <summary>Show {g.entries.length} ignored change(s) with their reasons</summary>
              {g.entries.map((e) => (
                <BriefEntryCard key={e.changeId} entry={e} timeZone={timeZone} />
              ))}
            </details>
          ) : (
            g.entries.map((e) => <BriefEntryCard key={e.changeId} entry={e} timeZone={timeZone} />)
          )}
        </div>
      ))}
      {keptQuiet.length ? (
        <div className="sv-group">
          <h3 className="sv-group-head">
            Kept quiet <span className="sv-count">{keptQuiet.length}</span>
          </h3>
          <ul className="sv-list">
            {keptQuiet.map((k) => (
              <li key={k.change.id}>
                <strong>
                  <OutsideText value={k.change.package} max={200} />
                </strong>{" "}
                in <OutsideText value={targetName(k.change.target, k.change.targetLabel)} max={200} />, {kindText(k.change.kind)}. Kept quiet by you until {formatDate(k.waiver.expiresAt, timeZone)}. Your reason: <OutsideText value={k.waiver.reason} max={300} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {brief.leftOut ? <p className="sv-note">{brief.leftOut} more material change(s) were left out of this Brief by the cap of 25.</p> : null}
      {kind === "judged" && brief.notes && brief.notes.length ? (
        <details className="sv-details" style={{ marginTop: 12 }}>
          <summary>What the Writer set aside ({brief.notes.length})</summary>
          <ul>
            {brief.notes.map((n, i) => (
              <li key={i}>
                <OutsideText value={n} max={300} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
