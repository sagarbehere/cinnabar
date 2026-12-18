// R-319: what a selection holds, read from storage for every selected task, not from the rows the list happens to
// have loaded: the bulk pane's shared values and "Mixed" ([UI-51]), the pane's and the bar's Complete or Reopen ([CMD-26]),
// the tag and option pickers' checked items ([CMD-25], [CMD-34]).
import { DATE_FIELDS, FLAG_FIELDS, type DateField, type FlagField, type TaskKind } from '@cinnabar/filter';
import { namedKind, reopensAll } from './commands/task-words';
import type { CoreContext } from './context';
import { canonicalJson } from './json';
import { ownValues } from './own-values';
import { repeatText } from './repeat-shown';
import { shownDate, type ShownDate } from './shown-date';
import { decodedTasksOf, type DecodedTask, type Schema } from './query';

/** One field over the selection: `mixed` when the tasks differ (by value, whatever the key order: R-128), else the value they share. */
interface Shared<T> {
  mixed: boolean;
  value: T | null;
}

export interface SelectionSummary {
  /** The live tasks among those asked, in the order asked; a task gone (deleted, purged, never there) is left out. */
  ids: readonly string[];
  /** [CMD-26] None is open (Complete / reopen reopens them); false when there are none. */
  allDone: boolean;
  /** [UI-122] What its words name (`namedKind`): reminders when every one is one, else tasks. */
  kind: TaskKind;
  /** [UI-123] Some are reminders and some tasks: the pane's Kind row says Mixed. */
  kindMixed: boolean;
  /** [UI-51] [UI-98] Each date as the viewer sees it (inherited included): its day and time (`shownDate`). */
  dates: Record<DateField, Shared<ShownDate>>;
  /** [UI-51] ADR 151: each flag's own setting, true, false or not set. */
  flags: Record<FlagField, Shared<boolean>>;
  tags: Shared<readonly string[]>;
  /** [UI-51] [UI-103] The repeat as each task's pane shows it ("Every Mon"), none, or one that can't be read: shared or Mixed. */
  repeat: Shared<string>;
  /** [UI-51] Each property's value but a date property's, by its key. */
  properties: Record<string, Shared<unknown>>;
  /** [UI-51] [PROP-27] Each date property as the viewer sees it, as `dates` (its time and zone too: another time is Mixed), by its key (R-465). */
  propertyDates: Record<string, Shared<ShownDate>>;
  /** [CMD-25] [CMD-34] The tags every one has, and each select's or multi-select's options every one has (by key). */
  every: { tags: ReadonlySet<string>; options: Record<string, ReadonlySet<string>> };
}

/** A select's or multi-select's chosen options on one task. */
const optionsOf = (value: unknown): readonly string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : typeof value === 'string' && value
      ? [value]
      : [];

/** One field over `tasks`. */
function shared<T>(tasks: readonly DecodedTask[], valueOf: (t: DecodedTask) => T | null | undefined): Shared<T> {
  const [first] = tasks;
  const firstText = first ? canonicalJson(valueOf(first) ?? null) : '';
  return {
    mixed: tasks.some((t) => canonicalJson(valueOf(t) ?? null) !== firstText),
    value: first ? (valueOf(first) ?? null) : null,
  };
}

/** The values every one of `tasks` has. */
function inEvery(tasks: readonly DecodedTask[], valuesOf: (t: DecodedTask) => readonly string[]): ReadonlySet<string> {
  const [first, ...rest] = tasks;
  return new Set(first ? valuesOf(first).filter((v) => rest.every((t) => valuesOf(t).includes(v))) : []);
}

/** R-319: the selection `ids` summed up from storage, every task of it, however many (B-85: one query per `IN_CHUNK`). */
export async function selectionSummary(
  ctx: CoreContext,
  schema: Schema,
  ids: readonly string[],
): Promise<SelectionSummary> {
  const asked = [...new Set(ids)];
  const byId = new Map((await decodedTasksOf(ctx, schema, asked)).map((t) => [t.id, t]));
  const tasks = asked.flatMap((id) => {
    const t = byId.get(id);
    return t ? [t] : [];
  });
  const choices = schema.properties.filter((p) => p.type === 'select' || p.type === 'multi_select');
  return {
    ids: tasks.map((t) => t.id),
    allDone: tasks.length > 0 && reopensAll(tasks),
    kind: namedKind(tasks.map((t) => t.kind)),
    kindMixed: new Set(tasks.map((t) => t.kind)).size > 1,
    dates: Object.fromEntries(
      DATE_FIELDS.map((f) => [f, shared<ShownDate>(tasks, (t) => shownDate(t, f, ctx.clock.timeZone))]),
    ) as Record<DateField, Shared<ShownDate>>,
    flags: Object.fromEntries(
      FLAG_FIELDS.map((f) => [f, shared<boolean>(tasks, (t) => ownValues(t, schema)[f])]),
    ) as Record<FlagField, Shared<boolean>>,
    tags: shared<readonly string[]>(tasks, (t) => t.tags),
    repeat: shared<string>(tasks, (t) => repeatText(t, schema.workdays)),
    properties: Object.fromEntries(
      schema.properties.filter((p) => p.type !== 'date').map((p) => [p.key, shared<unknown>(tasks, (t) => t[p.key])]),
    ),
    propertyDates: Object.fromEntries(
      schema.properties
        .filter((p) => p.type === 'date')
        .map((p) => [p.key, shared<ShownDate>(tasks, (t) => shownDate(t, { property: p.key }, ctx.clock.timeZone))]),
    ),
    every: {
      tags: inEvery(tasks, (t) => t.tags),
      options: Object.fromEntries(choices.map((p) => [p.key, inEvery(tasks, (t) => optionsOf(t[p.key]))])),
    },
  };
}
