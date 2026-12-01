// [UI-113] ADR 232 decision 3: background refresh measured as a whole, from the log's own lines (never a second record
// that could disagree with them): one line at the end of each wake, saying how it went in the time iOS gave, and a summary
// of every wake the log holds, per build, newest first.
import { groupBy } from './group-by';
import { kindOf, loadedFirst, seconds, secondsText, wakeLines, WAKE_SYNC_BUDGET_MS, type WakeEntry } from './wake-log';

/** How a wake ended: the page told iOS it was done, iOS's expiry, or the shell's own end at 27 s. */
type WakeEnd = 'done' | 'ios' | 'cinnabar';

/** One wake, as its lines tell it. */
interface WakeOutcome {
  /** The kind iOS woke it for, and any kind joined to it; none for a line written before ADR 231. */
  kinds: string[];
  /** When iOS woke the app (the shell's `woken`), in milliseconds since the epoch. */
  at: number;
  /** Whether the page had to load for it: null when its `heard` line didn't say. */
  loadedFirst: boolean | null;
  /** Sync: up to date after `ms`, or not, with what it was doing then, or not syncing; null when the wake ended first. */
  sync: { upToDate: true; ms: number } | { upToDate: false; doing: string } | { local: true } | null;
  planned: boolean;
  /** How it ended, and after how long by the shell's clock (`done`: from the `woken` line's time); null: not yet. */
  end: { by: WakeEnd; ms: number } | null;
  /** The wake's failure, if it had one. */
  failed: string | null;
  /** When the page last ran in a wake iOS or the shell ended (the shell's `paused`): seconds, or '' for never. */
  pausedAt: string | null;
  /** The build that ran it (the last `started` line before it), null before any. */
  build: string | null;
  /** The index of its last line in the log, after which its line is shown. */
  last: number;
}

/** What a line of a wake's own tells of it; a line no handler names (a slow job's, a plan's) isn't the wake's. */
const TAKES: Partial<Record<WakeEntry['step'], (w: WakeOutcome, e: WakeEntry) => void>> = {
  heard: (w, e) => void (w.loadedFirst = loadedFirst(e, w.at)),
  joined: (w, e) => {
    const { kind } = kindOf(e.detail ?? '');
    if (kind) w.kinds.push(kind);
  },
  synced: (w, e) => void (w.sync = { upToDate: true, ms: Number(e.detail) * 1000 }),
  unsynced: (w, e) => void (w.sync = { upToDate: false, doing: e.detail ?? '' }),
  local: (w) => void (w.sync = { local: true }),
  planned: (w) => void (w.planned = true),
  failed: (w, e) => void (w.failed = e.detail ?? ''),
  done: (w, e) => void (w.end = { by: 'done', ms: e.at - w.at }),
  expired: (w, e) => void (w.end = { by: 'ios', ms: Number(e.detail) * 1000 }),
  ended: (w, e) => void (w.end = { by: 'cinnabar', ms: e.at - w.at }),
  paused: (w, e) => void (w.pausedAt = e.detail ?? ''),
};

/** [UI-113] The steps a wake's summary reads: every other step's line, in a wake or not, is passed over (ADR 243). */
export const SUMMARY_STEPS: ReadonlySet<WakeEntry['step']> = new Set([
  'started',
  'woken',
  ...Object.keys(TAKES),
] as WakeEntry['step'][]);

/** A wake as its `woken` line begins it. */
const begun = (e: WakeEntry, i: number, build: string | null): WakeOutcome => {
  const { kind } = kindOf(e.detail ?? '');
  const none = { loadedFirst: null, sync: null, planned: false, end: null, failed: null, pausedAt: null };
  return { kinds: kind ? [kind] : [], at: e.at, ...none, build, last: i };
};

/** [UI-113] Every wake the log holds, oldest first, with how it went. */
export function wakeOutcomes(entries: readonly WakeEntry[]): WakeOutcome[] {
  const out: WakeOutcome[] = [];
  let build: string | null = null;
  entries.forEach((e, i) => {
    if (e.step === 'started') build = e.detail ?? null;
    else if (e.step === 'woken') out.push(begun(e, i, build));
    else {
      const w = out.at(-1);
      const take = TAKES[e.step];
      // a wake's lines end with it: once ended, only the shell's word on the page is its (a later failure is another's)
      if (!w || !take || (w.end && e.step !== 'paused')) return;
      take(w, e);
      w.last = i;
    }
  });
  return out;
}

/** The wake's sync in words: "up to date after 0.7 s", "not up to date at 20 s (still syncing)", "not syncing". */
function syncWords(w: WakeOutcome): string {
  const s = w.sync;
  if (s === null) return 'not up to date when it ended';
  if ('local' in s) return 'not syncing';
  if (s.upToDate) return `up to date after ${seconds(s.ms)}`;
  return `not up to date at ${secondsText(WAKE_SYNC_BUDGET_MS / 1000)}${s.doing ? ` (${s.doing})` : ''}`;
}

const END_WORDS: Record<WakeEnd, (ms: number) => string> = {
  done: (ms) => `done at ${seconds(ms)}`,
  ios: (ms) => `iOS ended it at ${seconds(ms)}`,
  cinnabar: (ms) => `ended by the app at ${seconds(ms)}`,
};

/**
 * [UI-113] ADR 232 decision 3: a wake's line, as it ended: "Wake (refresh; the app already loaded): up to date after
 * 0.7 s, reminders planned, done at 1.1 s", or "Wake (processing; the app loaded first): not up to date when it ended,
 * iOS ended it at 25.6 s; the page last ran at 0.9 s".
 */
export function wakeOutcomeLine(w: WakeOutcome): string {
  const loaded = w.loadedFirst === null ? [] : [w.loadedFirst ? 'the app loaded first' : 'the app already loaded'];
  const kinds = w.kinds.length ? [w.kinds.join(' and ')] : [];
  const head = [...kinds, ...loaded].join('; ');
  const parts = [
    syncWords(w),
    ...(w.planned ? ['reminders planned'] : []),
    ...(w.failed !== null ? [`failed: ${w.failed}`] : []),
    ...(w.end ? [END_WORDS[w.end.by](w.end.ms)] : ['not ended yet']),
  ];
  const paused =
    w.pausedAt === null
      ? ''
      : w.pausedAt
        ? `; the page last ran at ${secondsText(w.pausedAt)}`
        : '; the page didn’t run';
  return `Wake${head ? ` (${head})` : ''}: ${parts.join(', ')}${paused}`;
}

/** The middle of sorted numbers. */
const median = (sorted: readonly number[]): number =>
  sorted.length % 2
    ? sorted[(sorted.length - 1) / 2]!
    : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;

/** How a wake not up to date ended, in one word each: its failure first, then who ended it, then what it did. */
function missedAs(w: WakeOutcome): string {
  if (w.failed !== null) return 'failed';
  if (w.end === null) return 'not ended yet';
  if (w.end.by === 'ios') return 'iOS ended';
  if (w.end.by === 'cinnabar') return 'the app ended';
  return w.planned ? 'planned without it' : 'ended unplanned';
}
const MISSED_ORDER = ['iOS ended', 'the app ended', 'planned without it', 'failed', 'ended unplanned', 'not ended yet'];

/** "iOS ended 1, the app ended 1": how the wakes not up to date ended, each wake counted once, in a fixed order. */
function notUpToDateWords(missed: readonly WakeOutcome[]): string {
  const counts = groupBy(missed, missedAs);
  const words = MISSED_ORDER.filter((what) => counts.has(what)).map((what) => `${what} ${counts.get(what)!.length}`);
  const paused = missed.filter((w) => w.pausedAt !== null).length;
  return [words.join(', '), ...(paused ? [`the page stopped in ${paused}`] : [])].join('; ');
}

const isUpToDate = (w: WakeOutcome): boolean => w.sync !== null && 'upToDate' in w.sync && w.sync.upToDate;
const isMissed = (w: WakeOutcome): boolean => w.sync === null || ('upToDate' in w.sync && !w.sync.upToDate);

/** One build's line of the summary. */
function buildLine(build: string | null, wakes: readonly WakeOutcome[], timeOf: (at: number) => string): string {
  const synced = wakes.filter(isUpToDate);
  const missed = wakes.filter(isMissed);
  const times = synced.map((w) => (w.sync as { ms: number }).ms).sort((a, b) => a - b);
  const loaded = wakes.filter((w) => w.loadedFirst === true);
  const which = build ? `build ${build}` : 'builds before these lines';
  return [
    `Background wakes on ${which} (since ${timeOf(wakes[0]!.at)}): ${wakes.length}.`,
    ...(synced.length
      ? [`Up to date: ${synced.length} (median ${seconds(median(times))}, slowest ${seconds(times.at(-1)!)}).`]
      : []),
    ...(missed.length ? [`Not up to date: ${missed.length} (${notUpToDateWords(missed)}).`] : []),
    ...(loaded.length
      ? [`The app loaded first: ${loaded.length}, up to date in ${loaded.filter(isUpToDate).length}.`]
      : []),
  ].join(' ');
}

/**
 * [UI-113] ADR 232 decision 3: the summary of every wake the log holds, a line per build, newest first: "Background
 * wakes on build 2240 (since 25 Nov 10:12): 14. Up to date: 12 (median 0.7 s, slowest 4.2 s). Not up to date: 2 (iOS
 * ended 1, planned without it 1; the page stopped in 1). The app loaded first: 3, up to date in 2." A device that
 * doesn't sync counts its wakes, none up to date or not. None: no line.
 */
export function wakeSummaryLines(entries: readonly WakeEntry[], timeOf: (at: number) => string): string[] {
  const byBuild = groupBy(wakeOutcomes(entries), (w) => w.build);
  return [...byBuild].reverse().map(([build, wakes]) => buildLine(build, wakes, timeOf));
}

/**
 * [UI-113] The log as *Diagnostics* shows and copies it, oldest first: `wakeLines`' lines, each ended wake's line after
 * its last (ADR 232 decision 3), at that line's time.
 */
export function diagnosticLines(entries: readonly WakeEntry[], timeOf: (at: number) => string): string[] {
  const after = new Map<number, string>();
  for (const w of wakeOutcomes(entries))
    if (w.end) after.set(w.last, `${timeOf(entries[w.last]!.at)} · ${wakeOutcomeLine(w)}`);
  return wakeLines(entries, timeOf).flatMap((line, i) => [line, ...(after.has(i) ? [after.get(i)!] : [])]);
}
