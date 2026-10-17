// [PROP-20] [FILT-20] [UI-13] The one reader and writer of durations (ADR 071, Q2): whole minutes,
// shown `45m`, `2h`, `1h 30m`; typed with words in the panes, the picker and quick entry, in the
// short forms only in filters (the grammar recognises the shapes, this gives the minutes).

/** [FILT-20] What a duration needs, in the short forms a filter accepts ("estimate needs a duration such as 45m or 1h 30m"). */
export const DURATION_NEEDS = 'a duration such as 45m or 1h 30m';

const WITH_WORDS = /^(?:(\d+)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes)?)?$/;
const SHORT = /^(?:(\d+)h)?\s*(?:(\d+)m?)?$/;

/**
 * A duration in minutes: `15m`, `1h30m`, `1h 30m`, `90`; with `words` (the default) also "1 hour",
 * "30 minutes", "1 hour 30 minutes". Undefined when it isn't one.
 */
export function parseDuration(text: string, o: { words?: boolean } = {}): number | undefined {
  const m = (o.words === false ? SHORT : WITH_WORDS).exec(text.trim().toLowerCase());
  return m && (m[1] || m[2]) ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : undefined;
}

/** [UI-13] `15m`, `1h`, `1h 30m`. */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
