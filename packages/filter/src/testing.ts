// Shared test context for the filter package's tests (not exported from index.ts).
import { NAMED_REL_DATES, NAMED_REL_RANGES } from './ast';
import { addDays, type IsoDate } from './dates';
import type { CompileContext } from './compile';
import { asPropId, asPropKey, type FilterProperty, type SchemaContext } from './fields';
import type { InvertContext } from './invert';

/** The reference date of the spec and of every test and seed: Sunday 27 September 2026, weeks from Monday. */
export const FIXTURE_TODAY = '2026-09-27';

/** A property of the sample data, as data only: core's seed gives it ids (ADR 050). */
export interface FixtureProperty {
  key: string;
  name: string;
  type: FilterProperty['type'];
  options?: readonly string[];
  showAsChip?: boolean;
}

/**
 * The properties of the Paper mocks (docs/design/): the one list for filter's tests, core's seed and
 * test helpers, and the docs generator (ADR 050).
 */
export const FIXTURE_PROPERTIES: readonly FixtureProperty[] = [
  { key: 'priority', name: 'Priority', type: 'select', options: ['P1', 'P2', 'P3', 'P4'], showAsChip: true },
  { key: 'energy', name: 'Energy', type: 'select', options: ['high', 'medium', 'low'] },
  { key: 'estimate', name: 'Estimate', type: 'duration', showAsChip: true },
  { key: 'context', name: 'Context', type: 'multi_select', options: ['Laptop', 'Phone', 'Errand'] },
  { key: 'waiting_on', name: 'Waiting on', type: 'text' },
  { key: 'urgent', name: 'Urgent', type: 'boolean' }, // ADR 071: a yes/no for tests and stories
];

/** An option's readable id in every test that needs no storage: `o-<label>`, lower case (`o-p1`, `o-high`; R-103). */
export const fixtureOptionId = (label: string): string => `o-${label.toLowerCase()}`;

/** Readable ids for filter's tests: `p-<key>`, and `fixtureOptionId` for options. */
const withIds = (p: Pick<FixtureProperty, 'key' | 'type' | 'options'>): FilterProperty => ({
  id: asPropId(`p-${p.key}`),
  key: asPropKey(p.key),
  type: p.type,
  ...(p.options ? { options: p.options.map((label) => ({ id: fixtureOptionId(label), label })) } : {}),
});

/** The fixture's properties as the filter sees them, with readable ids: every package's tests' one list (R-338). */
export const FIXTURE_FILTER_PROPERTIES: readonly FilterProperty[] = FIXTURE_PROPERTIES.map(withIds);

/** The fixture's properties, plus types and awkward labels only filter's own tests need. */
export const PROPERTIES: FilterProperty[] = [
  ...FIXTURE_FILTER_PROPERTIES,
  withIds({ key: 'points', type: 'number' }),
  withIds({ key: 'billable', type: 'boolean' }),
  withIds({ key: 'link', type: 'url' }),
  withIds({ key: 'started', type: 'date' }),
  {
    // Awkward labels exercise quoting: a keyword, a duration look-alike, spaces, an id: prefix, a case-duplicate pair, and a
    // day's name ([FILT-26]).
    id: asPropId('p-stage'),
    key: asPropKey('stage'),
    type: 'select',
    options: [
      { id: 'o-s-done', label: 'done' },
      { id: 'o-s-60m', label: '60m' },
      { id: 'o-s-prog', label: 'In progress' },
      { id: 'o-s-id', label: 'id:x' },
      { id: 'o-s-a', label: 'Alpha' },
      { id: 'o-s-b', label: 'alpha' },
      { id: 'o-s-mon', label: 'Mon' },
      // R-523: every relative date and span the catalogue names, and a range between two, read as a date unless quoted
      ...[...NAMED_REL_DATES, ...NAMED_REL_RANGES, 'fri..mon'].map((label) => ({ id: `o-s-${label}`, label })),
    ],
  },
];

export const TASK_TITLES: Record<string, string> = {
  t1: 'Todo app',
  t2: 'Home',
  t3: 'Dup',
  t4: 'Dup',
  t5: 'Evolu spike',
};

export const schema: SchemaContext = {
  properties: PROPERTIES,
  tasks: {
    idsByTitle: (title) => Object.keys(TASK_TITLES).filter((id) => TASK_TITLES[id] === title),
    titleOf: (id) => TASK_TITLES[id],
  },
};

/** A day's start in Tokyo (UTC+9, no daylight saving): a clock zone unlike any host the tests run under (ADR 073). */
const tokyoDayStart = (d: IsoDate): string => `${addDays(d, -1)}T15:00:00.000Z`;

/** [FILT-22] An instant's date and time of day in Tokyo, `YYYY-MM-DD HH:MM`. */
const tokyoDateTime = (instant: string): string =>
  new Date(Date.parse(instant) + 9 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

/** [FILT-22] The fixture's now: 10:30 in Tokyo on its today (01:30 UTC). */
const FIXTURE_NOW = Date.parse(`${FIXTURE_TODAY}T01:30:00.000Z`);

/** Sunday 27 September 2026, week starts Monday (the spec's reference date), days starting in Tokyo, 10:30 there. */
export const ctx: CompileContext = {
  ...schema,
  today: FIXTURE_TODAY,
  weekStart: 1,
  dayStart: tokyoDayStart,
  now: FIXTURE_NOW,
  localDateTime: tokyoDateTime,
};

/** t5 "Evolu spike" is a child of t1 "Todo app"; t6 is a child of t5. */
const ANCESTORS: Record<string, string[]> = { t1: [], t2: [], t5: ['t1'], t6: ['t5', 't1'] };
/** [DATA-31] The default inherited fields; what each test task passes down (t1 is in the Inbox, due 1 October; t2 is Someday). */
const INHERITED = ['inbox', 'someday', 'due_date', 'deadline'];
const PASSED: Record<string, Record<string, unknown>> = {
  t1: { inbox: true, someday: false, due_date: '2026-10-01', deadline: null },
  t2: { inbox: false, someday: true, due_date: null, deadline: null },
  t5: { inbox: true, someday: false, due_date: '2026-10-01', deadline: null },
};
export const invertCtx: InvertContext = {
  ...ctx,
  ancestorIdsOf: (id) => ANCESTORS[id],
  inheritedFields: INHERITED,
  inheritedUnder: (id) => PASSED[id] ?? { inbox: false, someday: false, due_date: null, deadline: null },
  instantIn: () => null, // the filter's rows have no time of their own to keep; core's tests plan fixed times ([DATA-48])
};
