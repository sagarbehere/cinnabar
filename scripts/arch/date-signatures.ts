// The ownership signatures over dates, weekdays, months and a task's stored repeat and its done copies (ADR 200, ADR 204; R-426, R-427): each
// written out by hand where its owner in filter's `dates.ts` or core's `recurrence.ts` says it. `signatures.ts` lists these with its own.
import { DATE_GROUPS } from '../../packages/filter/src/fields';
import { TESTS_TS } from '../lib/paths';
import { PRODUCT, type Signature } from './scopes';

/** [DATA-46] R-473: a fixed time's zone and instant columns, from the catalogue (`due_zone`, `due_at`, `deadline_zone`, `deadline_at`). */
const FIXED_TIME_COLUMNS = Object.values(DATE_GROUPS).flatMap((g): string[] => ('at' in g ? [g.zone, g.at] : []));
/**
 * [DATA-46] ADR 200 decision 2, R-473: one written by hand, by name (an object's key, quoted or not, not a type's) or computed
 * from a group or a local holding its column (`out[g.zone] = …`, `out[at] = …`, `{ …, [g.at]: … }`, a literal's line `[g.at]: …`;
 * not a read, a comparison or a ternary), or an instant made by hand.
 */
const DATE_GROUP_WRITE = new RegExp(
  String.raw`(?<![\w.])['"]?(?:${FIXED_TIME_COLUMNS.join('|')})['"]?\s*:(?!\s*(?:string|IsoDate)\b)|\[\s*(?:[\w.]+\.)?(?:zone|at)\s*\]\s*=(?!=)|(?:^|[{,])\s*\[\s*(?:[\w.]+\.)?(?:zone|at)\s*\]\s*:|\[\s*['"](?:${FIXED_TIME_COLUMNS.join('|')})['"]\s*\]\s*=(?!=)|\bzonedInstant\(`,
);

export const DATE_SIGNATURES: Signature[] = [
  // R-477: core shows a day itself (filter's `formatDayDate`, as of its clock's today); a day formatter passed into core, as
  // ADR 061 once did while the day text lived in ui, makes "today" the caller's. Its form then: a `formatDate` parameter or field.
  {
    id: 'injected-day-formatter',
    pattern: /\bformat\w*Date\w*\??\s*:\s*\(/,
    scope: ['packages/core/src/**/*.ts'],
    allowed: [],
    owner: 'formatDayDate in packages/filter/src/dates.ts, as of the clock core holds (R-477)',
  },
  // R-478: yesterday's, today's and tomorrow's words in ui logic, written once (`near-day.ts`); a string, template or quote of
  // one elsewhere, never on a comment's line. The pickers' date choices (what a pick inserts) are the app's, out of scope.
  {
    id: 'near-day-literal',
    pattern: /['"`](?:Yesterday|Today|Tomorrow)\b/,
    scope: ['packages/ui/src/logic/**/*.ts'],
    allowed: ['packages/ui/src/logic/near-day.ts'],
    owner: 'NEAR_DAY_WORDS, nearDayWord in packages/ui/src/logic/near-day.ts',
  },
  // R-479 (review F1 of d0adebd): a completion, deletion or purge time read from `task` is an instant or null ([DATA-43]),
  // through `instantOrNull`; `textOrNull` takes any text, which a reader would show or copy. Writers copy the value back
  // as it is, never through `textOrNull`.
  {
    id: 'raw-timestamp-read',
    pattern: /\btextOrNull\([^)]*\b(?:completed_at|deleted_at|purged_at)\b/,
    scope: PRODUCT,
    allowed: [],
    owner: 'instantOrNull in packages/core/src/clock.ts ([DATA-43])',
  },
  {
    // [DATA-46] ADR 200 decision 2: a fixed time's zone and instant are written only by the group writer, with the rest of its group.
    // A due or deadline zone or instant written by hand, or an instant made by hand (a date property's timed value too, [PROP-27]).
    id: 'date-group-write',
    pattern: DATE_GROUP_WRITE,
    scope: ['packages/core/src/**/*.ts', 'packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/date-group.ts', 'packages/core/src/clock.ts'],
    owner: 'dateGroup / editedGroups / dateValue in packages/core/src/date-group.ts (ADR 200)',
  },
  {
    id: 'iso-date-regex',
    pattern: /\\d\{4\}-\\d\{2\}-\\d\{2\}/,
    scope: PRODUCT,
    allowed: ['packages/filter/src/dates.ts'],
    owner: 'isIsoDate in packages/filter/src/dates.ts',
  },
  {
    id: 'hand-written-ordinal',
    pattern: /[<>]\s*[\w.$'"\])]+\s*\?\s*(?:-1(?!\d)|1\s*:\s*-1(?!\d))|^\s*\?\s*-1(?!\d)/,
    scope: PRODUCT,
    allowed: ['packages/filter/src/text-order.ts'],
    owner: 'ordinal in packages/filter/src/text-order.ts (plain order, as SQLite compares values of one type; R-60)',
  },
  {
    id: 'weekday-names',
    pattern:
      /['"](Mon|Sun)(day)?['"]\s*,\s*['"](Tue|Mon)(sday|day)?['"]|\b(?:SHORT_)?WEEKDAY_NAMES(?:\.(?:flatMap|map)\(|\[)/,
    scope: PRODUCT,
    allowed: ['packages/filter/src/dates.ts'],
    owner:
      'weekdayNameOf, shortWeekdayOf, weekdayName, shortWeekday, weekdayNamed in packages/filter/src/dates.ts (core: dayName, longDayName, weekRows)',
  },
  {
    id: 'month-names',
    pattern: /['"]Jan(uary)?['"]\s*,\s*['"]Feb|\b(?:SHORT_)?MONTH_NAMES(?:\.(?:flatMap|map)\(|\[)/,
    scope: PRODUCT,
    allowed: ['packages/filter/src/dates.ts'],
    owner: 'monthNameOf, shortMonthOf, dayMonthText, monthNamed in packages/filter/src/dates.ts',
  },
  // R-408: a date's year, month and day are read, and a date built from them, by filter's dates.ts alone (review 8's F1, F4:
  // a template of three parts joined by `-`, and the year, month or day cut out and made a number in any way).
  {
    id: 'date-parts-by-hand',
    pattern:
      /split\('-'\)\.map\(Number\)|\.slice\(5,\s*7\)|(Number|parseInt)\([^()]*\.slice\((0,\s*4|8|8,\s*10)\)|\+\w+\.slice\((0,\s*4|8)|\}-\$\{[^}]*\}-\$\{/,
    scope: PRODUCT,
    allowed: ['packages/filter/src/dates.ts'],
    owner: 'dateParts, isoDate, dayMonthText, shortDateText in packages/filter/src/dates.ts',
  },
  // R-409: a weekday's RFC code and its ISO number are converted, and a week's order worked out, by repeat-rule.ts alone.
  {
    id: 'weekday-code-by-hand',
    pattern: /\bWEEKDAYS(\.(indexOf|findIndex|at)\(|\[)/,
    scope: PRODUCT,
    allowed: ['packages/core/src/repeat-rule.ts'],
    owner: 'isoDayOf, weekdayCode, placeInWeek in packages/core/src/repeat-rule.ts',
  },
  {
    // [DATA-51] [FILT-24] R-426: whether a task has a repeat, asked of `recurrence` by hand (five forms grew); `hasRepeat` says
    // a repeat is stored, read or not, `stillRepeats` what a toast says of one, `readRecurrence` what it is.
    id: 'recurrence-null-check',
    pattern: /\brecurrence\s*[!=]==?\s*(?:null|undefined)\b|\b(?:null|undefined)\s*[!=]==?\s*[\w.]*\brecurrence\b/,
    scope: PRODUCT,
    allowed: ['packages/core/src/recurrence.ts'],
    owner: 'hasRepeat, stillRepeats and readRecurrence in packages/core/src/recurrence.ts',
  },
  {
    // [DATA-51] R-419, R-427: a stored repeat written out by hand (its JSON's text, or the object it is made from) where its
    // one writer builds it; five copies came back after a reviewer's item. The reader's own tests write raw forms on purpose.
    id: 'hand-written-recurrence',
    pattern: /"v":\s*1,\s*"rule"|\bv:\s*1,\s*rule:/,
    scope: [...PRODUCT, TESTS_TS],
    includeTests: true,
    allowed: [
      'packages/core/src/recurrence.ts',
      'packages/core/src/recurring.test.ts',
      'packages/core/src/stored-readers.test.ts',
    ],
    owner:
      'recurrenceText/storedRecurrence in packages/core/src/recurrence.ts (in core tests, repeatStored in testing.ts)',
  },
  {
    // [DATA-57]: whether a row is a done copy (`repeat_of` a text) or a series' own occurrence is read once, as SQL and as
    // code; never `repeat_of`'s type tested again. The forms: SQL's `typeof(t.repeat_of)`, code's `typeof row.repeat_of`.
    id: 'done-copy-read-by-hand',
    pattern: /\btypeof\s*\(?\s*(?:\w+\.)?repeat_of\b/,
    scope: PRODUCT,
    allowed: ['packages/core/src/done-copy-read.ts'],
    owner:
      'isCopySql/isCopyRow and ownOccurrenceSql/isOwnOccurrence in packages/core/src/done-copy-read.ts ([DATA-57])',
  },
];
