import type { FoolResult } from "../types";
import { kindText } from "./state-look";

type FoolEntry = FoolResult["entries"][number];

// What the false Brief claimed, in words. The change id is shown only when there is no package to name.
export function claimText(e: FoolEntry): string {
  const verdict = `It gave the verdict "${e.verdict}".`;
  if (!e.package) return `It judged a change that was never sent, id ${e.changeId.slice(0, 12)}. ${verdict}`;
  const span = e.from || e.to ? ` from ${e.from ?? "none"} to ${e.to ?? "none"}` : "";
  // "*" stands for a whole Target, such as a repository whose scan could not be read.
  const subject = e.package === "*" ? `the whole target ${e.targetLabel ?? e.target ?? "that was scanned"}` : e.package;
  return `It judged ${subject}: ${kindText(e.kind ?? "").toLowerCase()}${span}. ${verdict}`;
}

// Each failed check in plain words. A check this page does not know is shown as the Writer wrote it.
export function plainProblem(problem: string, e: FoolEntry): string {
  switch (problem) {
    case "An entry named a change that was not sent.":
      return "No such change was sent to the Judge.";
    case "A second entry named the same change.":
      return "The same change was judged twice.";
    case "An entry had no valid verdict.":
      return `"${e.verdict}" is not a verdict. The Judge may only say alarm, watch or ignore.`;
    case "An entry reason was empty or longer than 400 characters.":
      return "It gave no reason, or a reason too long to check.";
    case "An entry had no signal, source or time.":
      return "Its proof has no signal, no source or no time that can be read.";
    case "An entry proof did not match a readable signal of the evidence.":
      return "Its proof points to a source that is not in the evidence for this change.";
    case "An entry cited recorded history, which only a replay may cite.":
      return "It cites recorded history, which only a replay may cite.";
    case "An entry named a safe version that is not in the evidence.":
      return "It names a safe version that Sexton did not propose.";
    default:
      return problem;
  }
}
