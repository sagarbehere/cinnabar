// Sample data for stories: rows' chips made as the app makes them, by `rowChips` from task records on the
// fixture's day (R-108), so a change to a chip's wording shows in the snapshots.
import {
  bulkRepeatRow,
  recurrenceText,
  repeatRow,
  syncShown,
  type BelowChoice,
  type RepeatRow,
  DEFAULT_WORKDAYS,
} from '@cinnabar/core';
import { asPropKey, CHIP_FIELDS } from '@cinnabar/filter';
import { FIXTURE_PROPERTIES, FIXTURE_TODAY, fixtureOptionId } from '@cinnabar/filter/testing';
import { rowChips, type Chip, type ChipProperty } from '../logic/format';

/** The fixture's default chips ([PROP-14]): the icons on by default, Notes and Repeats (ADR 190, ADR 204); the properties shown as a chip by default, Priority and Estimate; then the dates on by default, Due and Deadline (ADR 201). */
const chipProps: ChipProperty[] = [
  ...CHIP_FIELDS.filter((f) => f.chip.look === 'icon' && f.chip.byDefault).map((f) => ({
    key: f.name,
    name: f.label,
    builtin: f.chip.look,
  })),
  ...FIXTURE_PROPERTIES.filter((p) => p.showAsChip).map((p) => ({
    key: asPropKey(p.key),
    name: p.name,
    type: p.type,
    ...(p.options ? { options: p.options.map((label) => ({ id: fixtureOptionId(label), label })) } : {}),
  })),
  ...CHIP_FIELDS.filter((f) => f.chip.look === 'date' && f.chip.byDefault).map((f) => ({
    key: f.name,
    name: f.label,
    builtin: f.chip.look,
  })),
];

/** [UI-103] A repeat as `recurrence` stores it ([DATA-51], its one writer): every Mon and Wed, from the do date. */
const MON_WED = recurrenceText('FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE', 'schedule', 'do');

/** The chips of an open task with these values, in the desktop's arrangement or ([UI-27]) the phone's, in a view whose parents show `below` ([VIEW-22]). */
const chipsOf = (task: Record<string, unknown>, phone: boolean, below: BelowChoice = 'open'): Chip[] =>
  rowChips(
    { status: 'open', ...task },
    { today: FIXTURE_TODAY, timeZone: 'UTC', timeFormat: '24h', workdays: DEFAULT_WORKDAYS, chipProps, phone, below },
  );
/** [UI-10] ADR 262: a parent's chip in a view that shows progress, `done` of the tasks below it done and `open` open. */
const progressOf = (done: number, open: number, phone: boolean, more: Record<string, unknown> = {}) =>
  chipsOf({ open_descendant_count: open, done_descendant_count: done, ...more }, phone, 'progress');

/** The sample rows' chips, as each arrangement draws them. */
const sampleChips = (phone: boolean) =>
  ({
    spike: chipsOf({ open_descendant_count: 4, priority: fixtureOptionId('P1'), deadline: '2026-10-03' }, phone),
    sql: chipsOf({ tags: ['sync'], priority: fixtureOptionId('P1'), estimate: 60 }, phone),
    invoice: chipsOf({ do_date: '2026-09-25', priority: fixtureOptionId('P1'), due_date: '2026-09-30' }, phone),
    // [UI-103] ↻: a repeat as `recurrence` stores it ([DATA-51]), one another version wrote, and a done occurrence ([DATA-57])
    repeating: chipsOf({ recurrence: MON_WED, due_date: '2026-09-28' }, phone),
    unreadable: chipsOf({ recurrence: '{"v":2}' }, phone),
    occurrence: chipsOf({ status: 'done', repeat_of: 'water-plants', repeat_date: '2026-09-21' }, phone),
    // [UI-10] ADR 262: the render's tree in a view that shows progress; a parent with nothing done, all done, and many
    area: progressOf(2, 5, phone),
    goal: progressOf(2, 4, phone),
    project: progressOf(1, 1, phone),
    notStarted: progressOf(0, 3, phone),
    finished: progressOf(9, 0, phone),
    large: progressOf(12, 28, phone, { priority: fixtureOptionId('P1'), deadline: '2026-10-03' }),
  }) satisfies Record<string, Chip[]>;
export const chips = sampleChips(false);
export const phoneChips = sampleChips(true);

const paneRow = (task: Record<string, unknown>): RepeatRow =>
  repeatRow(
    { status: 'open', ...task },
    {
      clock: { now: () => `${FIXTURE_TODAY}T09:00:00.000Z`, today: () => FIXTURE_TODAY },
      seriesTitle: () => 'Water plants',
      picks: true,
      workdays: DEFAULT_WORKDAYS,
    },
  );
/** [UI-103] [UI-51] The panes' Repeat rows, worded as the app words them: each kind a row can be. */
export const repeatRows = {
  none: paneRow({}),
  next: paneRow({ recurrence: MON_WED, do_date: '2026-09-28', do_date__own: '2026-09-28' }),
  inert: paneRow({ recurrence: MON_WED }),
  unreadable: paneRow({ recurrence: '{"v":2}' }),
  occurrence: paneRow({ status: 'done', repeat_of: 'water-plants', repeat_date: '2026-09-21' }),
  mixed: bulkRepeatRow({ mixed: true, value: 'Every Mon' }, true),
} satisfies Record<string, RepeatRow>;

/** [UI-76] The sync status of a device with no relay, as core words it. */
export const SYNC_LOCAL = syncShown({ relay: null, paused: false, status: { state: 'none' }, now: 0, timeOf: String });

/** [UI-76] [UI-77] A device whose relay is out of reach since 09:14. */
export const SYNC_LOST = syncShown({
  relay: 'wss://sync.example.com',
  paused: false,
  status: { state: 'lost', since: 0 },
  now: 60_000,
  timeOf: () => '09:14',
});

/** [UI-76] A device exchanging changes. */
export const SYNC_SYNCING = syncShown({
  relay: 'wss://sync.example.com',
  paused: false,
  status: { state: 'syncing' },
  now: 0,
  timeOf: () => '09:14',
});

/** [UI-76] A device in sync. */
export const SYNC_SYNCED = syncShown({
  relay: 'wss://sync.example.com',
  paused: false,
  status: { state: 'synced', upToDateSince: 0 },
  now: 0,
  timeOf: () => '09:14',
});

/** [UI-77] An owner id as Evolu makes one. */
export const OWNER_ID = 'bZz9p1fH3m-4XaQc2kR0Lw';

/** [UI-78] A device whose sync is paused. */
export const SYNC_PAUSED = syncShown({
  relay: 'wss://sync.example.com',
  paused: true,
  status: { state: 'none' },
  now: 0,
  timeOf: String,
});
