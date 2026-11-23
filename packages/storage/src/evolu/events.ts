// [UI-113] ADR 223's second amendment: what Evolu did lately (its connection lost and opened, sync messages made and
// applied), from its own log at debug level, kept in memory in a ring, so a line about a slow moment can name what
// Evolu was doing then. Only where the app asks for it (iOS, `keepEvoluEvents`): Evolu's debug log costs a little on
// every sync message.
import type { ConsoleEntry, ConsoleOutput } from '@evolu/common';

/** One thing Evolu logged: when it reached the page (milliseconds since the epoch), and its name. */
export interface EvoluEvent {
  at: number;
  name: string;
}

/** How many events are kept: the newest, enough for the minutes around one moment. */
const EVENTS_KEPT = 300;

/** An entry's name: its message (Evolu logs a name first, then its details), else where it came from. */
export const eventName = (entry: ConsoleEntry): string => {
  const [first] = entry.args;
  if (typeof first === 'string' && first !== '') return first;
  return entry.path.length ? entry.path.join('/') : entry.method;
};

/** The ring: `add` keeps the newest `EVENTS_KEPT`; `since` those that came at or after an instant, oldest first. */
export function eventRing(kept = EVENTS_KEPT) {
  const events: EvoluEvent[] = [];
  return {
    add(event: EvoluEvent): void {
      events.push(event);
      if (events.length > kept) events.splice(0, events.length - kept);
    },
    since: (at: number): EvoluEvent[] => events.filter((e) => e.at >= at),
  };
}

/**
 * Evolu's console output while events are kept: every entry into the ring, stamped as it reaches the page, and what
 * Evolu's default output shows (its level, `log`, and above) still to the browser's console, so a warning or an error
 * is never hidden by the ring.
 */
export function ringOutput(
  ring: Pick<ReturnType<typeof eventRing>, 'add'>,
  shown: ConsoleOutput,
  now: () => number,
): ConsoleOutput {
  return {
    write: (entry, formatter) => {
      ring.add({ at: now(), name: eventName(entry) });
      if (entry.method !== 'debug' && entry.method !== 'trace') shown.write(entry, formatter);
    },
  };
}
