// [CMD-44] [UI-70] Editing a task in its row (ADR 075, move 1): one rule for what Enter saves. The
// row's summary shows `previewRowEdit`, and the operation `editTaskInRow` (`operations/tasks.ts`) writes what it gives,
// so the two can't differ: `operations/tasks.test.ts` reads each kind of date edit back against its preview (R-386).
import { DATE_FIELDS, DATE_GROUPS, FLAG_FIELDS, type DateField } from '@cinnabar/filter';
import type { OwnValues } from './own-values';
import { findPropertyByKey, type PropertyDef } from './query';
import type { QuickValues } from './quick-entry';
import { knownOptions } from './values';

/** [CMD-44] What the row editor saves: the title, the typed fields, and the fields whose tints were removed. */
export interface RowEdit {
  /** The new title, only when the person changed it: left out, the stored title stays (ADR 126). */
  title?: string | undefined;
  values?: QuickValues | undefined;
  clear?: {
    /** Tags removed. */
    tags?: readonly string[] | undefined;
    /** `do_date`, `due_date`, `deadline`, `inbox`, `someday`, or a property's key. */
    fields?: readonly string[] | undefined;
  } | undefined;
}

export interface RowEditPreview {
  /** The task's own fields after Enter. */
  values: QuickValues;
  /** The own fields a typed value replaces (never tags or a multi-select, whose values add up). */
  replaced: ReadonlySet<string>;
}

type Edit = Pick<RowEdit, 'values' | 'clear'>;

/** The task being edited: its own values, and the multi-select values it shows but inherits (`inheritedLists`). */
export interface RowValues {
  own: OwnValues;
  inherited: Readonly<Record<string, readonly unknown[]>>;
}

/** [CMD-44] [DATA-46] A date's time after the edit: one typed with it; else the task's own, kept with the date or a date typed alone (Q-N); none once cleared. */
function keptTime(f: DateField, o: { own: OwnValues; typed: QuickValues; had: string | undefined }): string | undefined {
  const t = DATE_GROUPS[f].time;
  if (o.typed[f] && o.typed[t]) return o.typed[t];
  return o.had ? o.own[t] : undefined;
}

/** Dates and flags: a typed value replaces the own one; a flag is typed only as on, and can be own off. */
function previewBuiltins(own: OwnValues, typed: QuickValues, cleared: ReadonlySet<string>, out: RowEditPreview & { replaced: Set<string> }) {
  for (const f of DATE_FIELDS) {
    const had = cleared.has(f) ? undefined : own[f];
    const next = typed[f] || had;
    if (next) out.values[f] = next;
    if (typed[f] && had) out.replaced.add(f);
    const time = keptTime(f, { own, typed, had });
    if (time) out.values[DATE_GROUPS[f].time] = time;
  }
  for (const f of FLAG_FIELDS) {
    const had = cleared.has(f) ? undefined : own[f];
    const next = typed[f] ? true : had;
    if (next !== undefined) out.values[f] = next;
    if (typed[f] && had !== undefined) out.replaced.add(f);
  }
}

/**
 * Properties: a typed value replaces the own one; typed multi-select options are added to what the
 * task shows, its own options or else the inherited ones (ADR 084), less any option the property no
 * longer has, which the pick replaces ([DATA-12], ADR 087).
 */
function previewProps(row: RowValues & { properties: readonly PropertyDef[] }, typed: QuickValues, cleared: ReadonlySet<string>, out: RowEditPreview & { replaced: Set<string> }) {
  const { own, inherited } = row;
  for (const key of new Set([...Object.keys(own.props), ...Object.keys(typed.props)])) {
    const had = cleared.has(key) ? undefined : own.props[key];
    const next = typed.props[key];
    if (next === undefined) {
      if (had !== undefined) out.values.props[key] = had;
    } else if (Array.isArray(next)) {
      const shown = had ?? inherited[key];
      const added = Array.isArray(shown) ? [...new Set([...shown, ...next])] : next;
      const p = findPropertyByKey(row, key, { flagged: false });
      out.values.props[key] = p ? knownOptions(p, added as string[]) : added;
    } else {
      out.values.props[key] = next;
      if (had !== undefined) out.replaced.add(key);
    }
  }
}

/**
 * [CMD-44] [UI-70] The task's own fields after a row edit: removed ones go, a typed value replaces its
 * field, typed tags are added to the task's own, typed multi-select options to what it shows (ADR 084).
 * `properties` are the schema's, for the options each still has.
 */
export function previewRowEdit(row: RowValues, edit: Edit, properties: readonly PropertyDef[]): RowEditPreview {
  const { own } = row;
  const typed = edit.values ?? { tags: [], props: {} };
  const cleared = new Set(edit.clear?.fields ?? []);
  const dropped = new Set(edit.clear?.tags ?? []);
  const out = { values: { tags: own.tags.filter((t) => !dropped.has(t)), props: {} } as QuickValues, replaced: new Set<string>() };
  for (const tag of typed.tags) if (!out.values.tags.includes(tag)) out.values.tags.push(tag);
  previewBuiltins(own, typed, cleared, out);
  previewProps({ ...row, properties }, typed, cleared, out);
  return out;
}
