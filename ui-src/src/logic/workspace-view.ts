import type { NotNpm, Package, Target, UsedBy } from "../types";

// The Workspace target at a glance: what is watched as an npm package, and what is not an npm package and not scanned.
export interface WatchedRow {
  readonly name: string;
  readonly version: string;
  readonly versionSource: Package["versionSource"];
  readonly state: Package["state"];
  readonly usedBy: readonly string[];
}

export interface NotNpmRow {
  readonly server: string;
  readonly launcher: string;
  readonly where: string;
}

export interface WorkspaceView {
  readonly watched: readonly WatchedRow[];
  readonly notNpm: readonly NotNpmRow[];
  readonly unresolved: readonly { readonly name: string; readonly reason: string }[];
}

export function whereText(source: string, app?: string): string {
  if (app && source === "Crew app") return `Crew app ${app}`;
  if (app && source === "Kiro Power") return `Kiro Power ${app}`;
  return source;
}

function usedByText(u: UsedBy): string {
  if (u.server === "backend" && u.app) return `backend of Crew app ${u.app}`;
  return `${u.server} (${whereText(u.source, u.app)})`;
}

export function workspaceView(target: Target): WorkspaceView {
  const watched = [...target.packages]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ name: p.name, version: p.version, versionSource: p.versionSource, state: p.state, usedBy: (p.usedBy ?? []).map(usedByText) }));
  const notNpm = [...(target.notNpm ?? [])]
    .map((n: NotNpm) => ({ server: n.server, launcher: n.launcher, where: whereText(n.source, n.app) }))
    .sort((a, b) => a.where.localeCompare(b.where) || a.server.localeCompare(b.server));
  return { watched, notNpm, unresolved: target.unresolved ?? [] };
}

export const REGISTRY_TODAY_TEXT = "version looked up today, not the version your last start fetched";

export function versionSourceText(source: string): string {
  if (source === "registry-today") return REGISTRY_TODAY_TEXT;
  if (source === "cache") return "from the npx cache";
  if (source === "lock") return "from the lock file";
  if (source === "declared") return "pinned in the launch command";
  return source;
}
