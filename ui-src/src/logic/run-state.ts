import { formatTime } from "./time";

export const RUN_LABEL = "Run tonight's rounds now";

export interface RunInputs {
  readonly demo: boolean;
  readonly running: { readonly startedAt: string } | null | undefined;
  readonly requested: boolean | { readonly requestedAt?: string; readonly reason?: string | null } | undefined;
  readonly busy: boolean;
  readonly timeZone: string;
}

export interface RunView {
  readonly label: string;
  readonly disabled: boolean;
  readonly status: string | null;
}

// The run button says in words what it is doing. Requirement 11.1, 11.4.
export function runView(input: RunInputs): RunView {
  if (input.running) return { label: "Rounds running", disabled: true, status: `Rounds are running. They started at ${formatTime(input.running.startedAt, input.timeZone)}.` };
  if (input.busy) return { label: "Asking for the rounds", disabled: true, status: "Asking the gateway to start the rounds." };
  if (input.requested && !input.demo) {
    const reason = typeof input.requested === "object" ? input.requested.reason : null;
    if (reason) return { label: RUN_LABEL, disabled: false, status: `The rounds were asked for. ${reason} Press again to try now.` };
    return { label: "Rounds requested", disabled: true, status: "The rounds were asked for and will start in a moment." };
  }
  return { label: RUN_LABEL, disabled: false, status: input.demo ? "Demo data. Pressing it replays a seeded round." : null };
}
