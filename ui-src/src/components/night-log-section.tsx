import type { NightLogEntry } from "../types";
import type { NightRow } from "../logic/nights";
import { formatTime } from "../logic/time";
import { DemoTag } from "./demo-tag";
import { Icon } from "./icon";
import { OutsideText } from "./outside-text";

// What each Round did, in plain lines, newest first, with missed nights named. Requirements 5.7, 13.4, 14.4.
export function NightLogSection({ entries, nights, demo, timeZone }: { readonly entries: readonly NightLogEntry[]; readonly nights: readonly NightRow[]; readonly demo: boolean; readonly timeZone: string }) {
  const newest = [...entries].reverse().slice(0, 60);
  const missed = nights.filter((n) => n.missed).map((n) => n.night);
  return (
    <section className="sv-section" aria-labelledby="sv-log">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-log">
          Night log
        </h2>
        {demo ? <DemoTag /> : null}
      </div>
      {missed.length ? <p className="sv-note">Missed nights, with no round at all: {missed.join(", ")}.</p> : null}
      {!newest.length ? (
        <div className="sv-empty">
          <p>The night log is blank. The night has not happened yet.</p>
        </div>
      ) : (
        <ul className="sv-list sv-log">
          {newest.map((e, i) => (
            <li key={`${e.at}-${i}`} className={e.level === "info" ? undefined : `sv-level-${e.level}`}>
              <Icon name={e.level === "error" ? "TriangleAlert" : e.level === "warn" ? "TriangleAlert" : "Info"} />
              <time dateTime={e.at}>{formatTime(e.at, timeZone)}</time>
              <span>
                {e.level === "info" ? null : <strong>{e.level === "error" ? "Error: " : "Warning: "}</strong>}
                <OutsideText value={e.text} max={400} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
