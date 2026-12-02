import type { ChangesDoc, Target } from "../types";
import { kindText } from "../logic/state-look";
import { formatDate } from "../logic/time";
import { DemoTag } from "./demo-tag";
import { OutsideText } from "./outside-text";
import { StateChip } from "./state-chip";

// Every Change of the last round, with what the gate did with it. Requirement 10.2.
export function ChangesSection({ doc, targets, demo, firstNight, olderShown, timeZone = "UTC" }: { readonly doc: ChangesDoc; readonly targets: readonly Target[]; readonly demo: boolean; readonly firstNight: boolean; readonly olderShown: boolean; readonly timeZone?: string }) {
  const material = new Set(doc.material ?? []);
  const unreadable = new Set(doc.unreadable ?? []);
  const already = new Set(doc.alreadyJudged ?? []);
  const notComparable = new Set(doc.notComparable ?? []);
  const quiet = new Map((doc.keptQuiet ?? []).map((k) => [k.change.id, k.waiver.expiresAt] as const));
  const label = (id: string, given?: string | null) => given || (targets.find((t) => t.id === id)?.kind === "workspace" ? "Workspace" : targets.find((t) => t.id === id)?.label) || (id === "workspace" ? "Workspace" : id);
  return (
    <section className="sv-section" aria-labelledby="sv-changes">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-changes">
          What changed overnight
        </h2>
        {demo ? <DemoTag /> : null}
      </div>
      {olderShown ? <p className="sv-note">This shows the latest round, not the earlier night picked above.</p> : null}
      {!doc.changes.length ? (
        <div className="sv-empty">
          {firstNight ? <p>There is no earlier round to compare with yet. Changes are reported from the next night.</p> : <p>Nothing changed since the last round. The ground is undisturbed.</p>}
        </div>
      ) : (
        <div className="sv-table-wrap">
          <table className="sv-table">
            <thead>
              <tr>
                <th scope="col">Package</th>
                <th scope="col">Target</th>
                <th scope="col">Change</th>
                <th scope="col">From</th>
                <th scope="col">To</th>
                <th scope="col">State</th>
                <th scope="col">Safe version</th>
                <th scope="col">Sent to the Judge</th>
              </tr>
            </thead>
            <tbody>
              {doc.changes.map((c) => (
                <tr key={c.id}>
                  <td>{c.package === "*" ? "the whole target" : <OutsideText value={c.package} max={200} />}</td>
                  <td>
                    <OutsideText value={label(c.target, c.targetLabel)} max={200} />
                  </td>
                  <td>{c.kind === "target-unavailable" ? (
                      <>
                        <OutsideText value={label(c.target, c.targetLabel)} max={500} /> could not be read tonight
                      </>
                    ) : (
                      kindText(c.kind)
                    )}</td>
                  <td className="sv-mono">{c.kind === "target-unavailable" || c.kind === "not-comparable" ? "" : <OutsideText value={c.from ?? "none"} max={80} />}</td>
                  <td className="sv-mono">{c.kind === "target-unavailable" || c.kind === "not-comparable" ? "" : <OutsideText value={c.to ?? "none"} max={80} />}</td>
                  <td>{c.state ? <StateChip state={c.state} /> : null}</td>
                  <td className="sv-mono">{c.remedy?.safeVersion ? <OutsideText value={c.remedy.safeVersion} max={80} /> : "none proposed"}</td>
                  <td>{material.has(c.id) ? "Yes, material" : unreadable.has(c.id) ? "No, it could not be read, so there is nothing to judge" : notComparable.has(c.id) ? "No, some signals could not be read, so it could not be compared tonight" : already.has(c.id) ? "No, already sent to the Judge tonight" : quiet.has(c.id) ? `No, kept quiet by you until ${formatDate(quiet.get(c.id), timeZone)}` : "No, not material"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
