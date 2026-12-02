import { useState } from "react";
import type { Change, Target } from "../types";
import { STATE_ORDER } from "../logic/state-look";
import { Grave } from "./grave";
import { PackageDrawer } from "./package-drawer";
import { WorkspacePanel } from "./workspace-panel";
import { DemoTag } from "./demo-tag";
import { OutsideText } from "./outside-text";
import { bareReason, unreadableAdvice } from "../logic/unreadable";

// The graves of each Target, one tab per Target. Requirement 10.3.
export function GravesSection({ targets, changes, demo, timeZone, olderShown = false }: { readonly targets: readonly Target[]; readonly changes: readonly Change[]; readonly demo: boolean; readonly timeZone: string; readonly olderShown?: boolean }) {
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const target = targets[Math.min(tab, targets.length - 1)];
  const sorted = target ? [...target.packages].sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || a.name.localeCompare(b.name)) : [];
  const pkg = sorted.find((p) => p.name === selected) ?? null;
  return (
    <section className="sv-section" aria-labelledby="sv-graves">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-graves">
          The graves
        </h2>
        {demo ? <DemoTag /> : null}
      </div>
      {olderShown ? <p className="sv-note">This shows the latest round, not the earlier night picked above.</p> : null}
      {!targets.length ? (
        <div className="sv-empty">
          <p>No graves yet. Nothing has been scanned, so the churchyard is empty.</p>
        </div>
      ) : (
        <>
          <div className="sv-tabs" role="tablist" aria-label="Targets">
            {targets.map((t, i) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`sv-tab-${t.id}`}
                aria-selected={i === tab}
                aria-controls="sv-tabpanel"
                tabIndex={i === tab ? 0 : -1}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  const next = (i + step + targets.length) % targets.length;
                  setTab(next);
                  setSelected(null);
                  document.getElementById(`sv-tab-${targets[next].id}`)?.focus();
                }}
                className="sv-tab"
                onClick={() => {
                  setTab(i);
                  setSelected(null);
                }}
              >
                {t.kind === "workspace" ? "Workspace" : <OutsideText value={t.label} max={500} />} <span className="sv-count">{t.status === "ok" ? t.packages.length : "unavailable"}</span>
              </button>
            ))}
          </div>
          <div role="tabpanel" id="sv-tabpanel" aria-labelledby={target ? `sv-tab-${target.id}` : undefined}>
            {target.status !== "ok" ? (
              <div className="sv-empty">
                <p>
                  {target.kind === "workspace" ? "The Workspace" : <OutsideText value={target.label} max={500} />} could not be read in the last round. It is shown as unavailable, not as fine. Reason: <OutsideText value={bareReason(target.reason)} max={500} />.
                </p>
                <p>{unreadableAdvice(target.reasonKind)}</p>
              </div>
            ) : (
              <>
                {target.kind === "workspace" ? <WorkspacePanel target={target} /> : null}
                {sorted.length ? (
                  <div className="sv-graves" style={{ marginTop: target.kind === "workspace" ? 16 : 0 }}>
                    {sorted.map((p) => (
                      <Grave key={p.name} pkg={p} selected={p.name === selected} onSelect={() => setSelected(p.name === selected ? null : p.name)} />
                    ))}
                  </div>
                ) : target.kind === "workspace" ? null : (
                  <div className="sv-empty">
                    <p>This repository has no npm dependencies to watch.</p>
                  </div>
                )}
                {pkg ? <PackageDrawer pkg={pkg} changes={changes.filter((c) => c.target === target.id && c.package === pkg.name)} timeZone={timeZone} onClose={() => setSelected(null)} /> : null}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
