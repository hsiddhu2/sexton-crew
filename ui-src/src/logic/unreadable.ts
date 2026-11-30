// Why a target could not be read, and what the owner can do, in plain words. Requirement 14.6.
export function unreadableAdvice(kind: string | null | undefined): string {
  switch (kind) {
    case "timeout":
      return "Sexton did not finish within the time limit. The scan waits on the npm registry and the advisory service, and they were slow to answer. Press Run tonight's rounds now to try again.";
    case "sexton":
      return "Sexton could not start. Check the Sexton command in Settings, then press Run tonight's rounds now.";
    case "time-limit":
      return "The round ran out of time before this target. Press Run tonight's rounds now to try again.";
    case "scan":
      return "Sexton could not scan it. Check that the address is right and the repository is public.";
    default:
      return "Press Run tonight's rounds now to try again.";
  }
}

// A reason quoted inside a sentence, without a closing period of its own, so the sentence ends in exactly one.
export function bareReason(reason: string | null | undefined): string {
  const text = String(reason ?? "unknown").trim().replace(/[\s.]+$/, "");
  return text || "unknown";
}
