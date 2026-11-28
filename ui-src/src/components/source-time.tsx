import { formatTime } from "../logic/time";
import { OutsideText } from "./outside-text";

function isWebLink(value: string): boolean {
  return /^https:\/\/[^\s]+$/.test(value);
}

// Every claim carries its source and time. A web source is a link the owner can open. Nothing is fetched by the page.
export function SourceTime({ source, fetchedAt, timeZone }: { readonly source: string | null | undefined; readonly fetchedAt: string | null | undefined; readonly timeZone: string }) {
  if (!source) return <span>No source</span>;
  return (
    <span>
      {isWebLink(source) ? (
        <a href={source} target="_blank" rel="noreferrer noopener">
          <OutsideText value={source} max={160} />
        </a>
      ) : (
        <code>
          <OutsideText value={source} max={160} />
        </code>
      )}
      {", read "}
      <time dateTime={fetchedAt ?? undefined}>{formatTime(fetchedAt, timeZone)}</time>
    </span>
  );
}
