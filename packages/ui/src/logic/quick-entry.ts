// [UI-68] [CMD-43] Quick entry in the entry row: the summary line, the entry's completion list (drawn and kept by
// `completion-list.ts`'s, as a value box's is), the row editor's own fields.
import {
  sentence,
  asChanged,
  completionItems,
  type EntryGroupValue,
  isDateEditValue,
  ownTimeZoneElsewhere,
  NO_TITLE_TEXT,
  formatValue,
  inheritedLists,
  ownValues,
  parentFlags,
  previewRowEdit,
  quickFields,
  rowEditTakesRepeat,
  REPEAT_FIELD,
  repeatsText,
  type TypedRepeatPreview,
  type Changed,
  type CompletionItem,
  type OwnValues,
  type Schema,
  type PropertyDef,
  type QuickEntry,
  type QuickField,
  type QuickSpan,
  type QuickValues,
  type RowEdit,
  type TimeFormat,
  type Weekdays,
} from '@cinnabar/core';
import {
  builtinName,
  DATE_FIELDS,
  DATE_GROUPS,
  FLAG_FIELDS,
  formatDayDate,
  typeLabel,
  type DateField,
  type TaskRow,
} from '@cinnabar/filter';
import { COMPLETION_LIMIT, type CompletionList, type CompletionRow } from './completion-list';
import { dateValueText, formatDayDateTime, inZone } from './format';

/** One part of the summary line: "Do Thu 1 Oct", "#calls", "“May” kept as text". */
interface SummaryPart {
  label?: string;
  value: string;
  /** `problem`: [CMD-60] a repeat the write would refuse, in its words; Enter saves nothing while it is shown. */
  kind: 'field' | 'tag' | 'kept' | 'problem';
}

/**
 * [UI-68] [UI-70] The built-ins' parts: "Do Mon 28 Sep · Due Fri 2 Oct" (each date by its word, ADR 068), the repeat ([CMD-60]:
 * its dates as it moves them, then "Repeats every Mon", or the refusal its write would give; a row edit's kept repeat as it
 * is), tags, Inbox, Someday.
 */
function builtinParts(v: QuickValues, when: SummaryWhen): SummaryPart[] {
  const repeat = v.repeat ? when.repeat : undefined;
  const moved = repeat?.ok ? repeat.value.dates : {};
  const dates = DATE_FIELDS.flatMap((f): SummaryPart[] => {
    const d = moved[f]?.date ?? v[f];
    if (!d) return [];
    const time = moved[f] ? moved[f].time : v[DATE_GROUPS[f].time]; // [CMD-38] "Do Mon 28 Sep 17:00"
    const zone = time ? when.zones?.[f] : undefined; // R-391: an own time kept is its zone's
    const value = formatDayDateTime(d, time, when.today, when.timeFormat) + (zone ? ` ${inZone(zone)}` : '');
    return [{ label: sentence(builtinName(f, 'word')), value, kind: 'field' }];
  });
  const off = new Set(repeat?.ok ? (repeat.value.off ?? []) : []); // [DATA-63] what the repeat's do date turns off, as saving does
  const flags = FLAG_FIELDS.filter((f) => v[f] && !off.has(f)).map((f): SummaryPart => ({
    value: builtinName(f),
    kind: 'field',
  }));
  // while core works an answer out, and for a row edit's kept repeat (core is asked only of one typed), the repeat as written
  const repeats: SummaryPart[] = repeat
    ? [
        repeat.ok
          ? { value: repeatsText(repeat.value.phrase), kind: 'field' }
          : { value: repeat.problem, kind: 'problem' },
      ]
    : v.repeat
      ? [{ value: repeatsText(v.repeat.phrase), kind: 'field' }]
      : [];
  return [...dates, ...repeats, ...v.tags.map((t): SummaryPart => ({ value: `#${t}`, kind: 'tag' })), ...flags];
}

/** [UI-68] [CMD-44] How the summary line starts: the verb before the title, or core's words with no title left ([CMD-36]). */
export const summaryLead = (editing: boolean): { verb: string; noTitle: string } => ({
  verb: editing ? 'Saves' : 'Creates',
  noTitle: NO_TITLE_TEXT,
});

/** [UI-68] What Enter will create or save: the title and the fields' parts. */
export interface QuickSummary {
  /** null: nothing typed yet, the line only says the entry row's group's value ([CMD-29], ADR 212's amendment, point 7). */
  title: string | null;
  parts: SummaryPart[];
}

/**
 * What the summary's dates are shown against: today, the time format ([UI-98]), (R-391) the zones of own times a row edit
 * keeps (`keptZones`), and [CMD-60] what a typed repeat will do, as core plans it (`repeatPreview`; undefined while it is worked out).
 */
export type SummaryWhen = Pick<QuickContext, 'today' | 'timeFormat'> & {
  zones?: Partial<Record<DateField, string>> | undefined;
  repeat?: TypedRepeatPreview | null | undefined;
  /** [CMD-29] The option the entry row's group gives the new task, given what is typed (core's `previewNewTaskGroup`). */
  group?: EntryGroupValue | undefined;
};

/** [UI-68] [CMD-60] Whether Enter must save nothing: a typed repeat the write would refuse, its words on the summary line. */
export const repeatRefused = (q: QuickEntry, repeat: TypedRepeatPreview | null | undefined): boolean =>
  q.values.repeat !== undefined && repeat?.ok === false;

/** [UI-68] [UI-70] [CMD-60] What a typed repeat will do: a new task's (`id` none) or a row edit's, as core plans the write. */
export type RepeatPreviewer = (typed: {
  title: string;
  values: QuickValues;
  clear?: RowEdit['clear'] | undefined;
  id?: string | undefined;
}) => Promise<TypedRepeatPreview | null>;

/**
 * [CMD-29] ADR 266 decision 7: the typed values with what the entry row's group gives: a choice's option, or a date group's
 * day. A value of that field typed wins, as in core's plan: the group's answer may come from before the text changed.
 */
function withGroupValue(values: QuickValues, g: EntryGroupValue | undefined): QuickValues {
  if (!g) return values;
  if (g.kind === 'property')
    return values.props?.[g.key] === undefined ? { ...values, props: { ...values.props, [g.key]: g.option } } : values;
  return values[g.field] === undefined ? { ...values, [g.field]: g.day } : values;
}

/**
 * [UI-68] What Enter will create: null when nothing is recognised or kept as text; `title` ''
 * means "Needs a title". Order: dates, tags, Inbox and Someday, then properties in Settings order.
 */
export function quickSummary(
  q: QuickEntry,
  properties: readonly PropertyDef[],
  when: SummaryWhen,
  kept: readonly string[],
  changed = false,
): QuickSummary | null {
  const typed = q.spans.some((s) => s.counts) || kept.length > 0;
  const v = withGroupValue(q.values, when.group); // [CMD-29] said as a typed value is
  if (!changed && !typed && v === q.values) return null;
  const parts: SummaryPart[] = [];
  parts.push(...builtinParts(v, when));
  parts.push(...propertyParts(v, properties, when));
  for (const k of kept) parts.push({ value: `“${k}” kept as text`, kind: 'kept' });
  return { title: changed || typed || q.title !== '' ? q.title : null, parts };
}

/** [UI-68] The properties' parts, in Settings order: "Priority P1", "Estimate 1h". */
function propertyParts(v: QuickValues, properties: readonly PropertyDef[], when: SummaryWhen): SummaryPart[] {
  return quickFields(properties).flatMap((f): SummaryPart[] => {
    if (!f.property || !(f.key in v.props)) return [];
    const value = v.props[f.key];
    // [PROP-21] yes/no as yes/no; [PROP-27] a date property's date, and its typed time, as its chip shows them: "Review 2026-10-02 17:00"
    const text =
      isDateEditValue(value) && value.dateEdit.date
        ? dateValueText(value.dateEdit.date, value.dateEdit.time, when.timeFormat)
        : formatValue(f.property, value);
    return text ? [{ label: f.name, value: text, kind: 'field' }] : [];
  });
}

/** A piece of typed text, tinted when quick entry reads it. `anchor`: where a completion list hangs inside it. */
export interface TintPiece {
  text: string;
  tint: boolean;
  start: number;
  anchor?: number;
}

/**
 * [UI-68] [UI-71] The text cut into plain and tinted pieces, as the entry row and Help's example draw it.
 * `anchor` (a position in the text, or null) marks where a completion list hangs: inside a plain piece,
 * or after the text in an empty last piece.
 */
export function tintPieces(
  text: string,
  spans: readonly Pick<QuickSpan, 'start' | 'end'>[],
  anchor: number | null = null,
): TintPiece[] {
  const out: TintPiece[] = [];
  const plain = (start: number, end: number) => {
    const inside = anchor !== null && anchor >= start && anchor < end;
    out.push({ text: text.slice(start, end), tint: false, start, ...(inside ? { anchor: anchor - start } : {}) });
  };
  let at = 0;
  for (const s of spans) {
    if (s.start > at) plain(at, s.start);
    out.push({ text: text.slice(s.start, s.end), tint: true, start: s.start });
    at = s.end;
  }
  if (at < text.length) plain(at, text.length);
  if (anchor !== null && anchor >= text.length) out.push({ text: '', tint: false, start: text.length, anchor: 0 });
  return out;
}

/** [CMD-43] [PROP-25] A field's kind as completion shows it: a type's hint; a built-in flag, which `/` only sets, "yes"; Repeats, "repeat" ([CMD-60]). */
const kindHint = (kind: QuickField['kind']) => (kind === 'yes' || kind === 'repeat' ? kind : typeLabel(kind, 'hint'));

/** [CMD-36] What quick entry needs from the app: the properties, existing tags, today, the week start and the time format. */
export interface QuickContext {
  properties: readonly PropertyDef[];
  tags: readonly string[];
  /** YYYY-MM-DD. */
  today: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday. */
  weekStart: number;
  /** [DATA-62] What `workday` names in the repeats `/repeat` suggests. */
  workdays: Weekdays;
  /** [UI-98] How a time typed with a date is shown in the summary. */
  timeFormat: TimeFormat;
  /** [CMD-60] What a typed repeat will do, for the summary line; none: the summary leaves it out. */
  repeatPreview?: RepeatPreviewer | undefined;
  /** [CMD-29] The option the entry row's group gives its new task (core's `previewNewTaskGroup`), for the summary line; a new one when the row moves. */
  groupValue?: GroupValuer | undefined;
}
/** [CMD-29] Asks core for the option the entry row's group gives a new task where the row is now. */
export interface GroupValuer {
  /** Where the row is (its place and group): a new one is another question, a refresh's valuer for the same place isn't (review note F3 of 23988b4). */
  place: string;
  ask: (typed: QuickValues['props']) => Promise<EntryGroupValue | undefined>;
}
/** What `/` completes against: today and the week start ([CMD-43]), and whether a repeat is read ([CMD-60]: not in a done task's row edit). */
type Dates = Pick<QuickContext, 'today' | 'weekStart' | 'workdays'> & { noRepeat?: boolean | undefined };

/**
 * [CMD-43] The completion list for the word the caret is at the end of, as core offers it
 * (`completionItems`): its first 12 items, with their hints. Null when there's nothing to complete.
 */
export function completionAt(
  text: string,
  caret: number,
  properties: readonly PropertyDef[],
  tags: readonly string[],
  dates?: Dates,
): CompletionList | null {
  const c = completionItems(text, caret, { properties, tags, dates, noRepeat: dates?.noRepeat });
  if (!c) return null;
  const hint = (i: CompletionItem) =>
    i.kind === 'field'
      ? kindHint(i.field)
      : i.kind === 'date' && dates
        ? formatDayDate(i.date, dates.today)
        : undefined;
  const items = c.items.slice(0, COMPLETION_LIMIT).map((i): CompletionRow => {
    const h = hint(i);
    return {
      id: i.id,
      label: i.label,
      insert: i.insert,
      ...(h ? { hint: h } : {}),
      ...(i.group ? { group: i.group } : {}),
    };
  });
  return { start: c.start, end: c.end, items };
}

/** [UI-70] One of the task's own fields, shown as a tint in the row editor. */
export interface OwnTint {
  /** Unique in the row: `tag:<tag>` or the field's key. */
  id: string;
  /** `tags`, `do_date`, `due_date`, `deadline`, `someday`, or a property's key. */
  field: string;
  /** As quick entry would write it: `#calls`, `Fri 2 Oct`, `due Mon 5 Oct`, `priority P1`. */
  label: string;
  /** The field's name, for `/<name> ` when the tint is clicked. */
  name: string;
  /** The stored value (a tag, a date, an option id, …). */
  value: unknown;
  /** [UI-75] A property's value, cut short when long, as its chip; the other fields are shown whole. */
  property?: true;
}

/** How a task's own fields are written in its row: today, the time format, and (D110) where an own fixed time was set when not here. */
export interface TintsAt {
  today: string;
  format: TimeFormat;
  zones?: Partial<Record<DateField, string>>;
}

/**
 * [UI-70] The own dates, written as quick entry reads them: a do date alone, the others after their word ("due Mon 5 Oct"),
 * with the own time as set ([UI-98]: "due Fri 2 Oct 17:00"), as the row editor writes it back (Q-N); D110: a fixed time set
 * in another zone names it ("deadline Fri 2 Oct 02:00 in Kolkata"), since its date and time are that zone's.
 */
function ownDateTints(own: OwnValues, at: TintsAt): OwnTint[] {
  const { today, format } = at;
  return DATE_FIELDS.flatMap((key): OwnTint[] => {
    const d = own[key];
    const word = key === 'do_date' ? '' : `${builtinName(key, 'word')} `;
    const time = own[DATE_GROUPS[key].time];
    const zone = at.zones?.[key];
    const where = time !== undefined && time !== null && zone ? ` ${inZone(zone)}` : '';
    return d
      ? [
          {
            id: key,
            field: key,
            label: `${word}${formatDayDateTime(d, time, today, format)}${where}`,
            name: builtinName(key),
            value: d,
          },
        ]
      : [];
  });
}

/**
 * [UI-70] The task's own fields (core's `ownValues`; not inherited, not Inbox, not an own "off"), in
 * order: tags, do date, due date, deadline, Someday, then properties in Settings order.
 */
export function ownTints(own: OwnValues, properties: readonly PropertyDef[], at: TintsAt): OwnTint[] {
  const out: OwnTint[] = own.tags.map((tag) => ({
    id: `tag:${tag}`,
    field: 'tags',
    label: `#${tag}`,
    name: builtinName('tags'),
    value: tag,
  }));
  out.push(...ownDateTints(own, at));
  if (own.someday === true)
    out.push({
      id: 'someday',
      field: 'someday',
      label: builtinName('someday', 'word'),
      name: builtinName('someday'),
      value: true,
    });
  for (const f of quickFields(properties)) {
    const p = f.property;
    const value = p && own.props[p.key];
    if (!p || value === undefined) continue;
    const text = formatValue(p, value); // [PROP-21]
    if (text)
      out.push({
        id: p.key,
        field: p.key,
        label: `${p.name.toLowerCase()} ${text}`,
        name: p.name,
        value,
        property: true,
      });
  }
  // [UI-70] [CMD-60] its repeat last, as quick entry reads it ("every Mon")
  if (own.repeat)
    out.push({
      id: REPEAT_FIELD,
      field: REPEAT_FIELD,
      label: own.repeat.phrase,
      name: builtinName(REPEAT_FIELD),
      value: own.repeat,
    });
  return out;
}

/** [UI-70] The task being edited in its row: its own values and the multi-select values it inherits (for core's `previewRowEdit`), and their tints. */
export interface RowOwn {
  values: OwnValues;
  inherited: Readonly<Record<string, readonly unknown[]>>;
  tints: readonly OwnTint[];
  /** D110: where each own fixed time was set, when not this device's zone. */
  zones: Partial<Record<DateField, string>>;
  /** [CMD-60] A done task: a repeat typed stays title text. */
  noRepeat: boolean;
  /** The task's id, for what a typed repeat will do (`RepeatPreviewer`). */
  id: string;
  /** [DATA-63] What following the parent gives its Inbox and Someday, for what a decision typed writes (core's `previewRowEdit`). */
  parent: { inbox: boolean; someday: boolean };
}

/**
 * [UI-70] Core's `previewRowEdit` of the task open in the row (`own`): what Enter will save, from its own values, what it
 * inherits and what its parent gives ([DATA-63]).
 */
export const previewOwnEdit = (
  own: RowOwn | undefined,
  edit: Parameters<typeof previewRowEdit>[1],
  properties: readonly PropertyDef[],
) =>
  previewRowEdit(
    { own: own?.values ?? { tags: [], props: {} }, inherited: own?.inherited ?? {}, parent: own?.parent },
    edit,
    properties,
  );

/** [UI-98] R-391: the zones the row edit keeps: an own time core's preview keeps (`ownTimes`) stays in the zone it was set in; one typed is this device's. */
export const keptZones = (
  own: RowOwn | undefined,
  ownTimes: ReadonlySet<DateField>,
): Partial<Record<DateField, string>> =>
  Object.fromEntries(Object.entries(own?.zones ?? {}).filter(([f]) => ownTimes.has(f as DateField)));

/** D110: where each own fixed time was set, by field, when it isn't this device's zone. */
const ownZones = (task: TaskRow, timeZone: string): Partial<Record<DateField, string>> =>
  Object.fromEntries(
    DATE_FIELDS.flatMap((f) => {
      const z = ownTimeZoneElsewhere(task, f, timeZone);
      return z ? [[f, z]] : [];
    }),
  );

/** [UI-70] The task opened in the row editor: its own values (core's `ownValues`) and their tints. */
export function rowOwn(
  task: TaskRow,
  schema: Pick<Schema, 'properties' | 'timeFormat' | 'workdays'>,
  o: { today: string; timeZone: string },
): RowOwn {
  const values = ownValues(task, schema);
  const zones = ownZones(task, o.timeZone);
  const parent = parentFlags(task);
  return {
    values,
    inherited: inheritedLists(task, schema),
    tints: ownTints(values, schema.properties, { today: o.today, format: schema.timeFormat, zones }),
    zones,
    noRepeat: !rowEditTakesRepeat(task),
    id: task.id,
    parent: { inbox: parent.inbox.value, someday: parent.someday.value },
  };
}

/** [CMD-44] The title a row edit keeps: the saved one while its words are unchanged, else the typed title (R-70's owner). */
export const rowEditTitle = (o: { saved: string; draft: string; parsed: { title: string } }): string =>
  o.draft === o.saved ? o.saved : o.parsed.title;

/**
 * [CMD-44] What Enter saves from the row editor: null when nothing changed, 'no title' when nothing is left
 * for one. The saved title's words stay title text while unchanged; the title is sent only when it changed,
 * so a title another device changed while the row was open stays (ADR 126, R-70's owner).
 */
export function rowEditOf(o: {
  saved: string;
  draft: string;
  parsed: { title: string; values: RowEdit['values']; typed: boolean };
  clear: RowEdit['clear'];
}): Changed<RowEdit> | null | 'no title' {
  const title = rowEditTitle(o);
  if (!title.trim()) return 'no title';
  if (title === o.saved && !o.parsed.typed && !o.clear) return null;
  return asChanged<RowEdit>({
    // the one maker of a row edit's `Changed` patch (ADR 138 decision 2)
    ...(title !== o.saved ? { title } : {}),
    ...(o.parsed.typed ? { values: o.parsed.values } : {}),
    ...(o.clear ? { clear: o.clear } : {}),
  });
}

/** [CMD-44] The removed tints, as the edit's `clear`; none when every tint is left. */
export function clearOf(own: readonly OwnTint[], left: readonly OwnTint[]): RowEdit['clear'] {
  const kept = new Set(left.map((t) => t.id));
  const gone = own.filter((t) => !kept.has(t.id));
  if (!gone.length) return undefined;
  return {
    tags: gone.filter((t) => t.field === 'tags').map((t) => String(t.value)),
    fields: gone.filter((t) => t.field !== 'tags').map((t) => t.field),
  };
}

/**
 * [CMD-41] A part kept as text, with its words: it stays kept only while they're unchanged. `saved`: a word
 * of the saved title ([CMD-44]), not something the person chose to keep.
 */
export interface KeptPart {
  start: number;
  end: number;
  text: string;
  saved?: boolean;
}

/** [CMD-41] The kept parts after an edit from `before` to `after`: moved along with it, and dropped where their words changed (R-70). */
export function followKept(kept: readonly KeptPart[], before: string, after: string): KeptPart[] {
  let p = 0;
  while (p < before.length && p < after.length && before[p] === after[p]) p++;
  let s = 0;
  while (s < before.length - p && s < after.length - p && before[before.length - 1 - s] === after[after.length - 1 - s])
    s++;
  const delta = after.length - before.length;
  const word = (i: number) => /\S/.test(after[i] ?? '');
  return kept
    .map((l) => (l.start >= before.length - s ? { ...l, start: l.start + delta, end: l.end + delta } : l))
    .filter((l) => after.slice(l.start, l.end) === l.text && !word(l.start - 1) && !word(l.end));
}

/** [CMD-27] [CMD-36] The task the entry row's text makes, or null: none for empty text, nor for text that leaves nothing for a title (R-70). */
export function entryTaskOf(
  q: QuickEntry | null | undefined,
  text: string,
): { title: string; values: QuickValues } | null {
  if (!q || !text.trim()) return null;
  return q.title ? { title: q.title, values: q.values } : null;
}
