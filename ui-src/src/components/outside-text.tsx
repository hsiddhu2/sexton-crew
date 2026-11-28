import { clip, CUT_MARK } from "../logic/clip";

// Text that came from outside (a registry, an advisory, a repository, an agent). Rendered as a text node only.
export function OutsideText({ value, max }: { readonly value: unknown; readonly max?: number }) {
  const { text, cut } = clip(value, max);
  return (
    <>
      {text}
      {cut ? <span className="sv-note" title="This text was longer than 500 characters and was cut.">{CUT_MARK}</span> : null}
    </>
  );
}
