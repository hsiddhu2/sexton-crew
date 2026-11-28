import { CircleCheck, CircleHelp, Clock, Eye, Flame, Ghost, Hourglass, Info, Moon, Play, Siren, Skull, Sprout, TriangleAlert } from "lucide-react";

const ICONS = { CircleCheck, CircleHelp, Clock, Eye, Flame, Ghost, Hourglass, Info, Moon, Play, Siren, Skull, Sprout, TriangleAlert } as const;

export type IconName = keyof typeof ICONS;

// Icons are decoration beside a word. They are hidden from screen readers, so the word carries the meaning.
export function Icon({ name, size = 16 }: { readonly name: IconName; readonly size?: number }) {
  const Component = ICONS[name];
  return <Component size={size} aria-hidden="true" focusable="false" />;
}
