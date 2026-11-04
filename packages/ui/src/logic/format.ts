// Presentation formats for rows and toasts (docs/spec/ui.md → Rows and chips). Pure functions.
import { addDays, formatFilter, shortWeekday, weekday, WEEKDAY_NAMES, type ChipField, type DateField, type Filter, type SchemaContext, type SelectOption } from '@cinnabar/filter';
import { dueState, formatValue, groupLabel, holdsOwn, needsRepairText, isOverdue, namesUnknownOption, localIsoDate, localTimeOfDay, plural, type BuiltinChip, type DecodedTask, type GroupBy, type OwnValues, type PropertyDef } from '@cinnabar/core';
import type { IconName } from './icons';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));
/** The locale the date picker's calendar names months and weekdays in, as these formats do. */
export const DATE_LOCALE = 'en-GB';

const parts = (d: string) => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return { y, m, day, weekday: weekday(d) - 1 }; // 0 = Monday, for WEEKDAY_NAMES
};

/** "Sat 3 Oct", with the year when it isn't the current one. */
export function formatDayDate(date: string, today: string): string {
  const d = parts(date);
  const base = `${shortWeekday(date)} ${d.day} ${MONTHS[d.m - 1]}`;
  return d.y === parts(today).y ? base : `${base} ${d.y}`;
}

/** "3 Oct", with the year when it isn't the current one. */
export function formatShortDate(date: string, today: string): string {
  const d = parts(date);
  const base = `${d.day} ${MONTHS[d.m - 1]}`;
  return d.y === parts(today).y ? base : `${base} ${d.y}`;
}

/** [UI-05] [UI-51] A date in a pane: "Today", else "Sat 3 Oct". */
export const formatPaneDate = (date: string, today: string): string => (date === today ? 'Today' : formatDayDate(date, today));

/** [UI-04] The list header's date: "Sunday, 27 September". */
export function formatHeaderDate(today: string): string {
  const d = parts(today);
  return `${WEEKDAY_NAMES[d.weekday]}, ${d.day} ${MONTH_NAMES[d.m - 1]}`;
}

const msOf = (t: string | number) => (typeof t === 'number' ? t : Date.parse(t));

/** [UI-05] How long ago an instant was (ISO, or ms), from now: "just now", "5m ago", "2h ago", "3d ago". */
export function formatAgo(instant: string | number, now: string | number): string {
  const mins = Math.max(0, Math.round((msOf(now) - msOf(instant)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  return mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
}

const withinNextSixDays = (date: string, today: string) => date >= today && date <= addDays(today, 6);

/** [UI-11] Deadline: absolute on the desktop ("Sat 3 Oct"); [UI-27] on the phone the weekday alone within the next 6 days ("Sat"), else "3 Oct". */
export const formatDeadline = (date: string, today: string, phone = false): string =>
  !phone ? formatDayDate(date, today) : withinNextSixDays(date, today) ? shortWeekday(date) : formatShortDate(date, today);

/** [UI-12] Due: relative within six days, otherwise a short date. Whether it's overdue is core's `dueState`. */
export function formatDue(date: string, today: string): string {
  if (date === today) return 'Due Today';
  if (date === addDays(today, 1)) return 'Due Tomorrow';
  if (withinNextSixDays(date, today)) return `Due ${shortWeekday(date)}`;
  return `Due ${formatShortDate(date, today)}`;
}

/** [UI-66] A tag link's tooltip, on a row's chip and in the detail pane: "Show tasks tagged #work". */
export const tagLinkTitle = (tag: string): string => `Show tasks tagged #${tag}`;

type ChipKind = 'overdue' | 'open' | 'tag' | 'prop' | 'builtin' | 'due' | 'deadline';
export interface Chip {
  kind: ChipKind;
  text: string;
  /** Visual tone: accent (tags), red (deadline, overdue), muted (an option removed on another device, [DATA-12]), or plain. */
  tone: 'accent' | 'red' | 'muted' | 'plain';
  /** [UI-44] Inherited from an ancestor, shown muted. */
  inherited?: boolean;
  /** The full meaning, for the tooltip and screen readers (e.g. "19 open subtasks, at all levels"). */
  label?: string;
  /** [UI-66] A tag chip's tag, without the `#`: clicking the chip shows its tasks. */
  tag?: string;
  /** [PROP-13] ADR 190: a built-in field's chip is this icon alone, `label` its words ("Has notes"). */
  icon?: IconName;
}

/** What a chip needs of a property: core's definition, in part (R-07); or of a built-in field a row shows as a chip (ADR 190). */
export type ChipProperty = (Pick<PropertyDef, 'key' | 'name' | 'type'> & { options?: readonly SelectOption[]; builtin?: undefined }) | Pick<BuiltinChip, 'key' | 'name' | 'builtin'>;

/** [PROP-13] ADR 190: the icon each built-in field's chip is drawn as (its type holds every chip-able field to one). */
const BUILTIN_CHIP_ICONS: Record<ChipField, IconName> = { notes: 'notes' };

/** [PROP-13] ADR 190: a built-in field's chip, on a task whose field holds more than white space: its icon, "Has notes". */
function builtinChip(p: Pick<BuiltinChip, 'key' | 'name'>, value: unknown): Chip | null {
  return typeof value === 'string' && value.trim() ? { kind: 'builtin', text: '', tone: 'plain', icon: BUILTIN_CHIP_ICONS[p.key], label: `Has ${p.name.toLowerCase()}` } : null;
}

export interface RowChipOptions {
  today: string;
  chipProps: readonly ChipProperty[];
  /** [UI-44] The task's own values (core's `ownValues`): a value it doesn't hold is shown muted. Absent: none is. */
  own?: OwnValues | undefined;
  shownBelow?: number | undefined;
  /** [UI-27] The phone's arrangement: its deadline chip is shorter. */
  phone?: boolean | undefined;
}

/** [UI-05] [UI-11] How a date's value looks, in the panes and on the chips alike: the do date today has the star, a deadline is red (R-159). */
export const dateLook = (field: DateField, value: string, today: string): { star: boolean; red: boolean } => ({ star: field === 'do_date' && value === today, red: field === 'deadline' });

/** What a row's chips read: a decoded task (R-162), or any part of one. */
type ChipSource = Record<string, unknown> & Partial<Pick<DecodedTask, DateField | 'tags' | 'open_descendant_count'>>;

/** [PROP-14] One of the view's chips on a row: a built-in field's icon (ADR 190), or a property's value ([UI-75]); none when it holds nothing. */
function viewChip(task: ChipSource, p: ChipProperty, inherited: (field: string) => Pick<Chip, 'inherited'>): Chip | null {
  if (p.builtin) return builtinChip(p, task[p.key]);
  const text = formatValue(p, task[p.key], 'chip');
  return text ? { kind: 'prop', text, tone: namesUnknownOption(p, task[p.key]) ? 'muted' : 'plain', ...inherited(p.key) } : null;
}

/** The chips of one row, in spec order ([UI-08]–[UI-12], [VIEW-10]). */
export function rowChips(task: ChipSource, o: RowChipOptions): Chip[] {
  const chips: Chip[] = [];
  if (isOverdue(task, o.today)) chips.push({ kind: 'overdue', text: 'Overdue', tone: 'red' });

  // [UI-10] Open tasks below this one, at every level; nothing when none are open.
  const open = task.open_descendant_count ?? 0;
  // When the view shows fewer of them (the rest don't match its filter), the label says how many it shows.
  const shown = o.shownBelow !== undefined && o.shownBelow < open ? ` · ${o.shownBelow} in this view` : '';
  if (open > 0) chips.push({ kind: 'open', text: String(open), tone: 'plain', label: `${plural(open, 'open subtask', 'open subtasks')}, at all levels${shown}` });

  for (const tag of task.tags ?? []) chips.push({ kind: 'tag', text: `#${tag}`, tone: 'accent', tag, label: tagLinkTitle(tag) }); // [UI-09] [UI-66]

  // [UI-44] A value the task inherits (it has none of its own) is shown muted.
  const inherited = (field: string) => (o.own && !holdsOwn(o.own, field) ? { inherited: true } : {});
  chips.push(...o.chipProps.flatMap((p) => viewChip(task, p, inherited) ?? []));
  const due = task.due_date;
  if (due) {
    chips.push({ kind: 'due', text: formatDue(due, o.today), tone: dueState(due, o.today) === 'overdue' ? 'red' : 'plain', ...inherited('due_date') });
  }
  const deadline = task.deadline;
  if (deadline) chips.push({ kind: 'deadline', text: formatDeadline(deadline, o.today, o.phone), tone: dateLook('deadline', deadline, o.today).red ? 'red' : 'plain', ...inherited('deadline') });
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
export function viewSummary(problem: string | undefined, filter: Filter, schema: SchemaContext, groupBy: GroupBy): string {
  return problem === undefined ? filterSummary(filter, schema, groupBy) : needsRepairText(problem);
}

/** [VIEW-04] The filter summary pill: the filter's text with " · " separators and the grouping. */
export function filterSummary(filter: Filter, schema: SchemaContext, groupBy: GroupBy): string {
  const pretty = formatFilter(filter, schema, { symbols: true }) || 'all tasks'; // ADR 119: token by token
  const group = groupBy === null ? '' : ` · by ${groupLabel(groupBy).toLowerCase()}`;
  return pretty + group;
}

/**
 * [UI-76] A sync status's time (ADR 194 decision 4), in the clock's zone: "09:14" today, "Tue 09:14" within the last six
 * days, "28 Oct 09:14" before that (and a day ahead of today, which a clock set back makes), with the year when not this one.
 */
export function formatStatusTime(ms: number, today: string, timeZone: string): string {
  const iso = new Date(ms).toISOString();
  const [date, time] = [localIsoDate(iso, timeZone), localTimeOfDay(iso, timeZone)];
  if (date === today) return time;
  return date < today && date >= addDays(today, -6) ? `${shortWeekday(date)} ${time}` : `${formatShortDate(date, today)} ${time}`;
}

/**
 * [UI-63] When a task went to the Trash, in the clock's zone: "Today 14:05" or "Mon 28 Sep"; nothing for a row synced without
 * a time or with one that isn't (lesson 6), until the lifecycle repair gives it one (R-219).
 */
export function formatDeletedAt(iso: string | null, today: string, timeZone: string): string {
  if (iso === null || Number.isNaN(Date.parse(iso))) return '';
  const date = localIsoDate(iso, timeZone);
  return date === today ? `Today ${localTimeOfDay(iso, timeZone)}` : formatDayDate(date, today);
}
