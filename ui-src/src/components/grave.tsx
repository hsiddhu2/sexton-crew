import type { Package } from "../types";
import { lookOf } from "../logic/state-look";
import { clip } from "../logic/clip";
import { GraveShape } from "./grave-shape";
import { StateChip } from "./state-chip";

// One package as one grave: its outline, its name, its version and its State in words. A real button.
export function Grave({ pkg, selected, onSelect }: { readonly pkg: Package; readonly selected: boolean; readonly onSelect: () => void }) {
  const look = lookOf(pkg.state);
  return (
    <button type="button" className="sv-grave" aria-pressed={selected} aria-label={`${clip(pkg.name, 120).text} ${clip(pkg.version, 40).text}, ${look.label}`} onClick={onSelect} data-form={look.form}>
      <GraveShape look={look} />
      <span className="sv-grave-name" title={clip(pkg.name, 120).text}>
        {clip(pkg.name, 120).text}
      </span>
      <span className="sv-grave-version">{clip(pkg.version, 40).text}</span>
      <StateChip state={pkg.state} />
    </button>
  );
}
