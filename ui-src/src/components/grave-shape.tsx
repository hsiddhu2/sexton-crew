import type { StateLook } from "../logic/state-look";

const COLOUR: Readonly<Record<string, string>> = {
  Possessed: "var(--sv-possessed)",
  Dead: "var(--sv-dead)",
  Haunted: "var(--sv-haunted)",
  Restless: "var(--sv-restless)",
  Alive: "var(--sv-alive)",
};

// One drawn grave. Each State has its own outline, so the State reads without colour. Property P14.
export function GraveShape({ look }: { readonly look: StateLook }) {
  const stroke = COLOUR[look.state];
  const common = { fill: "var(--sv-panel2)", stroke, strokeWidth: 2 } as const;
  return (
    <svg width="56" height="60" viewBox="0 0 56 60" aria-hidden="true" focusable="false" data-form={look.form}>
      <rect x="4" y="54" width="48" height="4" rx="2" fill="var(--sv-line2)" />
      {look.form === "stone-round" && <path d="M14 54V24a14 14 0 0 1 28 0v30Z" {...common} />}
      {look.form === "stone-tilted" && <path d="M16 54l-3-29a14 14 0 0 1 27.6-3.2L44 54Z" {...common} transform="rotate(-6 28 40)" />}
      {look.form === "stone-ghost" && (
        <>
          <path d="M14 54V24a14 14 0 0 1 28 0v30Z" {...common} />
          <path d="M22 30c0-6 12-6 12 0v12l-3-2-3 2-3-2-3 2Z" fill="none" stroke={stroke} strokeWidth="1.6" />
        </>
      )}
      {look.form === "cross" && <path d="M24 54V26h-9v-8h9V8h8v10h9v8h-9v28Z" {...common} />}
      {look.form === "stone-cracked" && (
        <>
          <path d="M14 54V24a14 14 0 0 1 28 0v30Z" {...common} />
          <path d="M28 12l-4 10 6 6-5 9 4 8" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M16 16l-4-8M40 16l4-8" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
