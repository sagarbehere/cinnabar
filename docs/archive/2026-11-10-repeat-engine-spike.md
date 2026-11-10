# The repeat engine spike (ADR 200 decision 35), 2026-11-10

Not required reading. The result is in ADR 200 decision 35; this keeps the spike's code for unit 7a, which builds the engine in core from it (with its own tests: the code below was run, not reviewed).

**Method.** rrule.js 2.8.1 installed in a scratch folder outside the repo (`npm i rrule@2.8.1 --ignore-scripts`), never added to it. `compare.ts` ran both engines on 20,000 cases from unit 5's `ruleArb` (`packages/core/src/arbitraries.ts`; intervals up to 60 for weeks, months and years), a start date from 2020 to 2035 and a `notBefore` from 30 days before the start to 900 after: 0 disagreements. Sizes by esbuild (`--bundle --minify --format=esm`): rrule.js 45,976 bytes (13,614 gzipped), ours 1,541. Timing, 1,000 calls, three years late: daily 594 ms ours / 2,743 ms rrule.js; Mon, Wed, Fri 481 / 647; the last Friday 14 / 162.

**Semantics as spiked** (decisions 20, 23): `start` is the anchor's date (from schedule) or the day of completing (from completion); periods count from `start`'s day, week (by `WKST`), month or year, so only INTERVAL keeps a phase; `start` itself is never an occurrence; a day a month or year lacks is skipped; past `UNTIL` there is none; ten years past the later of `start` and `notBefore` with none, there is none.

## engine.ts

```ts
// Spike (ADR 200 decision 35): our own engine over the closed rule set. Floating dates only.
import { addDays, startOfWeek, weekday, type IsoDate } from '/Users/sagar/experiments/cinnabar/packages/filter/src/index.ts';
import { WEEKDAYS, inMonthOrder, inWeekOrder, type RepeatRule, type Weekday } from '/Users/sagar/experiments/cinnabar/packages/core/src/repeat-rule.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthLength = (y: number, m: number) => (m === 2 ? (isLeap(y) ? 29 : 28) : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] as number);
const isoWeekday = (d: Weekday) => WEEKDAYS.indexOf(d) + 1;

/** The days of month (y, m) a monthly rule names, ascending. */
function monthDays(rule: Extract<RepeatRule, { freq: 'monthly' }>, y: number, m: number): number[] {
  const len = monthLength(y, m);
  if (rule.on.kind === 'days') return inMonthOrder(rule.on.days).map((d) => (d === -1 ? len : d)).filter((d) => d <= len).filter((d, i, a) => a.indexOf(d) === i).sort((a, b) => a - b);
  const first = weekday(iso(y, m, 1));
  const firstDay = 1 + ((isoWeekday(rule.on.weekday) - first + 7) % 7);
  const day = rule.on.nth === -1 ? firstDay + 7 * Math.floor((len - firstDay) / 7) : firstDay + 7 * (rule.on.nth - 1);
  return day <= len ? [day] : [];
}

/** Each period's dates, ascending, period by period from start's; the period's first day for the horizon. */
function* periods(rule: RepeatRule, start: IsoDate): Generator<{ from: IsoDate; dates: IsoDate[] }> {
  const [y, m] = start.split('-').map(Number) as [number, number];
  for (let p = 0; ; p++) {
    switch (rule.freq) {
      case 'daily': {
        const d = addDays(start, p * rule.interval);
        yield { from: d, dates: [d] };
        break;
      }
      case 'weekly': {
        const ws = addDays(startOfWeek(start, isoWeekday(rule.weekStart)), 7 * rule.interval * p);
        const dates = inWeekOrder(rule.days, rule.weekStart).map((d) => addDays(ws, (isoWeekday(d) - isoWeekday(rule.weekStart) + 7) % 7));
        yield { from: ws, dates };
        break;
      }
      case 'monthly': {
        const k = m - 1 + rule.interval * p;
        const yy = y + Math.floor(k / 12);
        const mm = (k % 12) + 1;
        yield { from: iso(yy, mm, 1), dates: monthDays(rule, yy, mm).map((d) => iso(yy, mm, d)) };
        break;
      }
      case 'yearly': {
        const yy = y + rule.interval * p;
        yield { from: iso(yy, 1, 1), dates: rule.day <= monthLength(yy, rule.month) ? [iso(yy, rule.month, rule.day)] : [] };
        break;
      }
    }
  }
}

const TEN_YEARS = 3653;

export interface Next { date: IsoDate; skipped: number }

/**
 * The first occurrence after `start` that is on or after `notBefore`, and how many came between; null when there is
 * none (past UNTIL, or none within ten years of the later of the two). COUNT is the caller's (checked against repeat_done).
 */
export function nextOccurrence(rule: RepeatRule, start: IsoDate, notBefore: IsoDate): Next | null {
  const horizon = addDays(notBefore > start ? notBefore : start, TEN_YEARS);
  const until = rule.end?.kind === 'until' ? rule.end.date : null;
  let skipped = 0;
  for (const { from, dates } of periods(rule, start)) {
    if (from > horizon) return null;
    for (const d of dates) {
      if (d <= start) continue;
      if (until !== null && d > until) return null;
      if (d >= notBefore) return { date: d, skipped };
      skipped++;
    }
  }
  return null;
}
```

## compare.ts

```ts
// Spike: our engine against rrule.js on generated rules of the closed set, and on ADR 200's worked examples.
import fc from '/Users/sagar/experiments/cinnabar/node_modules/fast-check/lib/fast-check.js';
import { RRule, datetime, type Weekday as RWeekday } from '/private/tmp/claude-501/-Users-sagar-experiments-cinnabar/8486fe2e-2226-4b40-8657-0cc4ee85e67e/scratchpad/rrule-pkg/node_modules/rrule/dist/esm/index.js';
import { ruleArb } from '/Users/sagar/experiments/cinnabar/packages/core/src/arbitraries.ts';
import { readRule, writeRule, type RepeatRule } from '/Users/sagar/experiments/cinnabar/packages/core/src/repeat-rule.ts';
import { addDays } from '/Users/sagar/experiments/cinnabar/packages/filter/src/index.ts';
import { nextOccurrence, type Next } from './engine.ts';

const RW: Record<string, RWeekday> = { MO: RRule.MO, TU: RRule.TU, WE: RRule.WE, TH: RRule.TH, FR: RRule.FR, SA: RRule.SA, SU: RRule.SU };
const FREQ = { daily: RRule.DAILY, weekly: RRule.WEEKLY, monthly: RRule.MONTHLY, yearly: RRule.YEARLY };
const dt = (d: string) => { const [y, m, dd] = d.split('-').map(Number) as [number, number, number]; return datetime(y, m, dd); };
const isoOf = (d: Date) => d.toISOString().slice(0, 10);

function rruleOf(rule: RepeatRule, start: string): RRule {
  const o: Record<string, unknown> = { freq: FREQ[rule.freq], interval: rule.interval, dtstart: dt(start) };
  if (rule.freq === 'weekly') { o.wkst = RW[rule.weekStart]; o.byweekday = rule.days.map((d) => RW[d]); }
  if (rule.freq === 'monthly') {
    if (rule.on.kind === 'days') o.bymonthday = [...rule.on.days];
    else o.byweekday = [RW[rule.on.weekday]!.nth(rule.on.nth)];
  }
  if (rule.freq === 'yearly') { o.bymonth = rule.month; o.bymonthday = rule.day; }
  if (rule.end?.kind === 'until') o.until = dt(rule.end.date);
  return new RRule(o);
}

function theirs(rule: RepeatRule, start: string, notBefore: string): Next | null {
  const r = rruleOf(rule, start);
  const horizon = dt(addDays(notBefore > start ? notBefore : start, 3653));
  const next = r.after(dt(addDays(notBefore > start ? notBefore : addDays(start, 1), -1)), false);
  const nb = notBefore > start ? notBefore : addDays(start, 1);
  const first = r.after(dt(addDays(nb, -1)), false);
  void next;
  if (!first || first > horizon) return null;
  const skipped = r.between(dt(start), dt(nb), false).length;
  return { date: isoOf(first), skipped };
}

const day = fc.date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2035-12-31T00:00:00Z'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));
const smallRule = ruleArb.filter((r) => r.interval <= 60 || r.freq === 'daily');
let n = 0;
const disagreements: string[] = [];
const t0 = performance.now();
fc.assert(fc.property(smallRule, day, fc.integer({ min: -30, max: 900 }), (rule, start, late) => {
  const notBefore = addDays(start, late);
  const ours = nextOccurrence(rule, start, notBefore);
  const them = theirs(rule, start, notBefore);
  n++;
  if (JSON.stringify(ours) !== JSON.stringify(them) && disagreements.length < 15) disagreements.push(`${writeRule(rule)} start ${start} notBefore ${notBefore}: ours ${JSON.stringify(ours)} rrule ${JSON.stringify(them)}`);
}), { numRuns: 20000 });
console.log(`${n} cases in ${Math.round(performance.now() - t0)} ms; ${disagreements.length} disagreements shown`);
for (const d of disagreements) console.log(' ', d);

// ADR 200 decision 23's worked examples (from completion: start = the day of completing).
const ex: [string, string, string][] = [
  ['FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=MO,TH', '2026-11-09', '2026-11-12'],
  ['FREQ=DAILY;INTERVAL=3', '2026-11-11', '2026-11-14'],
  ['FREQ=MONTHLY;BYMONTHDAY=1', '2026-11-20', '2026-12-01'],
  ['FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=TU', '2026-11-11', '2026-11-24'],
  ['FREQ=MONTHLY;BYMONTHDAY=31', '2026-01-31', '2026-03-31'],
  ['FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29', '2024-02-29', '2028-02-29'],
  ['FREQ=MONTHLY;BYDAY=5FR', '2026-01-30', '2026-05-29'],
  ['FREQ=MONTHLY;BYDAY=-1FR', '2026-11-27', '2026-12-25'],
];
for (const [text, start, want] of ex) {
  const rule = readRule(text)!;
  const o = nextOccurrence(rule, start, addDays(start, 1));
  const t = theirs(rule, start, addDays(start, 1));
  console.log(`${text} after ${start}: ours ${o?.date} rrule ${t?.date} want ${want}`);
}
// A rule with no occurrence in ten years: every 20 years on 29 Feb from 2025 (2045, …: not leap until 2065? check).
console.log('no occurrence:', nextOccurrence(readRule('FREQ=YEARLY;INTERVAL=7;BYMONTH=2;BYMONTHDAY=29')!, '2025-03-01', '2025-03-02'));
// Speed: a daily rule completed 3 years late, and a weekly one.
for (const text of ['FREQ=DAILY', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE,FR', 'FREQ=MONTHLY;BYDAY=-1FR']) {
  const rule = readRule(text)!;
  const a = performance.now(); for (let i = 0; i < 1000; i++) nextOccurrence(rule, '2023-01-01', '2026-01-01'); const ours = performance.now() - a;
  const b = performance.now(); for (let i = 0; i < 1000; i++) theirs(rule, '2023-01-01', '2026-01-01'); const them = performance.now() - b;
  console.log(`${text}, 3 years late, 1000×: ours ${Math.round(ours)} ms, rrule ${Math.round(them)} ms`);
}
```
