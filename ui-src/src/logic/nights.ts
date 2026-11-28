import type { HistoryRound } from "../types";
import { formatAge, localHour, localNight, previousNight } from "./time";

export const STALE_HOURS = 26;
export const NIGHTS_SHOWN = 14;
const COMPLETE = new Set(["complete", "late-complete"]);

export interface NightRow {
  readonly night: string;
  readonly rounds: readonly HistoryRound[];
  readonly missed: boolean;
}

// The last nights, newest first. A night after the first round with no round at all is "missed", never filled in.
// Requirement 13.4.
export function nightRows(history: readonly HistoryRound[], now: Date, timeZone: string, hour: number, count: number = NIGHTS_SHOWN): NightRow[] {
  if (!history.length) return [];
  const byNight = new Map<string, HistoryRound[]>();
  for (const round of history) {
    const list = byNight.get(round.night) ?? [];
    list.push(round);
    byNight.set(round.night, list);
  }
  const first = [...byNight.keys()].sort()[0];
  const rows: NightRow[] = [];
  let night = localNight(now, timeZone);
  while (rows.length < count && night >= first) {
    const rounds = byNight.get(night) ?? [];
    // Tonight is not missed before its round is due. It is left out until the hour has passed or a round ran.
    const notDueYet = night === localNight(now, timeZone) && localHour(now, timeZone) < hour && rounds.length === 0;
    if (!notDueYet) rows.push({ night, rounds, missed: rounds.length === 0 });
    night = previousNight(night);
  }
  return rows;
}

// "Last rounds: <age> ago. The machine may have been asleep." when the latest complete round is older than 26 hours.
// Requirement 13.3.
export function staleNotice(history: readonly HistoryRound[], now: Date): string | null {
  const done = history.filter((r) => r.status && COMPLETE.has(r.status) && r.endedAt).map((r) => Date.parse(r.endedAt as string)).filter(Number.isFinite);
  if (!history.length) return null;
  if (!done.length) return "No round has completed yet.";
  const age = now.getTime() - Math.max(...done);
  if (age <= STALE_HOURS * 3600 * 1000) return null;
  return `Last rounds: ${formatAge(age)} ago. The machine may have been asleep.`;
}
