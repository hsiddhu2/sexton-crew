import type { Target } from "../types";
import { workspaceView, REGISTRY_TODAY_TEXT } from "../logic/workspace-view";
import { OutsideText } from "./outside-text";
import { StateChip } from "./state-chip";

// The Workspace target at a glance: npm packages behind MCP servers and Crew apps, and the servers that are not npm packages.
export function WorkspacePanel({ target }: { readonly target: Target }) {
  const view = workspaceView(target);
  return (
    <div className="sv-two" aria-label="What the Workspace target watches">
      <div className="sv-box">
        <h3 className="sv-box-head">
          Watched as npm packages <span className="sv-count">{view.watched.length}</span>
        </h3>
        {view.watched.length ? (
          <ul className="sv-list">
            {view.watched.map((w) => (
              <li key={w.name}>
                <div className="sv-entry-top">
                  <span className="sv-entry-pkg">
                    <OutsideText value={w.name} max={200} />
                  </span>
                  <span className="sv-mono">{w.version}</span>
                  <StateChip state={w.state} />
                </div>
                <div className="sv-note">Started by {w.usedBy.length ? w.usedBy.join(", ") : "an unknown server"}</div>
                {w.versionSource === "registry-today" ? <div className="sv-note">{REGISTRY_TODAY_TEXT}</div> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="sv-note">No MCP server or Crew app on this machine starts through npx or npm exec, so there is nothing to scan here.</p>
        )}
        {view.unresolved.length ? (
          <p className="sv-note">
            Not scanned, no exact version found: {view.unresolved.map((u) => u.name).join(", ")}.
          </p>
        ) : null}
      </div>
      <div className="sv-box">
        <h3 className="sv-box-head">
          Not an npm package, not scanned <span className="sv-count">{view.notNpm.length}</span>
        </h3>
        {view.notNpm.length ? (
          <div className="sv-table-wrap">
            <table className="sv-table">
              <thead>
                <tr>
                  <th scope="col">Server</th>
                  <th scope="col">Started with</th>
                  <th scope="col">Found in</th>
                </tr>
              </thead>
              <tbody>
                {view.notNpm.map((n) => (
                  <tr key={`${n.where}/${n.server}`}>
                    <td>
                      <OutsideText value={n.server} max={80} />
                    </td>
                    <td className="sv-mono">{n.launcher}</td>
                    <td>{n.where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="sv-note">Every server found starts through npm.</p>
        )}
      </div>
    </div>
  );
}
