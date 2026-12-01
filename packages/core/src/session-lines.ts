// [UI-113] ADR 243: the diagnostic log's lines of what happens while the app runs (errors, repairs), worded here and
// kept as written, and the count of those held back by the repeat rule (decision 2, `repeat-hold.ts`). Made from the
// code's own words, kinds, counts and a failure's type and code alone (ADR 232 decision 7).
import type { FailureKind } from '@cinnabar/storage/adapter';
import type { CommandId } from './commands/args';
import { logDetail, type CodeWords, type LogDetail } from './log-detail';
import { REPAIR_KINDS, type MaintenanceReport, type RepairKind } from './maintenance';
import type { Held } from './repeat-hold';

/**
 * [UI-113] ADR 243 decision 3: an error the app reported, "task.complete (TypeError ← NotAllowedError)": where, in the
 * code's own words (a command's id, a job's name, a step), and the failure's type and code (`failureKind`); keyed for
 * the repeat rule by both (decision 2).
 */
export const errorLine = <N extends string>(where: CodeWords<N> | CommandId, kind: FailureKind): RepairLine => ({
  key: `error ${where} ${kind}`,
  detail: logDetail(`${where} (${kind})`),
});

/** Each repair's kind as its line names it ([UI-113]): a new kind has words, or this doesn't compile. */
const REPAIR_WORDS: Record<RepairKind, string> = {
  cycles: 'parent cycles',
  keys: 'duplicate property keys',
  lifecycleMixes: 'mixed lifecycle columns',
  orphans: 'tasks left under a deleted parent',
  oldTypeValues: 'values of a property’s old type',
  statuses: 'unreadable statuses',
  instants: 'missing instants',
};

/** A line that can repeat (an error, a repair), and the key the repeat rule holds it by. */
export interface RepairLine {
  key: string;
  detail: LogDetail;
}

/**
 * [UI-113] ADR 243 decision 12: the lines of what `maintenance()` repaired, one a kind, "parent cycles ×1", by kind and
 * count alone (never the key or name the console's warning holds); and "Repairs didn’t settle after 5 passes" when
 * the passes ran out. None for a report of nothing repaired.
 */
export function repairLines(report: MaintenanceReport): RepairLine[] {
  const lines = REPAIR_KINDS.filter((k) => report[k].length > 0).map((k) => ({
    key: `repaired ${k}`,
    detail: logDetail(`Repaired: ${REPAIR_WORDS[k]} ×${report[k].length}`),
  }));
  if (report.unsettledAfter === undefined) return lines;
  return [
    ...lines,
    { key: 'unsettled', detail: logDetail(`Repairs didn’t settle after ${report.unsettledAfter} passes`) },
  ];
}

/** How a held count is kept at the end of a line's detail: after it was written again, or alone at a hide. */
const HELD_SEPARATOR = '\t';
const AFTER = 'more';
const ALONE = 'times';

/**
 * [UI-113] ADR 243 decision 2: a line that can repeat with the count held back before it: written again (`alone`
 * false: "…; 12 more since 10:41"), or the count alone as the page is hidden (`alone`: "…: held back 12 times since
 * 10:41"). The time is the device's clock, worded as the log's lines are when read (`heldWords`).
 */
export const heldDetail = (line: LogDetail, held: Held, alone: boolean): LogDetail =>
  logDetail([line, alone ? ALONE : AFTER, held.count, held.since].join(HELD_SEPARATOR));

/**
 * A detail's line and its held count's words, apart: "; 12 more since 10:41" after a line written again, ": held back 12
 * times since 10:41" for a count written alone; a detail without one is its line, with none.
 */
export function heldWords(detail: string, timeOf: (at: number) => string): { line: string; held: string } {
  const [line = '', how, count, since] = detail.split(HELD_SEPARATOR);
  const at = Number(since);
  if ((how !== AFTER && how !== ALONE) || !Number.isFinite(at)) return { line: detail, held: '' };
  const held = how === AFTER ? `; ${count} more since ${timeOf(at)}` : `: held back ${count} times since ${timeOf(at)}`;
  return { line, held };
}
