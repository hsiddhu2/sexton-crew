// Shapes the Writer sends to the page. Only the fields the page reads are named.
export type State = "Possessed" | "Dead" | "Haunted" | "Restless" | "Alive";
export type Verdict = "alarm" | "watch" | "ignore" | "not-judged";
export type VersionSource = "declared" | "lock" | "cache" | "registry-today" | "recorded";

export interface Signal {
  readonly value?: unknown;
  readonly source?: string;
  readonly fetchedAt?: string;
  readonly available?: boolean;
  readonly reason?: string;
}

export interface UsedBy {
  readonly server: string;
  readonly source: string;
  readonly app?: string;
}

export interface Package {
  readonly name: string;
  readonly version: string;
  readonly versionSource: VersionSource;
  readonly state: State;
  readonly reason: string;
  readonly signals: Readonly<Record<string, Signal>>;
  readonly usedBy?: readonly UsedBy[];
}

export interface NotNpm {
  readonly server: string;
  readonly launcher: string;
  readonly source: string;
  readonly app?: string;
  readonly label: string;
}

export interface Target {
  readonly id: string;
  readonly kind: "repository" | "workspace";
  readonly label: string;
  readonly status: "ok" | "unavailable";
  readonly reason?: string;
  readonly reasonKind?: string;
  readonly packages: readonly Package[];
  readonly notNpm?: readonly NotNpm[];
  readonly unresolved?: readonly { readonly name: string; readonly reason: string }[];
}

export interface ChangeSignal {
  readonly name: string;
  readonly source: string;
  readonly fetchedAt: string;
  readonly available: boolean;
  readonly reason?: string;
}

export interface Change {
  readonly id: string;
  readonly target: string;
  readonly targetLabel?: string | null;
  readonly targetKind?: string;
  readonly package: string;
  readonly kind: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly state?: State;
  readonly severity?: string | null;
  readonly signals: readonly ChangeSignal[];
  readonly remedy?: { readonly safeVersion: string | null; readonly summary: string; readonly kind: string } | null;
}

export interface KeptQuiet {
  readonly change: Change;
  readonly waiver: { readonly id?: string; readonly reason: string; readonly expiresAt: string };
}

export interface ChangesDoc {
  readonly changes: readonly Change[];
  readonly material?: readonly string[];
  readonly keptQuiet?: readonly KeptQuiet[];
  readonly unreadable?: readonly string[];
  readonly notComparable?: readonly string[];
  readonly alreadyJudged?: readonly string[];
}

export interface BriefEntry {
  readonly changeId: string;
  readonly target: string;
  readonly targetLabel?: string | null;
  readonly package: string;
  readonly kind: string;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly signal: string | null;
  readonly sourceUrl: string | null;
  readonly fetchedAt: string | null;
  readonly safeVersion?: string;
  readonly remedySummary?: string | null;
}

export interface FirstLookPackage {
  readonly name: string;
  readonly version: string;
  readonly versionSource?: VersionSource;
  readonly state: State;
  readonly reason: string;
  readonly proof: readonly { readonly signal: string; readonly source: string; readonly fetchedAt: string }[];
  readonly safeVersion?: string;
  readonly remedySummary?: string;
}

export interface FirstLookPart {
  readonly target: string;
  readonly label: string;
  readonly kind?: string;
  readonly status: "ok" | "unavailable";
  readonly reason?: string;
  readonly scanned?: number;
  readonly unreadPackages?: number;
  readonly counts?: Readonly<Record<string, number>>;
  readonly packages: readonly FirstLookPackage[];
}

export interface Brief {
  readonly night: string;
  readonly roundId?: string;
  readonly kind?: "first-look" | "quiet" | "judged";
  readonly writtenBy: "judge" | "writer" | "template" | "stored";
  readonly finishedAt?: string | null;
  readonly roundStatus?: string | null;
  readonly entries: readonly BriefEntry[];
  readonly summary: string;
  readonly firstLook?: readonly FirstLookPart[];
  readonly keptQuiet?: readonly KeptQuiet[];
  readonly leftOut?: number;
  readonly unreadable?: readonly UnreadableItem[];
  readonly notComparable?: readonly NotComparableItem[];
  readonly notes?: readonly string[];
}

// A package whose signals could not all be read tonight. It is listed, never judged. Requirement 7.8.
export interface NotComparableItem {
  readonly changeId: string;
  readonly target: string;
  readonly label: string;
  readonly package: string;
  readonly signals: readonly string[];
  readonly nights: number;
  readonly lastReadNight?: string | null;
}

// A target or package that could not be read. The job reports it with no model call. Requirement 7.7.
export interface UnreadableItem {
  readonly changeId: string;
  readonly target: string;
  readonly label: string;
  readonly package: string;
  readonly kind: string;
  readonly reason: string;
  readonly reasonKind?: string | null;
  readonly at: string;
}

export interface NightLogEntry {
  readonly at: string;
  readonly level: "info" | "warn" | "error";
  readonly text: string;
  readonly roundId?: string | null;
}

export interface HistoryRound {
  readonly id: string;
  readonly night: string;
  readonly trigger?: string;
  readonly status?: string;
  readonly endedAt?: string;
  readonly lateMinutes?: number;
  readonly attempt?: number | null;
  readonly closed?: boolean;
  readonly unreadable?: readonly string[];
  readonly brief: { readonly kind: string; readonly verdicts: Readonly<Record<string, number>> } | null;
}

export interface Config {
  readonly demoMode: boolean;
  readonly repositories: readonly string[];
  readonly workspaceTarget: boolean;
  readonly workspaceFolders: readonly string[];
  readonly sexton: { readonly command: string };
  readonly timezone: string;
  readonly hour: number;
}

export interface QuietItem {
  readonly id: string;
  readonly package: string;
  readonly target: string;
  readonly kind: string;
  readonly reason: string;
  readonly expiresAt: string;
}

export interface StateDoc {
  readonly now: string;
  readonly quiet?: readonly QuietItem[];
  readonly config: Config;
  readonly demo: boolean;
  readonly label?: string;
  readonly configProblem?: readonly string[];
  readonly targets?: readonly Target[];
  readonly round?: { readonly id: string; readonly status: string; readonly endedAt?: string; readonly trigger?: string } | null;
  readonly changes?: ChangesDoc;
  readonly brief?: Brief | null;
  readonly nightlog?: readonly NightLogEntry[];
  readonly history?: readonly HistoryRound[];
  readonly running?: { readonly startedAt: string } | null;
  readonly judging?: { readonly roundId: string; readonly wokenAt: string | null } | null;
  readonly requested?: boolean | { readonly requestedAt?: string; readonly reason?: string | null };
  readonly replays?: readonly { readonly slug: string; readonly title: string }[];
  readonly next?: string | null;
}

export interface ReplayStep {
  readonly title: string;
  readonly happened: string;
  readonly shows: string;
}

export interface ReplayFile {
  readonly replay: {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly sources: readonly { readonly label: string; readonly url: string }[];
    readonly steps: readonly ReplayStep[];
    readonly why: string;
  };
}

export interface DemoRound {
  readonly label: string;
  readonly steps: readonly { readonly at: string; readonly text: string }[];
}

export interface ReplaySnapshotPackage {
  readonly name: string;
  readonly version: string;
  readonly state: State;
  readonly reason: string;
}

export interface ReplaySnapshot {
  readonly night: string;
  readonly round: { readonly id: string; readonly startedAt: string };
  readonly targets: readonly { readonly id: string; readonly label: string; readonly packages: readonly ReplaySnapshotPackage[] }[];
}

export interface ReplayJudge {
  readonly state: "not asked" | "asked" | "reading" | "failed" | "judged" | "not judged";
  readonly brief?: Brief;
  readonly askedAt?: string;
  readonly wokenAt?: string;
}

// One run of a replay through the real diff, gate and Brief checks. Requirement 12.6 to 12.10.
export interface ReplayRun {
  readonly slug: string;
  readonly runId: string;
  readonly label: string;
  readonly title: string;
  readonly ranAt: string;
  readonly before: ReplaySnapshot;
  readonly after: ReplaySnapshot;
  readonly changes: readonly Change[];
  readonly material: readonly string[];
  readonly notMaterial: number;
  readonly firstBadAt: string;
  readonly advisoryAt: string | null;
  readonly gapMinutes: number | null;
  readonly afterwards?: readonly ReplayLater[];
  readonly brief: Brief & { readonly notes?: readonly string[] };
  readonly judge: ReplayJudge;
}

// A recorded timeline segment after the bad one, with the words of the matching recorded step. Requirement 12.11.
export interface ReplayLater {
  readonly at: string;
  readonly version: string;
  readonly state: string;
  readonly happened: string;
  readonly shows: string;
}

// What the Brief checks said about a false Brief. It is never stored and never shown as a Brief. Requirement 8.10.
export interface FoolResult {
  readonly roundId: string;
  readonly night: string;
  readonly refused: boolean;
  readonly stored: false;
  readonly latestRoundId?: string;
  readonly usedOlder?: boolean;
  readonly noPackageChange?: boolean;
  readonly demo?: boolean;
  readonly entries: readonly { readonly changeId: string; readonly package?: string | null; readonly target?: string | null; readonly targetLabel?: string | null; readonly kind?: string | null; readonly from?: string | null; readonly to?: string | null; readonly verdict: string; readonly sourceUrl: string; readonly fetchedAt: string; readonly problems: readonly string[] }[];
}
