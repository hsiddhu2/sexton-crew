import { forwardRef, useEffect, useState } from "react";
import type { Config } from "../types";

function lines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export interface SettingsProps {
  readonly config: Config;
  readonly onSave: (update: Partial<Config>) => Promise<readonly string[] | null>;
}

// The owner's settings. Saved through the Writer, which checks every value. Requirement 3.
export const SettingsSection = forwardRef<HTMLHeadingElement, SettingsProps>(function SettingsSection({ config, onSave }, headingRef) {
  const [repos, setRepos] = useState(config.repositories.join("\n"));
  const [folders, setFolders] = useState(config.workspaceFolders.join("\n"));
  const [workspace, setWorkspace] = useState(config.workspaceTarget);
  const [demo, setDemo] = useState(config.demoMode);
  const [hour, setHour] = useState(config.hour);
  const [zone, setZone] = useState(config.timezone);
  const [command, setCommand] = useState(config.sexton.command);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRepos(config.repositories.join("\n"));
    setFolders(config.workspaceFolders.join("\n"));
    setWorkspace(config.workspaceTarget);
    setDemo(config.demoMode);
    setHour(config.hour);
    setZone(config.timezone);
    setCommand(config.sexton.command);
  }, [config]);
  return (
    <section className="sv-section" aria-labelledby="sv-settings">
      <div className="sv-section-head">
        <h2 className="sv-h2" id="sv-settings" ref={headingRef} tabIndex={-1}>
          Settings
        </h2>
        <p className="sv-meta">No token or password belongs here.</p>
      </div>
      <form
        className="sv-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setSaved(false);
          const problems = await onSave({ demoMode: demo, repositories: lines(repos), workspaceTarget: workspace, workspaceFolders: lines(folders), hour, timezone: zone.trim(), sexton: { command: command.trim() } });
          setBusy(false);
          setErrors(problems ?? []);
          setSaved(!problems || !problems.length);
        }}
      >
        <div className="sv-field sv-check">
          <input id="sv-demo" type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
          <label htmlFor="sv-demo">Demo mode (seeded data, no network call, no model call)</label>
        </div>
        <div className="sv-field sv-check">
          <input id="sv-ws" type="checkbox" checked={workspace} onChange={(e) => setWorkspace(e.target.checked)} />
          <label htmlFor="sv-ws">Watch the Workspace target (npm packages behind MCP servers and Crew apps)</label>
        </div>
        <div className="sv-field">
          <label htmlFor="sv-repos">GitHub repositories, one address per line (at most 20)</label>
          <textarea id="sv-repos" value={repos} onChange={(e) => setRepos(e.target.value)} placeholder="https://github.com/owner/name" spellCheck={false} />
        </div>
        <div className="sv-field">
          <label htmlFor="sv-folders">Workspace folders with their own MCP file, one path per line</label>
          <textarea id="sv-folders" value={folders} onChange={(e) => setFolders(e.target.value)} spellCheck={false} />
        </div>
        <div className="sv-field">
          <label htmlFor="sv-hour">Morning rounds at</label>
          <select id="sv-hour" value={hour} onChange={(e) => setHour(Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, "0")}:00
              </option>
            ))}
          </select>
        </div>
        <div className="sv-field">
          <label htmlFor="sv-zone">Time zone</label>
          <input id="sv-zone" value={zone} onChange={(e) => setZone(e.target.value)} spellCheck={false} />
        </div>
        <div className="sv-field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="sv-cmd">Sexton command</label>
          <input id="sv-cmd" value={command} onChange={(e) => setCommand(e.target.value)} spellCheck={false} />
        </div>
        <div style={{ gridColumn: "1 / -1", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="submit" className="sv-btn" disabled={busy}>
            {busy ? "Saving" : "Save settings"}
          </button>
          <span role="status" className="sv-note">
            {saved ? "Saved." : ""}
          </span>
        </div>
        {errors.length ? (
          <ul className="sv-errors" style={{ gridColumn: "1 / -1" }} role="alert">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        ) : null}
      </form>
    </section>
  );
});
