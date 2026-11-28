import type { Change, Package } from "../types";
import { kindText, lookOf } from "../logic/state-look";
import { versionSourceText } from "../logic/workspace-view";
import { OutsideText } from "./outside-text";
import { SourceTime } from "./source-time";
import { StateChip } from "./state-chip";

// Everything known about one package: version, how the version was known, State and rule, changes, every signal. R10.4.
export function PackageDrawer({ pkg, changes, timeZone, onClose }: { readonly pkg: Package; readonly changes: readonly Change[]; readonly timeZone: string; readonly onClose: () => void }) {
  const signals = Object.entries(pkg.signals ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return (
    <section className="sv-drawer" aria-label={`Details of ${pkg.name}`}>
      <div className="sv-section-head">
        <h3 className="sv-h3">
          <OutsideText value={pkg.name} max={200} /> <span className="sv-count">{pkg.version}</span>
        </h3>
        <button type="button" className="sv-btn sv-btn-small" onClick={onClose}>
          Close details
        </button>
      </div>
      <dl className="sv-kv">
        <dt>State</dt>
        <dd>
          <StateChip state={pkg.state} /> {lookOf(pkg.state).meaning}
        </dd>
        <dt>Rule</dt>
        <dd>
          <OutsideText value={pkg.reason} />
        </dd>
        <dt>Version</dt>
        <dd>
          {pkg.version}, {versionSourceText(pkg.versionSource)}
        </dd>
        <dt>Since last round</dt>
        <dd>{changes.length ? changes.map((c) => `${kindText(c.kind)}${c.from || c.to ? ` (${c.from ?? "none"} to ${c.to ?? "none"})` : ""}`).join(", ") : "No change"}</dd>
      </dl>
      <h4 className="sv-h3" style={{ marginTop: 16 }}>
        Signals
      </h4>
      <ul className="sv-list">
        {signals.map(([name, s]) => (
          <li key={name}>
            <strong>{name}</strong>{" "}
            {s.available ? <span className="sv-chip">read</span> : <span className="sv-chip sv-chip-Restless">unavailable</span>}
            {!s.available && s.reason ? (
              <span className="sv-note">
                {" "}
                <OutsideText value={s.reason} max={200} />
              </span>
            ) : null}
            <div className="sv-proof">
              <SourceTime source={s.source} fetchedAt={s.fetchedAt} timeZone={timeZone} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
