// Times are shown in the given zone and always name it, as in "29 Nov, 06:00 UTC". Real Rounds use the owner's
// configured zone. Replay screens use UTC, because recorded history is told in UTC. A time that cannot be read is
// said to be unknown.
export function formatTime(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "time unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "time unknown";
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
}

// A date with no time, for the end of a quiet spell. The end is stored as a calendar date at midnight UTC,
// so it is shown in UTC: in a zone behind UTC it would otherwise read as the day before.
export function formatDate(iso: string | null | undefined, _timeZone?: string): string {
  const timeZone = "UTC";
  if (!iso) return "a date that is unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "a date that is unknown";
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "long", year: "numeric" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatAge(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "a moment";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

export function localNight(at: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

export function localHour(at: Date, timeZone: string): number {
  try {
    const value = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(at);
    return Number(value) % 24;
  } catch {
    return at.getUTCHours();
  }
}

export function previousNight(night: string): string {
  const d = new Date(`${night}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
