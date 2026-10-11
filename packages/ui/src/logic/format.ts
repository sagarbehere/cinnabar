// Presentation formats for rows and toasts (docs/spec/ui.md → Rows and chips). Pure functions.
import { addDays, builtinName, formatFilter, type Filter, type SchemaContext } from '@cinnabar/filter';
import { plural } from '@cinnabar/core';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parts = (d: string) => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const weekday = (new Date(Date.UTC(y, m - 1, day)).getUTCDay() + 6) % 7;
  return { y, m, day, weekday };
};

/** "Sat 3 Oct", with the year when it isn't the current one. */
export function formatDayDate(date: string, today: string): string {
  const d = parts(date);
  const base = `${DAYS[d.weekday]} ${d.day} ${MONTHS[d.m - 1]}`;
  return d.y === parts(today).y ? base : `${base} ${d.y}`;
}

/** "3 Oct", with the year when it isn't the current one. */
function formatShortDate(date: string, today: string): string {
  const d = parts(date);
  const base = `${d.day} ${MONTHS[d.m - 1]}`;
  return d.y === parts(today).y ? base : `${base} ${d.y}`;
}

const withinNextSixDays = (date: string, today: string) => date >= today && date <= addDays(today, 6);

/** [UI-13] "15m", "1h", "1h 30m". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** [UI-11] Deadline: always absolute on desktop; on phone the weekday only within six days ([UI-27]). */
export function formatDeadline(date: string, today: string, device: 'desktop' | 'phone' = 'desktop'): string {
  if (device === 'phone') return withinNextSixDays(date, today) ? (DAYS[parts(date).weekday] as string) : formatShortDate(date, today);
  return formatDayDate(date, today);
}

/** [UI-12] Due: relative within six days, otherwise a short date; overdue is flagged. */
export function formatDue(date: string, today: string): { text: string; overdue: boolean } {
  if (date === today) return { text: 'Due Today', overdue: false };
  if (date === addDays(today, 1)) return { text: 'Due Tomorrow', overdue: false };
  if (withinNextSixDays(date, today)) return { text: `Due ${DAYS[parts(date).weekday]}`, overdue: false };
  return { text: `Due ${formatShortDate(date, today)}`, overdue: date < today };
}

export type ChipKind = 'overdue' | 'open' | 'tag' | 'prop' | 'due' | 'deadline';
export interface Chip {
  kind: ChipKind;
  text: string;
  /** Visual tone: accent (tags), red (deadline, overdue), or plain. */
  tone: 'accent' | 'red' | 'plain';
  /** [UI-44] Inherited from an ancestor, shown muted. */
  inherited?: boolean;
  /** The full meaning, for the tooltip and screen readers (e.g. "19 open subtasks, at all levels"). */
  label?: string;
  /** [UI-66] A tag chip's tag, without the `#`: clicking the chip shows its tasks. */
  tag?: string;
}

export interface ChipProperty {
  key: string;
  type: string;
  options?: readonly { id: string; label: string }[];
}

/** The chips of one row, in spec order ([UI-08]–[UI-12], [VIEW-10]). */
export function rowChips(task: Record<string, unknown>, o: { today: string; chipProps: readonly ChipProperty[]; shownBelow?: number | undefined }): Chip[] {
  const chips: Chip[] = [];
  const status = task.status;
  const doDate = task.do_date as string | null | undefined;
  if (status === 'open' && doDate && doDate < o.today) chips.push({ kind: 'overdue', text: 'Overdue', tone: 'red' });

  // [UI-10] Open tasks below this one, at every level; nothing when none are open.
  const open = Number(task.open_descendant_count ?? 0);
  // When the view shows fewer of them (the rest don't match its filter), the label says how many it shows.
  const shown = o.shownBelow !== undefined && o.shownBelow < open ? ` · ${o.shownBelow} in this view` : '';
  if (open > 0) chips.push({ kind: 'open', text: String(open), tone: 'plain', label: `${plural(open, 'open subtask', 'open subtasks')}, at all levels${shown}` });

  for (const tag of (task.tags as string[] | undefined) ?? []) chips.push({ kind: 'tag', text: `#${tag}`, tone: 'accent', tag }); // [UI-09]

  // [UI-44] A value the task inherits (it has none of its own) is shown muted.
  const inherited = (field: string) => `${field}__own` in task && task[`${field}__own`] == null ? { inherited: true } : {};
  for (const p of o.chipProps) {
    const text = propertyText(p, task[p.key]);
    if (text) chips.push({ kind: 'prop', text, tone: 'plain', ...inherited(p.key) });
  }
  const due = task.due_date as string | null | undefined;
  if (due) {
    const d = formatDue(due, o.today);
    chips.push({ kind: 'due', text: d.text, tone: d.overdue ? 'red' : 'plain', ...inherited('due_date') });
  }
  const deadline = task.deadline as string | null | undefined;
  if (deadline) chips.push({ kind: 'deadline', text: formatDeadline(deadline, o.today), tone: 'red', ...inherited('deadline') });
  return chips;
}

/** A property value as chip text, or null when empty. */
export function propertyText(p: ChipProperty, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const label = (id: unknown) => p.options?.find((o) => o.id === id)?.label ?? String(id);
  switch (p.type) {
    case 'duration':
      return formatDuration(Number(value));
    case 'select':
      return label(value);
    case 'multi_select':
      return (value as unknown[]).length ? (value as unknown[]).map(label).join(', ') : null;
    case 'boolean':
      return value ? p.key : null;
    default:
      return String(value);
  }
}

/** [VIEW-04] The filter summary pill: the filter's text with " · " separators and the grouping. */
export function filterSummary(filter: Filter, schema: SchemaContext, groupBy: { by: 'root' } | { by: 'field'; field: string } | null): string {
  const text = formatFilter(filter, schema) || 'all tasks';
  const pretty = text.replace(/ & /g, ' · ').replace(/ <= /g, ' ≤ ').replace(/ >= /g, ' ≥ ').replace(/ != /g, ' ≠ ');
  const group = groupBy === null ? '' : groupBy.by === 'root' ? ' · by top-level task' : ` · by ${builtinName(groupBy.field).toLowerCase()}`;
  return pretty + group;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** [UI-63] When a task went to the Trash, in local time: "Today 14:05", "Mon 28 Sep", or "Deleted earlier". */
export function formatDeletedAt(iso: string | null, today: string): string {
  if (!iso) return 'Deleted earlier';
  const d = new Date(iso);
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return date === today ? `Today ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : formatDayDate(date, today);
}
