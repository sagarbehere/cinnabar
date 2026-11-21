// [CMD-58] What the selected tasks hold that the repeat commands' `when` asks (ADR 204 decision 10), read from the rows
// the list has loaded, as `selectionInInbox` reads the Inbox's.
import { hasRepeat } from '../recurrence';
import { occurrenceSeries } from '../repeat-shown';
import { skippable, subjectOfView } from '../series-state';
import { statusOf } from '../status';

/**
 * [CMD-58] What the selected tasks hold that the repeat commands' `when` asks, from the rows the list has loaded: whether
 * every one can be skipped ([DATA-61]), one repeats, one is done. Each is unknown (undefined) while a selected row it could
 * turn isn't loaded: offered then, the operation refusing with a name (ADR 204 decision 10, as `selectionInInbox`).
 */
export interface RepeatSelected {
  skippable: boolean | undefined;
  anyRepeat: boolean | undefined;
  anyDone: boolean | undefined;
  /** [UI-103] The live task the one selected done occurrence came from (*Open its series*); none for any other selection. */
  series: string | undefined;
}

/** [UI-103] The live series of the one selected task, when it is a done occurrence. */
function seriesOf(
  selection: readonly string[],
  rowOf: (id: string) => Readonly<Record<string, unknown>> | undefined,
  live: (id: string) => boolean,
): string | undefined {
  const [id] = selection;
  const one = selection.length === 1 && id !== undefined ? rowOf(id) : undefined;
  const series = one && occurrenceSeries(one);
  return series !== undefined && live(series) ? series : undefined;
}

/** [CMD-58] `RepeatSelected` over the selection, `rowOf` giving a loaded `tasks_v` row (raw or decoded). */
export function repeatSelected(
  selection: readonly string[],
  rowOf: (id: string) => Readonly<Record<string, unknown>> | undefined,
  live: (id: string) => boolean,
): RepeatSelected {
  let unknown = false;
  let anyDone = false;
  let anyRepeat = false;
  let allSkippable = true;
  for (const id of selection) {
    const row = rowOf(id);
    if (!row) {
      unknown = true;
      continue;
    }
    const repeats = hasRepeat(row.recurrence);
    anyDone ||= statusOf(row.status) === 'done';
    anyRepeat ||= repeats;
    allSkippable &&= repeats && skippable(subjectOfView(row)); // a subject only for a task that repeats: a selection of 10,000 stays cheap
  }
  return {
    series: seriesOf(selection, rowOf, live),
    skippable: !allSkippable ? false : unknown ? undefined : true,
    anyRepeat: anyRepeat ? true : unknown ? undefined : false,
    anyDone: anyDone ? true : unknown ? undefined : false,
  };
}
