// [CMD-61] A repeating task's held rows (ADR 204 decisions 21–25): which rows are held, what they draw, and the step each
// came from, read from the lingering tasks' `series` entries.
import type { DecodedTask, HeldRows, UndoEntry } from '@cinnabar/core';
import type { Linger, SeriesHold } from './app-state';

/** The series holds among the lingering tasks, by the task held. */
export const seriesHolds = (lingering: ReadonlyMap<string, Linger>): [string, SeriesHold][] =>
  [...lingering].flatMap(([id, l]) => (l.kind === 'series' ? [[id, l.hold] as [string, SeriesHold]] : []));

/** Every row held: each held task's and the rows drawn below it. */
export const heldIdsOf = (lingering: ReadonlyMap<string, Linger>): Set<string> =>
  new Set(seriesHolds(lingering).flatMap(([, h]) => h.held.items.map((i) => i.id)));

/** What `withHeld` places: each hold's rows and where. */
export const heldRowsOf = (lingering: ReadonlyMap<string, Linger>): HeldRows[] =>
  seriesHolds(lingering).map(([, h]) => h.held);

/** The task rows the list draws for held rows, as they were drawn, those completed checked. */
export const heldDataOf = (lingering: ReadonlyMap<string, Linger>): Map<string, DecodedTask> =>
  new Map(seriesHolds(lingering).flatMap(([, h]) => [...h.rows]));

/** The step the held row `id` came from (a held task's, or a row drawn below it), if it is held. */
export function heldStepOf(lingering: ReadonlyMap<string, Linger>, id: string): UndoEntry | undefined {
  return seriesHolds(lingering).find(([, h]) => h.held.items.some((i) => i.id === id))?.[1].handle;
}
