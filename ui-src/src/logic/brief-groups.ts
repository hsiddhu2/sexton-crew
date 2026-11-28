import type { Brief, BriefEntry, KeptQuiet, Verdict } from "../types";
import { VERDICT_ORDER } from "./state-look";

// Alarms first, then watches, then ignores, then not judged, then kept quiet. Requirement 9.1.
export interface BriefGroups {
  readonly groups: readonly { readonly verdict: Verdict; readonly entries: readonly BriefEntry[] }[];
  readonly keptQuiet: readonly KeptQuiet[];
  readonly counts: Readonly<Record<Verdict, number>>;
}

export function groupBrief(brief: Brief): BriefGroups {
  const counts: Record<Verdict, number> = { alarm: 0, watch: 0, ignore: 0, "not-judged": 0 };
  const by: Record<Verdict, BriefEntry[]> = { alarm: [], watch: [], ignore: [], "not-judged": [] };
  for (const entry of brief.entries ?? []) {
    const verdict = (VERDICT_ORDER as readonly string[]).includes(entry.verdict) ? entry.verdict : "not-judged";
    by[verdict].push(entry);
    counts[verdict] += 1;
  }
  return {
    groups: VERDICT_ORDER.filter((v) => by[v].length > 0).map((verdict) => ({ verdict, entries: by[verdict] })),
    keptQuiet: brief.keptQuiet ?? [],
    counts,
  };
}

export type BriefKind = "first-look" | "quiet" | "judged";

export function briefKind(brief: Brief): BriefKind {
  if (brief.kind === "first-look" || brief.kind === "quiet" || brief.kind === "judged") return brief.kind;
  return brief.entries && brief.entries.length ? "judged" : "quiet";
}

export function briefTitle(brief: Brief): string {
  const kind = briefKind(brief);
  if (kind === "first-look") return "First look";
  if (kind === "quiet") return "Quiet night";
  const { counts } = groupBrief(brief);
  if (counts.alarm) return `${counts.alarm} alarm${counts.alarm === 1 ? "" : "s"}`;
  if (counts.watch) return `${counts.watch} to watch`;
  if (counts["not-judged"]) return `${counts["not-judged"]} not judged`;
  return "Nothing to act on";
}
