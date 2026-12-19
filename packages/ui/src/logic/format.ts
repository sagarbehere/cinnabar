// Presentation formats for rows and toasts (docs/spec/ui.md → Rows and chips). Pure functions.
import {
  addDays,
  dateParts,
  formatDayDate,
  formatFilter,
  formatShortDate,
  monthNameOf,
  shortWeekday,
  weekdayName,
  type ChipField,
  type DateField,
  type Filter,
  type SchemaContext,
  type SelectOption,
} from '@cinnabar/filter';
import {
  dueState,
  formatTime,
  formatValue,
  groupByWords,
  holdsOwn,
  needsRepairText,
  isOverdue,
  namesUnknownOption,
  localIsoDate,
  repeatShown,
  formatInstantTime,
  plural,
  progressOf,
  shownDate,
  type BelowChoice,
  type BuiltinChip,
  type DecodedTask,
  type GroupBy,
  type OwnValues,
  type Progress,
  type PropertyDef,
  type ShownDate,
  type TimeFormat,
  type Weekdays,
  currentZoneName,
} from '@cinnabar/core';
import type { IconName } from './icons';
import { NEAR_DAY_WORDS, nearDayWord } from './near-day';
import { zoneName } from './time-zones';

/** The locale the date picker's calendar names months and weekdays in, as these formats do. */
export const DATE_LOCALE = 'en-GB';

/** [UI-05] [UI-51] A date in a pane: "Today", else "Sat 3 Oct". */
export function formatPaneDate(date: string, today: string): string {
  const near = nearDayWord(date, today);
  return near === NEAR_DAY_WORDS.today ? near : formatDayDate(date, today);
}

/** [UI-98] R-390: a time of day as shown, in the time format: ui's one caller of core's `formatTime` (the lint rule's). */
export const formatTimeOfDay = (time: string, format: TimeFormat): string => formatTime(time, format);

/** [UI-106] D146: the morning time's choices, every quarter of an hour and the stored time when it is another, each shown in the time format. */
export function quarterHourChoices(current: string, format: TimeFormat): { value: string; label: string }[] {
  const quarters = Array.from(
    { length: 96 },
    (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`,
  );
  const times = quarters.includes(current) ? quarters : [...quarters, current].sort();
  return times.map((t) => ({ value: t, label: formatTime(t, format) }));
}

/** [UI-98] A date's text with its time in the time format, when it has one: "Fri 2 Oct 17:00". */
const withTime = (text: string, time: string | null | undefined, format: TimeFormat) =>
  time === null || time === undefined ? text : `${text} ${formatTime(time, format)}`;

/**
 * [PROP-27] [UI-98] A date property's value as its chip and the pane show it: the day it is on here (`2026-11-12`, as a date
 * is shown), then its time in the time format; null without one.
 */
function propertyDateText(
  task: Readonly<Record<string, unknown>>,
  key: string,
  timeZone: string,
  format: TimeFormat,
): string | null {
  const shown = shownDate(task, { property: key }, timeZone);
  return shown && dateValueText(shown.day, shown.time, format);
}

/** [PROP-27] A date property's date and time as shown everywhere (the chip, the panes, quick entry's summary): `2026-11-12 17:00`. */
export const dateValueText = (date: string, time: string | null | undefined, format: TimeFormat): string =>
  withTime(date, time, format);

/**
 * [UI-75] [PROP-27] A property's value on a task as its chip and the panes show it: a date property's by `propertyDateText`, any
 * other by the codec's chip form. Null when it holds none (a yes/no's no too).
 */
function propertyValueText(
  task: Readonly<Record<string, unknown>>,
  p: Pick<PropertyDef, 'key' | 'name' | 'type'> & { options?: readonly SelectOption[] },
  at: { timeZone: string; timeFormat: TimeFormat },
): string | null {
  return p.type === 'date'
    ? propertyDateText(task, p.key, at.timeZone, at.timeFormat)
    : formatValue(p, task[p.key], 'chip');
}

/**
 * [PROP-27] [UI-98] D149: a property's value as the panes show it: `propertyValueText`, and for a date property's fixed time set
 * at another wall clock the zone line under it, as a deadline's (`paneDate`); the chip keeps one line.
 */
export function propertyPaneValue(
  task: Readonly<Record<string, unknown>>,
  p: Pick<PropertyDef, 'key' | 'name' | 'type'> & { options?: readonly SelectOption[] },
  at: { timeZone: string; timeFormat: TimeFormat },
): { display: string | null; elsewhere?: string } {
  return p.type === 'date'
    ? propertyDatePaneValue(shownDate(task, { property: p.key }, at.timeZone), at.timeFormat)
    : { display: formatValue(p, task[p.key], 'chip') };
}

/** [PROP-27] [UI-98] D149: a date property's shown date (one task's, or a selection's shared one, [UI-51]) as the panes show it, with its zone line. */
export function propertyDatePaneValue(
  shown: ShownDate | null,
  format: TimeFormat,
): { display: string | null; elsewhere?: string } {
  if (!shown) return { display: null };
  const display = dateValueText(shown.day, shown.time, format);
  return shown.elsewhere ? { display, elsewhere: elsewhereText(shown.day, shown.elsewhere, format) } : { display };
}

/** [UI-98] R-390: a date with its time, when it has one, as typed dates are shown: "Fri 2 Oct 17:00". */
export const formatDayDateTime = (
  date: string,
  time: string | null | undefined,
  today: string,
  format: TimeFormat,
): string => withTime(formatDayDate(date, today), time, format);

/**
 * [UI-98] D108: the place of a zone, its current name's last part (`America/New_York` → "New York"; `Asia/Calcutta`, its
 * older name, → "Kolkata"), so one zone is one place whichever platform named it ([DATA-42]).
 */
export const zonePlace = (zone: string): string => {
  const current = currentZoneName(zone);
  return zoneName(current.split('/').pop() ?? current);
};

/** [UI-98] D108, D110, R-391: where a time was set, as every place names it: "in Kolkata". */
export const inZone = (zone: string): string => `in ${zonePlace(zone)}`;

/** A date as the panes show it ([UI-98]): its day as `formatPaneDate`, its time, and where it was set at another wall clock (D108). */
export interface PaneDate {
  /** The day it shows on (the do date's star and a deadline's red read it, `dateLook`). */
  day: string;
  text: string;
  /** D108: the zone line under it, where a fixed time was set showing another wall clock ("17:00 in Kolkata"). */
  elsewhere?: string;
}

/** [UI-98] D108: a date in a pane: "Today 09:30"; set elsewhere, its zone line "16:00 in London" ("Thu 23:30 in Los Angeles" on another day there). */
export function paneDate(shown: ShownDate, today: string, format: TimeFormat): PaneDate {
  const text = withTime(formatPaneDate(shown.day, today), shown.time, format);
  return shown.elsewhere
    ? { day: shown.day, text, elsewhere: elsewhereText(shown.day, shown.elsewhere, format) }
    : { day: shown.day, text };
}

/** [UI-98] D108: a pane's zone line: the time at the wall clock it was set at ("17:00 in Kolkata"), its weekday too when that is another day than `day`. */
function elsewhereText(day: string, e: NonNullable<ShownDate['elsewhere']>, format: TimeFormat): string {
  const there = e.day === day ? formatTime(e.time, format) : `${shortWeekday(e.day)} ${formatTime(e.time, format)}`;
  return `${there} ${inZone(e.zone)}`;
}

/** [UI-04] The list header's date: "Sunday, 27 September". */
export function formatHeaderDate(today: string): string {
  const d = dateParts(today);
  return `${weekdayName(today)}, ${d.day} ${monthNameOf(d.m)}`;
}

/** [UI-05] How long ago an instant (ISO) was, from now (ISO): "just now", "5m ago", "2h ago", "3d ago". */
export function formatAgo(instant: string, now: string): string {
  const mins = Math.max(0, Math.round((Date.parse(now) - Date.parse(instant)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

const withinNextSixDays = (date: string, today: string) => date >= today && date <= addDays(today, 6);

/** [UI-11] Deadline: absolute on the desktop ("Sat 3 Oct"); [UI-27] on the phone the weekday alone within the next 6 days ("Sat"), else "3 Oct". */
export const formatDeadline = (date: string, today: string, phone = false): string =>
  !phone
    ? formatDayDate(date, today)
    : withinNextSixDays(date, today)
      ? shortWeekday(date)
      : formatShortDate(date, today);

/** [VIEW-18] A date group's heading: "Sat 14 Nov", and "· Today", "· Tomorrow" or "· Yesterday" after it for those days (the owner, 2026-11-14). */
export function formatGroupDate(date: string, today: string): string {
  const word = nearDayWord(date, today);
  return word ? `${formatDayDate(date, today)} · ${word}` : formatDayDate(date, today);
}

/** [UI-12] [UI-08] A date's chip after its word ("Due", "Do"): relative within six days, otherwise a short date (D114). */
function formatRelative(word: string, date: string, today: string): string {
  const near = nearDayWord(date, today);
  if (near !== null && near !== NEAR_DAY_WORDS.yesterday) return `${word} ${near}`; // yesterday's is past: its date, as any other
  if (withinNextSixDays(date, today)) return `${word} ${shortWeekday(date)}`;
  return `${word} ${formatShortDate(date, today)}`;
}

/** [UI-12] Due: relative within six days, otherwise a short date. Whether it's overdue is core's `dueState`. */
export const formatDue = (date: string, today: string): string => formatRelative('Due', date, today);

/** [UI-66] A tag link's tooltip, on a row's chip and in the detail pane: "Show tasks tagged #work". */
export const tagLinkTitle = (tag: string): string => `Show tasks tagged #${tag}`;

type ChipKind = 'overdue' | 'open' | 'progress' | 'tag' | 'prop' | 'builtin' | 'do' | 'due' | 'deadline';
export interface Chip {
  kind: ChipKind;
  text: string;
  /** Visual tone: accent (tags), red (deadline, overdue), muted (an option removed on another device, [DATA-12]; a repeat that can't be read, [UI-103]), or plain. */
  tone: 'accent' | 'red' | 'muted' | 'plain';
  /** [UI-44] Inherited from an ancestor, shown muted. */
  inherited?: boolean;
  /** The full meaning, for the tooltip and screen readers (e.g. "19 open subtasks, at all levels"). */
  label?: string;
  /** [UI-10] A count chip's numbers, the open count's or progress's, from which its label is made (`countChipLabel`), per row in a group. */
  counts?: ChipCounts;
  /** [UI-66] A tag chip's tag, without the `#`: clicking the chip shows its tasks. */
  tag?: string;
  /** [PROP-13] ADR 190: a built-in field's chip is this icon alone, `label` its words ("Has notes"). */
  icon?: IconName;
  /** [UI-99] A due time today: red from this minute on (epoch ms, core's `dueState`), by the reactive minute ([UI-100]). */
  redFrom?: number;
}

/**
 * [UI-21] Which chips the view editor's preview gives as its line of text: the view's own chips that read as text (its
 * properties' values, its dates), not the notes icon nor the row's own (Overdue, the open count, tags). Every kind decided here.
 */
const IN_PREVIEW: Record<ChipKind, boolean> = {
  overdue: false,
  open: false,
  progress: false,
  tag: false,
  prop: true,
  builtin: false,
  do: true,
  due: true,
  deadline: true,
};
/** [UI-21] The preview's line of a row's chips: "P1 · Due Wed · Sat 3 Oct". */
export const previewChipLine = (chips: readonly Pick<Chip, 'kind' | 'text'>[]): string =>
  chips
    .filter((c) => IN_PREVIEW[c.kind])
    .map((c) => c.text)
    .join(' · ');

/** [UI-99] [UI-100] A chip's tone at `minute` (the clock's, epoch ms): red once a due time has passed, else its own. */
export const chipTone = (chip: Pick<Chip, 'tone' | 'redFrom'>, minute: number): Chip['tone'] =>
  chip.redFrom !== undefined && minute >= chip.redFrom ? 'red' : chip.tone;

/** What a chip needs of a property: core's definition, in part (R-07); or of a built-in field a row shows as a chip (ADR 190). */
export type ChipProperty =
  | (Pick<PropertyDef, 'key' | 'name' | 'type'> & { options?: readonly SelectOption[]; builtin?: undefined })
  | Pick<BuiltinChip, 'key' | 'name' | 'builtin'>;

/** [PROP-13] ADR 190: an icon chip, on a task whose field holds more than white space: its icon, "Has notes". */
function iconChip(icon: IconName, p: Pick<BuiltinChip, 'name'>, value: unknown): Chip | null {
  return typeof value === 'string' && value.trim()
    ? { kind: 'builtin', text: '', tone: 'plain', icon, label: `Has ${p.name.toLowerCase()}` }
    : null;
}

/** [UI-103] The ↻ chip, from the row (a done occurrence's `repeats` is no, yet it shows one): muted when the repeat can't be read. */
function repeatChip(task: ChipSource, workdays: Weekdays): Chip | null {
  const shown = repeatShown(task, workdays);
  return (
    shown && {
      kind: 'builtin',
      text: '',
      tone: shown.kind === 'unreadable' ? 'muted' : 'plain',
      icon: 'repeat',
      label: shown.label,
    }
  );
}

export interface RowChipOptions {
  today: string;
  /** [UI-98] [DATA-48] The viewer's zone (a fixed time's day and time) and the time format. */
  timeZone: string;
  timeFormat: TimeFormat;
  /** [DATA-62] What a repeat's `workday` names, in the ↻'s words. */
  workdays: Weekdays;
  chipProps: readonly ChipProperty[];
  /** [UI-44] The task's own values (core's `ownValues`): a value it doesn't hold is shown muted. Absent: none is. */
  own?: OwnValues | undefined;
  shownBelow?: number | undefined;
  /** [VIEW-22] What a parent's chip shows in this view: how many tasks below it are open, or its progress. */
  below: BelowChoice;
  /** [UI-27] The phone's arrangement: its deadline chip is shorter. */
  phone?: boolean | undefined;
}

/** [UI-05] [UI-11] How a date's value looks, in the panes and on the chips alike: the do date today has the star, a deadline is red (R-159). */
export const dateLook = (field: DateField, value: string, today: string): { star: boolean; red: boolean } => ({
  star: field === 'do_date' && value === today,
  red: field === 'deadline',
});

/** What a row's chips read: a decoded task (R-162), or any part of one. */
type ChipSource = Record<string, unknown> &
  Partial<Pick<DecodedTask, DateField | 'tags' | 'open_descendant_count' | 'done_descendant_count'>>;

/** [UI-08] D114: the do date's chip, worded as the due chip, its time as stored (it floats); never red, a past do date being the Overdue chip's. */
function doChip(task: ChipSource, o: RowChipOptions): Chip | null {
  const shown = shownDate(task, 'do_date', o.timeZone);
  if (!shown) return null;
  const text =
    shown.time !== null && shown.day === o.today
      ? `Do ${formatTime(shown.time, o.timeFormat)}`
      : withTime(formatRelative('Do', shown.day, o.today), shown.time, o.timeFormat);
  return { kind: 'do', text, tone: 'plain' };
}

/** [UI-11] [UI-27] The deadline chip, red, on the local day of a fixed time ([DATA-48]). */
function deadlineChip(task: ChipSource, o: RowChipOptions): Chip | null {
  const deadline = shownDate(task, 'deadline', o.timeZone);
  if (!deadline) return null;
  const text = withTime(formatDeadline(deadline.day, o.today, o.phone), deadline.time, o.timeFormat);
  return { kind: 'deadline', text, tone: dateLook('deadline', deadline.day, o.today).red ? 'red' : 'plain' };
}

/** [PROP-13] ADR 190, ADR 201: how each built-in field's chip is drawn (its type holds every chip-able field to one). */
const BUILTIN_CHIPS: Record<
  ChipField,
  (task: ChipSource, p: Pick<BuiltinChip, 'name'>, o: RowChipOptions) => Chip | null
> = {
  notes: (task, p) => iconChip('notes', p, task.notes),
  repeats: (task, _, o) => repeatChip(task, o.workdays),
  do_date: (task, _, o) => doChip(task, o),
  due_date: (task, _, o) => dueChip(task, o),
  deadline: (task, _, o) => deadlineChip(task, o),
};

/** [PROP-14] One of the view's chips on a row: a built-in field's (ADR 190, ADR 201), or a property's value ([UI-75]); none when it holds nothing. */
function viewChip(
  task: ChipSource,
  p: ChipProperty,
  o: RowChipOptions,
  inherited: (field: string) => Pick<Chip, 'inherited'>,
): Chip | null {
  if (p.builtin) {
    const chip = BUILTIN_CHIPS[p.key](task, p, o);
    return chip && p.builtin === 'date' ? { ...chip, ...inherited(p.key) } : chip;
  }
  const text = propertyValueText(task, p, o);
  return text
    ? { kind: 'prop', text, tone: namesUnknownOption(p, task[p.key]) ? 'muted' : 'plain', ...inherited(p.key) }
    : null;
}

/** [UI-12] [UI-99] The due chip, on the local day of a fixed time ([DATA-48]); a due time today turns red at the minute after it. */
function dueChip(task: ChipSource, o: RowChipOptions): Chip | null {
  const due = shownDate(task, 'due_date', o.timeZone);
  if (!due) return null;
  // [UI-12] [UI-98] today's time stands for "Today": "Due 09:30"
  const text =
    due.time !== null && due.day === o.today
      ? `Due ${formatTime(due.time, o.timeFormat)}`
      : withTime(formatDue(due.day, o.today), due.time, o.timeFormat);
  const late = dueState(due, { today: o.today, at: task.due_at });
  const redFrom = late.state === 'today' && late.overdueFrom !== undefined ? { redFrom: late.overdueFrom } : {};
  return { kind: 'due', text, tone: late.state === 'overdue' ? 'red' : 'plain', ...redFrom };
}

/**
 * [UI-10] A parent's count chip's numbers, by its kind: all open below it and how many of them the view draws; for
 * progress (ADR 262), core's `progressOf` too (the done ones of all that count).
 */
export type ChipCounts =
  | { kind: 'open'; open: number; shown?: number | undefined }
  | { kind: 'progress'; open: number; progress: Progress; shown?: number | undefined };

/**
 * [UI-10] A count chip's tooltip and screen-reader label. The open count's: "12 open subtasks, at all levels"; progress's:
 * "4 of 9 done, at all levels". Then how many open ones the view draws when fewer ("· 10 in this view", progress's
 * "· 3 open in this view"), then how many the row's group draws when given (`inGroup`, core's, kept only when fewer than
 * the view's: "· 1 in this group", "· none open in this group"; ADR 212's amendment, point 9).
 */
export function countChipLabel(c: ChipCounts, inGroup?: number): string {
  const count = (n: number) => (n === 0 ? 'none' : String(n)); // ADR 229 decision 6: "· none in this group"
  const open = c.kind === 'progress' ? ' open' : '';
  const shown = c.shown !== undefined && c.shown < c.open ? ` · ${count(c.shown)}${open} in this view` : '';
  const group = inGroup === undefined ? '' : ` · ${count(inGroup)}${open} in this group`;
  const head =
    c.kind === 'progress'
      ? `${c.progress.done} of ${c.progress.total} done`
      : plural(c.open, 'open subtask', 'open subtasks');
  return `${head}, at all levels${shown}${group}`;
}

/** [UI-10] ADR 262: how much of a progress chip's bar is filled, the share done as a whole percentage ("44%"). */
export const progressShare = ({ done, total }: Progress): string =>
  `${total === 0 ? 0 : Math.round((100 * done) / total)}%`;

/** [UI-10] A parent's count chip, as the view chooses ([VIEW-22]); none when no task below counts. */
function countChip(task: ChipSource, o: RowChipOptions): Chip | null {
  const open = task.open_descendant_count ?? 0;
  const counts: ChipCounts =
    o.below === 'progress'
      ? { kind: 'progress', open, progress: progressOf(task), shown: o.shownBelow }
      : { kind: 'open', open, shown: o.shownBelow };
  if (counts.kind === 'open' ? open === 0 : counts.progress.total === 0) return null;
  const text = counts.kind === 'progress' ? `${counts.progress.done}/${counts.progress.total}` : String(open);
  return { kind: counts.kind, text, tone: 'plain', counts, label: countChipLabel(counts) };
}

/** [UI-56] [UI-08] The chip kinds that stay at the end of a title's line in a narrow list: the first two of [UI-08]'s order, a parent's count either way. */
const TITLE_LINE: ReadonlySet<Chip['kind']> = new Set(['overdue', 'open', 'progress']);

/**
 * [UI-56] A row's chips split for a narrow list (ADR 237 decision 9): overdue and the open subtasks' count stay on the
 * title's line, the rest wrap under it. Each part keeps [UI-08]'s order, and the two read in it one after the other.
 */
export function titleLineChips(chips: readonly Chip[]): { lead: Chip[]; rest: Chip[] } {
  return { lead: chips.filter((c) => TITLE_LINE.has(c.kind)), rest: chips.filter((c) => !TITLE_LINE.has(c.kind)) };
}

/** The chips of one row, in spec order ([UI-08]–[UI-12], [VIEW-10]): the dates are the view's chips' (ADR 201). */
export function rowChips(task: ChipSource, o: RowChipOptions): Chip[] {
  const chips: Chip[] = [];
  if (isOverdue(task, o.today)) chips.push({ kind: 'overdue', text: 'Overdue', tone: 'red' });

  // [UI-10] The tasks below this one, at every level: how many are open, or its progress ([VIEW-22]).
  const count = countChip(task, o);
  if (count) chips.push(count);

  for (const tag of task.tags ?? [])
    chips.push({ kind: 'tag', text: `#${tag}`, tone: 'accent', tag, label: tagLinkTitle(tag) }); // [UI-09] [UI-66]

  // [UI-44] A value the task inherits (it has none of its own) is shown muted.
  const inherited = (field: string) => (o.own && !holdsOwn(o.own, field) ? { inherited: true } : {});
  chips.push(...o.chipProps.flatMap((p) => viewChip(task, p, o, inherited) ?? [])); // the dates among them (ADR 201)
  return chips;
}

/** [DATA-12] [UI-86] Why a value is muted: an option removed on another device (a chip's tooltip; the task's screen, as text). */
export const REMOVED_OPTION_TEXT = 'An option removed on another device';

/** A chip's tooltip: why it is muted ([UI-44] inherited, [DATA-12] an option removed elsewhere), or none. */
export function chipTitle(chip: Pick<Chip, 'tone' | 'inherited'>): string | undefined {
  if (chip.inherited) return 'Inherited from a parent task';
  return chip.tone === 'muted' ? REMOVED_OPTION_TEXT : undefined;
}

/** [PROP-18] A view's summary: its problem when it needs repair (ADR 098), else its filter and grouping. */
export function viewSummary(
  problem: string | undefined,
  filter: Filter,
  schema: SchemaContext,
  groupBy: GroupBy,
): string {
  return problem === undefined ? filterSummary(filter, schema, groupBy) : needsRepairText(problem);
}

/** [VIEW-04] The pill's filter part: the filter's text with " · " separators (ADR 119: token by token), or "all tasks". */
export const filterText = (filter: Filter, schema: SchemaContext): string =>
  formatFilter(filter, schema, { symbols: true }) || 'all tasks';

/** [VIEW-04] The filter summary: the filter's text, then the grouping ("· by priority", core's `groupByWords`). */
export function filterSummary(filter: Filter, schema: SchemaContext, groupBy: GroupBy): string {
  const group = groupByWords(groupBy, schema);
  return filterText(filter, schema) + (group === null ? '' : ` · ${group}`);
}

/**
 * [UI-76] A sync status's time (ADR 194 decision 4), in the clock's zone: "09:14" today, "Tue 09:14" within the last six
 * days, "28 Oct 09:14" before that (and a day ahead of today, which a clock set back makes), with the year when not this one.
 */
export function formatStatusTime(ms: number, today: string, timeZone: string, format: TimeFormat): string {
  const iso = new Date(ms).toISOString();
  const [date, time] = [localIsoDate(iso, timeZone), formatInstantTime(iso, timeZone, format)]; // B-125: [UI-98]
  if (date === today) return time;
  return date < today && date >= addDays(today, -6)
    ? `${shortWeekday(date)} ${time}`
    : `${formatShortDate(date, today)} ${time}`;
}

/**
 * [UI-63] When a task went to the Trash, in the clock's zone: "Today 14:05" or "Mon 28 Sep"; nothing for a row synced without
 * a time or with one that isn't (core reads it as null: lesson 6), until the lifecycle repair gives it one (R-219).
 */
export function formatDeletedAt(iso: string | null, today: string, timeZone: string, format: TimeFormat): string {
  if (iso === null) return ''; // core's `listTrash` gives null for one that isn't an instant ([DATA-43], R-479)
  const date = localIsoDate(iso, timeZone);
  const near = nearDayWord(date, today);
  return near === NEAR_DAY_WORDS.today
    ? `${near} ${formatInstantTime(iso, timeZone, format)}`
    : formatDayDate(date, today); // B-125: [UI-98]
}
