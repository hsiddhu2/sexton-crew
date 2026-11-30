import type { State, Verdict } from "../types";

// Each State has a form, a word and an icon name. Colour only repeats them. Requirement 10.3, property P14.
export interface StateLook {
  readonly state: State;
  readonly label: string;
  readonly form: "stone-cracked" | "cross" | "stone-ghost" | "stone-tilted" | "stone-round";
  readonly icon: "Flame" | "Skull" | "Ghost" | "Hourglass" | "Sprout";
  readonly meaning: string;
}

export const STATE_ORDER: readonly State[] = ["Possessed", "Dead", "Haunted", "Restless", "Alive"];

export const STATE_LOOK: Readonly<Record<State, StateLook>> = {
  Possessed: { state: "Possessed", label: "Possessed", form: "stone-cracked", icon: "Flame", meaning: "Its hands or its behaviour changed in a way that looks like a takeover." },
  Dead: { state: "Dead", label: "Dead", form: "cross", icon: "Skull", meaning: "Deprecated, or abandoned with an open advisory." },
  Haunted: { state: "Haunted", label: "Haunted", form: "stone-ghost", icon: "Ghost", meaning: "A high or critical advisory is open." },
  Restless: { state: "Restless", label: "Restless", form: "stone-tilted", icon: "Hourglass", meaning: "No release for a long time, or not enough could be read." },
  Alive: { state: "Alive", label: "Alive", form: "stone-round", icon: "Sprout", meaning: "No rule matched." },
};

export function lookOf(state: string): StateLook {
  return (STATE_LOOK as Record<string, StateLook>)[state] ?? STATE_LOOK.Restless;
}

export interface VerdictLook {
  readonly verdict: Verdict;
  readonly label: string;
  readonly heading: string;
  readonly icon: "Siren" | "Eye" | "CircleCheck" | "CircleHelp";
}

export const VERDICT_ORDER: readonly Verdict[] = ["alarm", "watch", "ignore", "not-judged"];

export const VERDICT_LOOK: Readonly<Record<Verdict, VerdictLook>> = {
  alarm: { verdict: "alarm", label: "Alarm", heading: "Alarms", icon: "Siren" },
  watch: { verdict: "watch", label: "Watch", heading: "Watch", icon: "Eye" },
  ignore: { verdict: "ignore", label: "Ignore", heading: "Ignored", icon: "CircleCheck" },
  "not-judged": { verdict: "not-judged", label: "Not judged", heading: "Not judged", icon: "CircleHelp" },
};

const KIND_TEXT: Readonly<Record<string, string>> = {
  "new-package": "new package",
  "removed-package": "package removed",
  "version-changed": "version changed",
  "state-changed": "state changed",
  "advisory-added": "advisory added",
  "maintainer-change": "maintainer changed",
  "provenance-regression": "provenance lost",
  "new-install-script": "install script added",
  "new-dependency-risk": "risky new dependency",
  "publisher-token": "publisher moved to a token",
  "publisher-change": "publisher changed",
  "signal-unavailable": "signal could not be read",
  "not-comparable": "could not be compared tonight",
  "target-unavailable": "target could not be read",
  "package-unavailable": "version could not be found",
};

export function kindText(kind: string): string {
  return KIND_TEXT[kind] ?? kind;
}
