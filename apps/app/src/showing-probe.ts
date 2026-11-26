// [UI-113] The page shown again probes the database once (ADR 223's second amendment, ADR 232 decision 4's one message):
// the trace's first database sample (ADR 224) and the stuck check (ADR 233 decision 1) read the same probe, sent when the
// first of them asks for it, so a showing sends one ping whoever listens.
import type { PageLife, Showing } from './page-life';

/** One probe of the database: when it was sent, by `now`, and its answer (the database worker's own time for it). */
export interface Probe {
  sentAt: number;
  answer: Promise<number>;
}

/** A showing, and its one probe, sent when first asked for. */
export interface ProbedShowing extends Showing {
  shownAt: number;
  probe: () => Probe;
}

/** Calls each listener at each showing with that showing's probe; `ping` is the database's (storage's `ping`). */
export function probedShowings(
  life: Pick<PageLife, 'onShown'>,
  ping: () => Promise<number>,
  now: () => number,
): (listener: (showing: ProbedShowing) => void) => void {
  const listeners: ((showing: ProbedShowing) => void)[] = [];
  life.onShown((s) => {
    let sent: Probe | null = null;
    const showing = { ...s, shownAt: now(), probe: () => (sent ??= { sentAt: now(), answer: ping() }) };
    for (const listener of listeners) listener(showing);
  });
  return (listener) => void listeners.push(listener);
}
