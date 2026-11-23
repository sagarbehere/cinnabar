// [UI-113] ADR 223's second amendment: what Evolu did lately (its connection lost and opened, sync messages made and
// applied), from its own log at debug level, kept in memory in a ring, so a line about a slow moment can name what
// Evolu was doing then. Only where the app asks for it (iOS, `keepEvoluEvents`): Evolu's debug log costs a little on
// every sync message.
import type { ConsoleEntry, ConsoleOutput } from '@evolu/common';
import type { requestTrace } from './request-trace';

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

/** The last part of the path Evolu logs the page's own work under (each query batch, each answer): not the workers'. */
const PAGE_PATH = 'Evolu';

/**
 * Evolu's console output while events are kept: what its workers log into the ring (the page's own logging, its every
 * query and answer, would name the app's own reads, the probe's among them), stamped as it reaches the page; and what
 * Evolu's default output shows (its level, `log`, and above) still to the browser's console, so a warning or an error
 * is never hidden by the ring. The iOS build's entries of each request of the database's go to `requests` instead (ADR 224's
 * amendment of 2026-11-23).
 */
export function ringOutput(
  ring: Pick<ReturnType<typeof eventRing>, 'add'>,
  shown: ConsoleOutput,
  now: () => number,
  requests: Pick<ReturnType<typeof requestTrace>, 'add'>,
): ConsoleOutput {
  return {
    write: (entry, formatter) => {
      const name = eventName(entry);
      // ADR 224's amendment: the iOS build's measure of each request goes to its own ring, not among the events
      if (entry.path.at(-1) !== PAGE_PATH && !requests.add(name, entry.args[1])) ring.add({ at: now(), name });
      if (entry.method !== 'debug' && entry.method !== 'trace') shown.write(entry, formatter);
    },
  };
}
