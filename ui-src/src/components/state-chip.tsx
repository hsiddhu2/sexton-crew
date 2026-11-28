import { lookOf } from "../logic/state-look";
import { Icon } from "./icon";

// A State as a word with its icon. Colour repeats the word and is never the only signal.
export function StateChip({ state }: { readonly state: string }) {
  const look = lookOf(state);
  return (
    <span className={`sv-chip sv-chip-${look.state}`} data-state={look.state}>
      <Icon name={look.icon} size={13} />
      {look.label}
    </span>
  );
}
