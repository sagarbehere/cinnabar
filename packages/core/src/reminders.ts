// [UI-105] [UI-108] The planner (ADR 200 decisions 43 and 46): which reminders the next 7 days hold, and what each says.
// Core's, so the Mac's scheduler and the phone plan alike; the scheduler only hands them to the OS. The agent never
// reminds: each device plans again when its change arrives (ADR 250 decision 25).
import { APP_DISPLAY_NAME } from './app-info';
import {
  addDays,
  DATE_FIELD_OF_WORD,
  DATE_WORDS,
  formatDayDate,
  isDateWord,
  followerOf,
  isIsoDate,
  ordinal,
  ownColumn,
  type DateWord,
  type IsoDate,
  type TaskKind,
} from '@cinnabar/filter';
import {
  DAY_MS,
  formatInstantTime,
  instantMs,
  localIsoDate,
  minuteStart,
  zonedInstant,
  type TimeFormat,
} from './clock';
import type { CoreContext } from './context';
import { taskIs } from './lifecycle';
import { localValue } from './local-value';
import { listText, plural, sentence } from './plural';
import { decodedTasksOf, textOrNull, type DecodedTask, type Schema } from './query';
import { stillRepeats } from './recurrence';
import { parsedJson } from './json';
import { builtinViewId, doneCopyId } from './ids';
import { NOT_LIVE_WORDS, readTaskWhere, type NotLive } from './task-as-read';
import { matchingIds } from './into-view';
import { findView, listNeedsRepair } from './views';
import { statusIs } from './status';
import { doneWord, KIND_WORDS } from './commands/task-words';
import { todayMornings, type Morning, type Mornings, type TodayProblem, type TodayTask } from './morning-summary';
import type { NativeOs } from './native-os';

/** [UI-106] *Show notifications*: kept on this device only, off until turned on there; a device's own, which a join carries (ADR 140). */
export const NOTIFY = localValue<boolean>('notify', 'device', (v) => (typeof v === 'boolean' ? v : undefined));

/**
 * [UI-108] D147: which reminder each number the OS holds is (its `reminderKey`), kept on this device beside the OS's own list,
 * whose entries carry no data of ours; a device's own, as the OS's list is (a join carries it). Read as none when not a map
 * of numbers to text.
 */
export const REMINDER_KEYS = localValue<Record<string, string>>('reminderKeys', 'device', (v) =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.entries(v).every(([id, key]) => /^[1-9]\d*$/.test(id) && typeof key === 'string')
    ? (v as Record<string, string>)
    : undefined,
);

/** [UI-108] The highest number the OS takes for a notification (the plugin's ids are 32-bit signed integers); the count goes on from 1 after it. */
export const REMINDER_ID_MAX = 2_147_483_647;

const isReminderNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= REMINDER_ID_MAX;

/**
 * [UI-108] The next number this device hands the OS, kept so no number is handed out twice (the OS replaces a shown
 * notification by a new one under its number); a device's own, as the numbers are. Read as none when not a number it takes.
 */
export const REMINDER_NEXT = localValue<number>('reminderNext', 'device', (v) => (isReminderNumber(v) ? v : undefined));

/** [UI-108] The number after `n`, from 1 again after `REMINDER_ID_MAX`. */
const afterNumber = (n: number): number => (n >= REMINDER_ID_MAX ? 1 : n + 1);

/**
 * [UI-108] Where the count starts when this device keeps none (before it was kept, or its value unreadable): past
 * every number it kept a key for, which covers the reminders the OS may still be showing.
 */
export const firstReminderNumber = (kept: Readonly<Record<string, string>>): number =>
  afterNumber(Math.max(0, ...Object.keys(kept).map(Number).filter(isReminderNumber)));

/** [UI-108] The most reminders planned at once: under the 64 pending Apple allows an app (decision 46; the spike kept 70). */
export const PLANNED_AT_MOST = 60;

/** [UI-106] Settings → Notifications' sentences in a native app, naming the OS that keeps the titles and holds the setting. */
export const notifyWords = (os: NativeOs) => ({
  line: `Each device with notifications on reminds you. Reminders show the task’s title, which ${os} keeps outside ${APP_DISPLAY_NAME}’s encryption.`,
  refused: `${os} has notifications off for ${APP_DISPLAY_NAME}`,
});

/** [UI-106] [UI-107] Settings → Notifications' sentences on every device, each reporting a state of this device or its plan. */
export const NOTIFY_WORDS = {
  full: `Up to ${PLANNED_AT_MOST} reminders are planned at a time; the rest follow as these pass.`,
  // [UI-107] OQ-29 (the owner): no platform named, so a new native app changes nothing; an installed web app is still the web version.
  browser: `This is ${APP_DISPLAY_NAME}’s web version. It doesn’t show reminders, even when installed or added to your Home Screen. ${APP_DISPLAY_NAME}’s downloadable apps do.`,
} as const;

/** What the OS says of this app's notifications: allowed, refused (in its settings), or not asked yet. */
export type NotifyPermission = 'granted' | 'denied' | 'prompt';
/** [UI-106] What Settings → Notifications shows and the planner obeys (R-456, D148). */
export type NotifyState = 'on' | 'off' | 'refused';

/**
 * [UI-106] [UI-108] Notifications on this device, from the switch kept here and the OS's answer (`null` not read yet):
 * refused by the OS whatever the switch says; on only when also allowed; on with no answer from the OS (it forgot one: a
 * reset, a new signature) reads as off, so a tap asks again (D148).
 */
export function notifyState(on: boolean, permission: NotifyPermission | null): NotifyState {
  if (permission === 'denied') return 'refused';
  return on && permission === 'granted' ? 'on' : 'off';
}

/**
 * [UI-106] Whether Settings draws *Show notifications* on: the choice kept on this device, while the OS refuses too
 * and before its answer is read (`null`) (the owner, 2026-11-18); when the OS says it has no answer (it forgot one:
 * `prompt`) it reads off, so a tap asks again (D148).
 */
export const notifySwitchOn = (on: boolean, permission: NotifyPermission | null): boolean =>
  on && permission !== 'prompt';
/**
 * [UI-108] How soon after the plan's now a new reminder may fall and still be handed over (R-462): the OS refuses one
 * already past, and the scheduler's calls (the list, withdrawals, one per reminder) take time after the plan is made.
 * One the OS already holds stays planned until its time (review F1 of 5123375).
 */
export const SCHEDULE_LEAD_MS = 5_000;
/** [UI-108] How far ahead the planner looks, in days; a morning summary for each of them at most. */
export const PLANNED_DAYS = 7;
/** [UI-105] How many tasks the morning summary names before "and N more". */
const SUMMARY_NAMES = 3;

/** [UI-105] A time a task reminds at, in the order a reminder's words name them: a date's word, the catalogue's (R-460). */
const REMINDER_KINDS = DATE_WORDS;
type ReminderKind = DateWord;

/** A date of a task's own as the planner reads it: the date, and its instant when it has a time (a floating do time's made in the device's zone). */
interface OwnDate {
  date: IsoDate;
  at: string | null;
}
/** [UI-105] An open task, not in Someday, with its own dates (never inherited ones, [DATA-31]). */
export interface ReminderTask {
  id: string;
  title: string;
  dates: Partial<Record<ReminderKind, OwnDate>>;
  /** [UI-110] For a task that repeats, its occurrence: its anchor's date, which names that occurrence's done copy ([DATA-57]). */
  occurrence: IsoDate | null;
}

/**
 * [UI-110] What a click on a reminder opens: its task (with the kinds and instant it reminded of), Today (the summary,
 * ADR 239 decision 3: its `taskId` null, a task id only in a plan made before, read and not used), or, for Today's notice
 * ([UI-105]), what Today's state is when clicked (ADR 225).
 */
export type ReminderOpens =
  | { kind: 'task'; taskId: string; kinds: readonly ReminderKind[]; occurrence: IsoDate | null }
  | { kind: 'today'; taskId: string | null }
  | { kind: 'todayProblem'; taskId?: undefined };

/** [UI-108] [UI-113] A morning's reminder: a summary or Today's notice in its place (ADR 225). */
export const isMorning = (r: Reminder): boolean => r.opens.kind !== 'task';

/** [UI-105] One notification as planned: when (an instant), its title and body, and what a click opens. */
export interface Reminder {
  at: string;
  title: string;
  body: string;
  opens: ReminderOpens;
}

/** [UI-108] The reminders planned, by time, and whether timed ones were left out to keep within `PLANNED_AT_MOST`. */
export interface ReminderPlan {
  reminders: Reminder[];
  full: boolean;
  /** [UI-113] ADR 225: this device's *Morning summary* switch was off, so no morning was planned. */
  morningOff: boolean;
  /** The plan's now, from which `reminderChanges` hands over only what is far enough ahead (`SCHEDULE_LEAD_MS`). */
  now: string;
}

/** What the planner reads of the moment and the device: now (an instant), the device's zone, the morning time and the time format. */
export interface PlanMoment {
  now: string;
  timeZone: string;
  morning: string;
  format: TimeFormat;
}

/** [UI-105] "Do", "Due and deadline", "Do, due and deadline": a reminder's kinds in words, capitalised. */
function kindsText(kinds: readonly ReminderKind[]): string {
  return sentence(listText(kinds));
}

/** [UI-105] A task's timed reminders within (from, end]: one per minute, its kinds joined ("Due and deadline at 17:00"). */
function timedOf(t: ReminderTask, m: PlanMoment, from: number, end: number): Reminder[] {
  const byMinute = new Map<number, { at: string; kinds: ReminderKind[] }>();
  for (const kind of REMINDER_KINDS) {
    const at = t.dates[kind]?.at;
    if (!at) continue;
    const ms = instantMs(at);
    if (ms <= from || ms > end) continue;
    const minute = minuteStart(ms);
    const held = byMinute.get(minute);
    if (held) held.kinds.push(kind);
    else byMinute.set(minute, { at, kinds: [kind] });
  }
  return [...byMinute.values()].map(({ at, kinds }) => ({
    at,
    title: t.title,
    body: `${kindsText(kinds)} at ${formatInstantTime(at, m.timeZone, m.format)}`,
    opens: { kind: 'task', taskId: t.id, kinds, occurrence: t.occurrence },
  }));
}

/** [UI-105] One task in a day's summary: its kinds that day, or "overdue", and, timed, its earliest time that day (for the order). */
interface SummaryItem {
  task: TodayTask;
  kinds: string[];
  first: string | null;
}

/** [UI-105] The summary's order: timed first by time, then by title (`ordinal`), then id, so every device names the same three. */
const summaryOrder = (a: SummaryItem, b: SummaryItem): number =>
  ordinal(a.first ?? '~', b.first ?? '~') || ordinal(a.task.title, b.task.title) || ordinal(a.task.id, b.task.id);

/** [UI-105] A task's kinds on `day` (do, due, deadline), else "overdue" for a date before it, else none; and its earliest time that day. */
function summaryItem(task: TodayTask, day: IsoDate): SummaryItem {
  const that = REMINDER_KINDS.filter((k) => task.dates[k]?.day === day);
  const times = that.flatMap((k) => task.dates[k]?.time ?? []).sort(ordinal);
  const overdue = !that.length && REMINDER_KINDS.some((k) => (task.dates[k]?.day ?? day) < day);
  return { task, kinds: overdue ? ['overdue'] : that, first: times[0] ?? null };
}

/** [UI-105] A morning's notification: at its morning's instant, titled "Today". */
const morningOf = (morning: Morning, body: string, opens: ReminderOpens): Reminder => ({
  at: morning.at,
  title: 'Today',
  body,
  opens,
});

/** [UI-105] A morning's summary from that morning's Today, or null when it would be empty. */
function summaryOf(tasks: readonly TodayTask[], morning: Morning): Reminder | null {
  const day = morning.day;
  if (!tasks.length) return null;
  const items = tasks.map((t) => summaryItem(t, day)).sort(summaryOrder);
  const named = items.filter((i) => i.task.title !== '').slice(0, SUMMARY_NAMES); // [UI-105] an untitled task is counted, never named (D145)
  const more = items.length - named.length;
  const names = named.map((i) => (i.kinds.length ? `${i.task.title} (${listText(i.kinds)})` : i.task.title));
  const body = !names.length ? plural(more, 'task', 'tasks') : listText(more ? [...names, `${more} more`] : names);
  return morningOf(morning, body, { kind: 'today', taskId: null }); // ADR 239 decision 3: Today alone, no task
}

/** [UI-105] ADR 225 decision 2: what Today's notice says in place of the summary when Today can't be read. */
const TODAY_PROBLEM_WORDS: Record<TodayProblem, string> = {
  needsRepair: `Today’s filter needs repair: open ${APP_DISPLAY_NAME} to fix it.`,
  missing: 'There is no Today view: the morning summary lists it.',
};

/** [UI-105] Each morning's reminder: its summary, or Today's notice on each planned morning; none while the switch is off. */
function morningsOf(mornings: Mornings, m: PlanMoment): (Reminder | null)[] {
  if (mornings.kind === 'off') return [];
  if (mornings.kind === 'problem')
    return plannedMornings(m).map((morning) =>
      morningOf(morning, TODAY_PROBLEM_WORDS[mornings.problem], { kind: 'todayProblem' }),
    );
  return mornings.mornings.map((x) => summaryOf(x.tasks, x.morning));
}

/**
 * [UI-108] The mornings that may fall in the planner's 7 days: today (in the moment's zone) and the 7 after it, each at
 * the morning time; worked out once, here, for the Today read for them and for the plan (R-530).
 */
export function plannedMornings(m: PlanMoment): Morning[] {
  const today = localIsoDate(m.now, m.timeZone);
  return Array.from({ length: PLANNED_DAYS + 1 }, (_, i) => {
    const day = addDays(today, i);
    // arch-exception(date-group-write): the morning time read as this device's instant that day, to plan (decision 46); nothing written
    return { day, at: zonedInstant(day, m.morning, m.timeZone) };
  });
}

const byTime = (a: Reminder, b: Reminder): number => instantMs(a.at) - instantMs(b.at);
/** The task a reminder names, for a stable order of reminders at the same instant. */
const taskOf = (r: Reminder): string => r.opens.taskId ?? '';

/**
 * [UI-108] The reminders of the 7 days from now: the morning summaries first (at most 7), then the earliest timed reminders,
 * up to `PLANNED_AT_MOST` in all; `full` when timed ones were left out. Pure: the tasks and the moment are given.
 */
export function planReminders(tasks: readonly ReminderTask[], mornings: Mornings, m: PlanMoment): ReminderPlan {
  const now = instantMs(m.now);
  const end = now + PLANNED_DAYS * DAY_MS;
  const summaries = morningsOf(mornings, m)
    .filter((r): r is Reminder => r !== null && instantMs(r.at) > now && instantMs(r.at) <= end)
    .slice(0, PLANNED_DAYS);
  const timed = tasks
    .flatMap((t) => timedOf(t, m, now, end))
    .sort((a, b) => byTime(a, b) || ordinal(taskOf(a), taskOf(b)));
  const room = PLANNED_AT_MOST - summaries.length;
  return {
    reminders: [...summaries, ...timed.slice(0, room)].sort(byTime),
    full: timed.length > room,
    morningOff: mornings.kind === 'off',
    now: m.now,
  };
}

/** A task's own date `kind` as read by `tasks_v` (only when it reads, [DATA-43], [DATA-50]); a do time made an instant in `timeZone`. */
function ownDate(t: DecodedTask, kind: ReminderKind, timeZone: string): OwnDate | undefined {
  const field = DATE_FIELD_OF_WORD[kind];
  const row = t as unknown as Record<string, unknown>; // tasks_v's own columns, read tolerantly here
  const date = textOrNull(row[ownColumn(field)]) as IsoDate | null; // tasks_v reads only a real date (`storedDate`)
  if (date === null) return undefined;
  const follower = textOrNull(row[ownColumn(followerOf(field))]); // the do time, or a fixed time's instant, only when it reads
  if (follower === null) return { date, at: null };
  // arch-exception(date-group-write): a floating do time read as this device's instant, to plan (decision 46); nothing written
  return { date, at: kind === 'do' ? zonedInstant(date, follower, timeZone) : follower };
}

/**
 * [UI-105] The tasks that may remind at a time in the planner's days: open, live, not in Someday (inherited included), with a
 * timed date of their own near them (an untimed one is only in the summary, `morning-summary.ts`). A cheap pass on `task` finds them (a day either side covers a fixed time's local day); `tasks_v`,
 * built for those alone, reads their own dates and Someday as every reader does.
 */
export async function reminderTasks(ctx: CoreContext, schema: Schema): Promise<ReminderTask[]> {
  const today = ctx.clock.today();
  const range = [addDays(today, -1), addDays(today, PLANNED_DAYS + 1)];
  const near = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task WHERE ${taskIs('live')} AND ${statusIs('open')}
      AND ((do_time IS NOT NULL AND do_date BETWEEN ? AND ?) OR (due_time IS NOT NULL AND due_date BETWEEN ? AND ?)
        OR (deadline_time IS NOT NULL AND deadline BETWEEN ? AND ?))`, // only a timed date reminds of its own (review F6 of ea1e4c4)
    params: [...range, ...range, ...range],
  });
  const zone = ctx.clock.timeZone;
  return (
    await decodedTasksOf(
      ctx,
      schema,
      near.map((r) => r.id),
    )
  )
    .filter((t) => t.status === 'open' && !t.someday)
    .map((t) => {
      const dates: ReminderTask['dates'] = Object.fromEntries(
        REMINDER_KINDS.flatMap((k) => {
          const d = ownDate(t, k, zone);
          return d ? [[k, d]] : [];
        }),
      );
      const repeat = stillRepeats(t);
      return { id: t.id, title: t.title, dates, occurrence: repeat ? (dates[repeat.anchor]?.date ?? null) : null };
    });
}

/**
 * [UI-108] This device's plan now: the tasks that may remind, each morning's Today unless this device's *Morning summary*
 * is off (`morning`, ADR 225), the synced morning time and time format (the schema's), the clock's now and zone.
 */
export async function upcomingReminders(
  ctx: CoreContext,
  schema: Schema,
  o: { morning: boolean },
): Promise<ReminderPlan> {
  const moment: PlanMoment = {
    now: ctx.clock.now(),
    timeZone: ctx.clock.timeZone,
    morning: schema.morningTime,
    format: schema.timeFormat,
  };
  // ADR 230: the tasks and the mornings read together, each step of one with the same step of the other, so the
  // database sees two requests, not four, one after another
  const [tasks, mornings] = await Promise.all([
    reminderTasks(ctx, schema),
    o.morning ? todayMornings(ctx, schema, plannedMornings(moment)) : ({ kind: 'off' } as const),
  ]);
  return planReminders(tasks, mornings, moment);
}

/** [UI-108] A reminder's identity for the scheduler: everything it shows and does, so a change of any of it replaces it. */
export const reminderKey = (r: Reminder): string => JSON.stringify([r.at, r.title, r.body, r.opens]);

/** [UI-108] A reminder as the OS holds it: its number (the plugin's ids are 32-bit integers, decision 49) and its key. */
export interface Scheduled {
  id: number;
  key: string;
}

/**
 * [UI-108] What the scheduler changes to go from what the OS holds to the plan: withdraw what is no longer planned (and a
 * second copy of one), add what is new, the rest left as they are. Each new one takes the next number from `from`, past
 * any the OS holds (never one handed out before, so the OS never replaces a reminder it is showing); `next` is
 * where the count goes on.
 */
export function reminderChanges(
  held: readonly Scheduled[],
  plan: Pick<ReminderPlan, 'reminders' | 'now'>,
  from: number,
): { cancel: number[]; schedule: (Scheduled & { reminder: Reminder })[]; next: number } {
  const wanted = new Map(plan.reminders.map((r) => [reminderKey(r), r]));
  const handOverFrom = instantMs(plan.now) + SCHEDULE_LEAD_MS;
  const kept = new Map<string, number>();
  const cancel: number[] = [];
  for (const h of held) {
    if (wanted.has(h.key) && !kept.has(h.key)) kept.set(h.key, h.id);
    else cancel.push(h.id);
  }
  const holds = new Set(held.map((h) => h.id)); // a number the OS holds, kept or about to be withdrawn, isn't handed out
  let next = from;
  const schedule: (Scheduled & { reminder: Reminder })[] = [];
  for (const [key, reminder] of wanted) {
    if (kept.has(key) || instantMs(reminder.at) <= handOverFrom) continue; // too soon to hand over (R-462)
    while (holds.has(next)) next = afterNumber(next);
    schedule.push({ id: next, key, reminder });
    next = afterNumber(next);
  }
  return { cancel, schedule, next };
}

/** [UI-110] [UI-122] What a click says on a task done since: "That task is done", a reminder's "That reminder is dismissed". */
const doneSince = (kind: TaskKind): string => `That ${kind} is ${doneWord(kind)}`;

const isKind = isDateWord;
const isIdOrNull = (v: unknown): v is string | null => v === null || (typeof v === 'string' && v !== '');

/** [UI-110] What a reminder carries to its click, as text (the OS keeps a notification's data so); `readClick` reads it back. */
export const clickData = (r: Reminder): Record<string, string> => ({ opens: JSON.stringify(r.opens) });

/**
 * [UI-110] What a click's data opens (`opens`, as the plan wrote it: the OS keeps a notification's data as text), or null when
 * it doesn't read as that (left by another version of the app): the click then only brings the app forward (lesson 6).
 */
export function readClick(data: Readonly<Record<string, unknown>>): ReminderOpens | null {
  const parsed: unknown = typeof data.opens === 'string' ? parsedJson(data.opens)?.value : null;
  if (typeof parsed !== 'object' || parsed === null) return null;
  const o = parsed as Record<string, unknown>;
  if (o.kind === 'today') return isIdOrNull(o.taskId) ? { kind: 'today', taskId: o.taskId } : null;
  if (o.kind === 'todayProblem') return { kind: 'todayProblem' };
  return o.kind === 'task' ? taskOpens(o) : null;
}

/** [UI-110] A reminder's task, its kinds and occurrence as a click's data holds them, or null when any doesn't read. */
function taskOpens(o: Record<string, unknown>): ReminderOpens | null {
  const { taskId, kinds, occurrence } = o;
  if (typeof taskId !== 'string' || taskId === '') return null;
  if (!Array.isArray(kinds) || !kinds.length || !kinds.every(isKind)) return null;
  if (occurrence !== null && !(typeof occurrence === 'string' && isIsoDate(occurrence))) return null;
  return { kind: 'task', taskId, kinds, occurrence };
}

/**
 * [UI-110] [UI-113] What a click did, for the diagnostic log (ADR 243 decision 8, worded by `clickDetail`): its task
 * opened in Today or another list, or with its occurrence done since; its task in the Trash, gone or done; Today at its top; Today's
 * editor; nothing (no Today; the data didn't read; the app wasn't ready).
 */
export type ClickKind =
  | 'task-today'
  | 'task-list'
  | 'occurrence-done'
  | NotLive
  | 'done'
  | 'today'
  | 'today-editor'
  | 'no-today'
  | 'unread'
  | 'not-ready';

/** [UI-110] What a click does: open Today or not, its editor or not, the task to select (none), and what it says (nothing). */
export interface ClickOutcome {
  today: boolean;
  edit: boolean;
  select: string | null;
  say: string | null;
  kind: ClickKind;
}

/**
 * [UI-110] A click on a reminder, as the tasks are now: its task selected, in Today when Today lists it; one in the Trash, gone or done since, a sentence instead (a task not live, as a link says it: `readTaskWhere`); an
 * occurrence completed since (its done copy is there, [DATA-57]), the task selected with "Already completed · next …". On the
 * morning summary, about Today's tasks, Today with nothing selected (ADR 239 decision 3).
 */
export async function clickOutcome(ctx: CoreContext, schema: Schema, opens: ReminderOpens): Promise<ClickOutcome> {
  if (opens.kind === 'todayProblem') return todayProblemOutcome(ctx, schema);
  const none = { edit: false, select: null };
  if (opens.kind === 'today') return { today: true, ...none, say: null, kind: 'today' };
  const where = await readTaskWhere(ctx, schema, opens.taskId); // [UI-124]'s one reading of a task opened from outside
  if (where.kind !== 'task') return { today: false, ...none, say: NOT_LIVE_WORDS[where.kind], kind: where.kind };
  const { task } = where;
  if (task.status === 'done') return { today: false, ...none, say: doneSince(task.kind), kind: 'done' };
  const today = await todayLists(ctx, schema, task.id);
  const say = await completedSince(ctx, schema, task, opens.occurrence);
  const kind = say ? 'occurrence-done' : today ? 'task-today' : 'task-list';
  return { edit: false, today, select: task.id, say, kind };
}

/** [UI-110] ADR 225: Today's notice, as Today is when clicked: its editor while it needs repair, Today once repaired, none without it. */
async function todayProblemOutcome(ctx: CoreContext, schema: Schema): Promise<ClickOutcome> {
  const today = await findView(ctx, builtinViewId(ctx, 'today'));
  const edit = today !== undefined && listNeedsRepair(schema, today); // [VIEW-18] a grouping gone alone still lists
  return {
    today: today !== undefined,
    edit,
    select: null,
    say: null,
    kind: today === undefined ? 'no-today' : edit ? 'today-editor' : 'today',
  };
}

/** [UI-110] Whether Today lists the task now; no when Today isn't there or needs repair (§3: checked before its query). */
async function todayLists(ctx: CoreContext, schema: Schema, id: string): Promise<boolean> {
  const today = await findView(ctx, builtinViewId(ctx, 'today'));
  return (
    today !== undefined &&
    !listNeedsRepair(schema, today) &&
    (await matchingIds(ctx, schema, today.filter, [id])).has(id)
  );
}

/** [UI-110] "Already completed · next …" when the occurrence a reminder named has its done copy ([DATA-57]), else null. */
async function completedSince(
  ctx: CoreContext,
  schema: Schema,
  task: DecodedTask,
  occurrence: IsoDate | null,
): Promise<string | null> {
  const repeat = stillRepeats(task);
  if (!repeat || !occurrence) return null;
  const [copy] = await decodedTasksOf(ctx, schema, [doneCopyId(ctx, task.id, occurrence)]);
  if (copy?.status !== 'done') return null;
  const next = ownDate(task, repeat.anchor, ctx.clock.timeZone)?.date;
  const already = `Already ${KIND_WORDS[task.kind].completed}`; // [UI-122]
  return next ? `${already} · next ${formatDayDate(next, ctx.clock.today())}` : already;
}
