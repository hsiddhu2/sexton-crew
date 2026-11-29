import { createContext, useContext } from "react";

// Target ids are internal. The page always shows a Target by its name: owner/name for a repository. Requirement 10.11.
export const TargetNames = createContext<ReadonlyMap<string, string>>(new Map());

export function nameOfTarget(id: string, label: string | null | undefined, names: ReadonlyMap<string, string>): string {
  if (label) return label;
  const known = names.get(id);
  if (known) return known;
  if (id === "workspace") return "Workspace";
  return id;
}

export function useTargetName(): (id: string, label?: string | null) => string {
  const names = useContext(TargetNames);
  return (id, label) => nameOfTarget(id, label, names);
}

export const UNREADABLE_KINDS = new Set(["target-unavailable", "package-unavailable"]);
