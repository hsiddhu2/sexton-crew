// Outside text is shown as text and cut at 500 characters with a visible mark. Requirement 10.8.
export const MAX_OUTSIDE_CHARS = 500;
export const CUT_MARK = " [cut]";

export interface Clipped {
  readonly text: string;
  readonly cut: boolean;
}

export function clip(value: unknown, max: number = MAX_OUTSIDE_CHARS): Clipped {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
  const chars = Array.from(text);
  if (chars.length <= max) return { text, cut: false };
  return { text: chars.slice(0, max).join(""), cut: true };
}
