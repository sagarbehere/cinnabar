// [UI-60] Help → Filter syntax: a read-only page. Every code in it is checked by a test
// (filter-help.test.ts), so the page can't show a filter that doesn't work.
import { NAMED_REL_DATES } from '@cinnabar/filter';

interface HelpRow {
  /** What you type; several are shown side by side. */
  codes: string[];
  meaning: string;
  /**
   * How the test checks each code: as a whole filter (default), inside a template (`{}` is the
   * code), or as plain words for the quick filter.
   */
  check?: string | 'words';
}

export interface HelpSection {
  heading: string;
  /** Text with `code` in backticks. */
  intro?: string;
  rows: HelpRow[];
}

export const FILTER_HELP: readonly HelpSection[] = [
  {
    heading: 'Combining',
    rows: [
      { codes: ['open & #calls'], meaning: 'Both: `&` means “and”' },
      { codes: ['#calls | #admin'], meaning: 'Either: `|` means “or”' },
      { codes: ['!#calls'], meaning: 'Not: `!` in front' },
      { codes: ['(#calls | #admin) & open'], meaning: 'Parentheses group conditions' },
    ],
  },
  {
    heading: 'Status',
    rows: [
      { codes: ['open', 'done'], meaning: 'Open or done tasks' },
      // arch-exception(builtin-field-list): Help's example text, typed by people, not a list of fields
      { codes: ['inbox', 'someday'], meaning: 'In the Inbox, marked Someday' },
      { codes: ['repeats', '!repeats'], meaning: 'Tasks with a repeat, or without' }, // [FILT-24]
      { codes: ['kind = reminder', 'kind = task'], meaning: 'Reminders, or tasks that aren’t' }, // [FILT-31]
    ],
  },
  {
    heading: 'Dates',
    intro:
      'Fields: `do`, `due`, `deadline`, `completed`, `created`, `updated`. Compare with `=`, `<`, `<=`, `>`, `>=`.',
    rows: [
      { codes: ['do <= today'], meaning: 'To do today or earlier' },
      { codes: ['due < today'], meaning: 'Past its due date' },
      {
        codes: ['this week', 'next month', 'last year'],
        meaning:
          'Periods, with `in` (or `within`, the same): `do in this week`; `this`, `next` or `last` with `week`, `month` or `year`. `last week` is the week before this one',
        check: 'do in {}',
      },
      {
        codes: ['next 7d', 'past 7d'],
        meaning:
          'Spans, with `within` (or `in`, the same): `deadline within next 7d` is today through the day `today+7d` names; `past 7d` the day `today-7d` names through today',
        check: 'deadline within {}',
      },
      { codes: ['no do', 'has due'], meaning: 'Empty, or set' },
      {
        codes: ['today', 'tomorrow', 'yesterday', 'start of week', 'end of month', 'start of year'],
        meaning: 'Relative dates',
        check: 'do = {}',
      },
      {
        codes: ['fri', 'next fri', 'last fri'],
        meaning:
          'A day’s name, short or whole: the coming one (on a Friday, `fri` is today), that day in next week, the last one before today',
        check: 'due <= {}',
      }, // [FILT-26]
      {
        codes: ['today+3d', 'today+2w', 'today+1m', 'today+1y'],
        meaning: 'Days, weeks, months or years from today; `today+1m` on 31 January is the last day of February',
        check: 'do = {}',
      },
      {
        codes: ['next 2w', 'past 1m'],
        meaning: 'Spans in weeks, months or years, counted as days are: `next 2w` is today through `today+2w`',
        check: 'deadline within {}',
      },
      {
        codes: ['due <= this week', 'do > next month'],
        meaning: 'A span against a comparison is its days: `<=` by its last day, `>` after it, `<` before it',
      }, // [FILT-27]
      {
        codes: ['2026-10-01..2026-10-31', 'today..fri'],
        meaning: 'Ranges, both ends included: `do in today..fri`',
        check: 'do in {}',
      }, // [FILT-26]
      {
        codes: ['due < now'],
        meaning: 'Past its due time, to the minute; a date without a time has passed once its day has ended',
      }, // [FILT-22] [FILT-23]
      { codes: ['now+2h', 'now-30m'], meaning: 'Now moved by hours or minutes: `do <= now+2h`', check: 'do <= {}' },
      { codes: ['do_time < 09:00'], meaning: 'A do time, as `HH:MM`: tasks to do before nine' },
      {
        codes: ['next 3h', 'past 3h'],
        meaning: 'Hours from now, with `within`: `due within next 3h`. A list that names now follows the minute',
        check: 'due within {}',
      },
    ],
  },
  {
    heading: 'Tags and properties',
    rows: [
      { codes: ['#calls', 'no tags'], meaning: 'A tag, or none' },
      { codes: ['priority = P1'], meaning: 'A property by its key (`P1` alone isn’t a filter)' },
      { codes: ['estimate < 1h 30m', 'estimate >= 45m'], meaning: 'Durations: `45m`, `2h`, `1h 30m`; not words' },
    ],
  },
  {
    heading: 'Tree',
    rows: [
      { codes: ['under:"Todo app"'], meaning: 'Anywhere below that task' },
      { codes: ['no parent'], meaning: 'Top-level tasks only' },
      { codes: ['depth <= 1'], meaning: 'Top-level tasks and their subtasks (`depth` 0 is the top level)' },
      {
        codes: ['open_child_count >= 3', 'child_count = 0'],
        meaning: 'Tasks with at least three open subtasks; with none at all',
      },
    ],
  },
  {
    heading: 'Titles',
    rows: [
      { codes: ['title contains "invoice"'], meaning: 'Text anywhere in the title' },
      {
        codes: ['title = "buy milk"', 'Open', 'Priority >= P2'],
        meaning:
          'Case doesn’t matter: in words like `open` and field names, and in text (for A to Z only: “Über” and “über” differ)',
      },
      { codes: ['invoice'], meaning: 'Plain words do the same, in the quick filter only', check: 'words' },
    ],
  },
  {
    heading: 'SQL, for what the rest can’t say',
    intro:
      'Write it inside `sql:"…"`, as one condition beside the others. It can name the columns of tasks_v (fields by their full names: `title`, `notes`, `status`, `kind`, `do_date`, `due_date`, `deadline`, `completed_at`, `created_at`; property keys; `depth`, `child_count`, `open_child_count`), SQLite’s functions, and the dates below. It only reads: no `;`, no statements, no comments. A fragment SQLite might fail to run is refused, and the editor says what to write instead (for example `total()` for `sum()`).',
    rows: [
      { codes: ['open & sql:"length(title) > 40"'], meaning: 'Only that part is SQL; the rest stays a normal filter' },
      {
        codes: ['sql:"do_date <= date(:today, \'+3 days\')"'],
        meaning: `${NAMED_REL_DATES.map((n) => `\`:${n}\``).join(', ')}: worked out each time the view is shown`, // R-523: the catalogue's, as `SQL_PARAM_NAMES` is
      },
      {
        codes: ['sql:"due_at < :now"'],
        meaning: '`:now`: the minute, as an instant (`due_at`, `deadline_at`, `completed_at` are instants too)',
      },
      { codes: ['sql:"open_child_count >= 3"'], meaning: 'Tasks with at least three open subtasks' },
      {
        codes: ['sql:"EXISTS (SELECT 1 FROM json_each(tags) WHERE value LIKE \'call%\')"'],
        meaning: 'Tags are a JSON list: use `json_each`',
      },
    ],
  },
];

/** Pitfalls, with `code` in backticks. */
export const FILTER_HELP_NOTES: readonly string[] = [
  '`open`, `done`, `inbox`, `someday` and `repeats` are filters on their own, so in the quick filter they don’t search titles: use `title contains "open"`.',
  'Put a task’s title in quotes, one word too: `under:"Home"`, `under:"Home office"`.',
  'Properties are used by their key, which Settings → Properties shows as “Key in filters”: `priority`, `estimate`, or `waiting_on` for a property named Waiting on.',
  '`<=` and `≤` mean the same; so do `>=` and `≥`.',
  'In the view editor, “Show SQL” under the Text tab shows any filter as SQL, a good start for your own `sql:"…"`.',
];
