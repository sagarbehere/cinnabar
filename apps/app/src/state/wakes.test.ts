import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { WAKE_SYNC_BUDGET_MS, WAKE_WORDS } from '@cinnabar/core';
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import type { TakenWake, WakeShell } from '../tauri-wakes';
import type { AppState } from './app-state';
import { memoryLog } from '../dev-wakes';
import { measureFor, NO_MEASURE } from '../job-measure';
import { createWakes, diagnosticsReader, slowJobLogger } from './wakes';
import { MARKED, markedLines } from './testing';

// [UI-108] [UI-113] ADR 208: a background wake as the page runs it, against a fake shell, sync and timers.

function setUp(
  o: {
    taken?: boolean;
    relay?: string | null;
    paused?: boolean;
    plan?: () => Promise<void>;
    endsAtHeard?: boolean;
    /** How long before the shell called the page for the wake iOS woke the app (`TakenWake`'s age). */
    ageMs?: number;
  } = {},
) {
  let clock = 1000;
  const logged: string[] = [];
  const done: boolean[] = [];
  let pending = o.taken ?? true;
  let wake: ((w: TakenWake) => Promise<void>) | null = null;
  /** The shell's calls into the page (ADR 231), each settling when the page's wake is over. */
  const calls: Promise<void>[] = [];
  let ended: ((id: number) => void) | null = null;
  let kept = '';
  /** As the shell keeps it: the wake whose task it holds, by id (`background.rs`'s `Pending`), and the last id given. */
  let task: number | null = null;
  let lastId = 0;
  /** As `background.rs` calls the page: a waiting wake, once the page's function is in place. */
  const call = () => {
    if (!pending || !wake) return;
    pending = false;
    task = ++lastId;
    calls.push(wake({ id: task, ageMs: o.ageMs ?? 100 }));
  };
  const shell: WakeShell = {
    deviceState: async () => 'Low Power Mode off, thermal state nominal, protected data available',
    started: async () => {
      started.push('2240');
      return { os: 'iOS', build: '2240', system: 'Version 27.2.1 (Build 24B156)', model: 'iPhone18,2' };
    },
    ask: async () => void logged.push('ask'),
    alive: async (id) => void beats.push(id),
    detailed: (on) => void applied.push(on),
    // the shell ends only the task it keeps, and only for its own wake (review F1 of eea2497)
    done: async (id, success) => {
      if (id !== task) return;
      task = null;
      done.push(success);
    },
    ...lines(
      memoryLog({
        onLine: ({ step, detail }) => {
          logged.push(detail === undefined ? step : `${step} ${detail}`);
          if (step === 'heard' && o.endsAtHeard) iosEnds(); // iOS's expiry while the page writes its first line
        },
      }),
    ),
    read: async () => kept,
    clear: async () => void (kept = ''),
    upMs: () => 4210,
    onWake: async (listener) => {
      wake = listener;
      call(); // `request_wake`: a wake waiting as the page starts
    },
    onEnded: async (listener) => void (ended = listener),
  };
  const listeners: ((s: SyncStatus) => void)[] = [];
  const timers = new Set<() => void>();
  /** iOS's expiry: the shell ends the task it keeps, then (`told`) the page hears of it by its id, or doesn't yet (frozen). */
  const iosEnds = (told = true) => {
    const id = task;
    task = null;
    if (told && id !== null) ended?.(id);
  };
  const plans: string[] = [];
  const started: string[] = [];
  const beats: number[] = [];
  const applied: boolean[] = [];
  const localState = createMemoryLocalState();
  const toasts: string[] = [];
  const copied: string[] = [];
  const state = { wakeLog: null } as unknown as AppState;
  const wakes = createWakes({
    log: shell,
    wakes: shell,
    state,
    plan: o.plan ?? (async () => void plans.push('planned')),
    enqueueOrThrow: async (job) => job(),
    post: (job) => void job(),
    sync: () => (o.relay === null ? null : { relay: o.relay ?? 'wss://sync.example.com', paused: o.paused ?? false }),
    watchSyncStatus: (listener) => {
      listeners.push(listener);
      listener({ state: 'syncing' });
      return () => void listeners.splice(listeners.indexOf(listener), 1);
    },
    now: () => clock,
    timers: { set: (fn) => (timers.add(fn), fn), clear: (h) => void timers.delete(h as () => void) },
    copy: async (text) => void copied.push(text),
    toast: (m) => void toasts.push(m),
    timeOf: (at) => `t${at}`,
    version: 'Version 0.1.0 · Build 2240 (abc1234)',
    localState,
  });
  const settle = () => new Promise((r) => setTimeout(r));
  return {
    wakes,
    /** [UI-116] As Help → Diagnostics opens. */
    read: diagnosticsReader(state, shell),
    shell,
    logged,
    done,
    plans,
    toasts,
    copied,
    state,
    settle,
    listeners,
    advance: (ms: number) => void (clock += ms),
    now: () => clock,
    started,
    beats,
    applied,
    timers,
    status: (s: SyncStatus) => listeners.forEach((l) => l(s)),
    expireBudget: () => [...timers].forEach((fire) => fire()),
    iosEnds,
    /** The shell's `background-wake-ended` for wake `id`, reaching the page late (as a frozen page runs on). */
    endedLate: (id: number) => ended?.(id),
    wakeAgain: () => {
      pending = true;
      call();
    },
    calls,
    keep: (text: string) => void (kept = text),
  };
}

/** A log's writes alone: this shell keeps its own start, reading and clearing. */
const lines = ({ log, note, logTogether }: ReturnType<typeof memoryLog>) => ({ log, note, logTogether });

describe('a background wake (ADR 208)', () => {
  it('[UI-108] [UI-113] waits for a sync completed after the wake began, then plans in a job, tells iOS, and logs each step', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle();
    t.status({ state: 'synced', upToDateSince: 500 }); // up to date before the wake: not this wake's sync
    t.advance(3140);
    t.status({ state: 'synced', upToDateSince: 4000 });
    await t.settle();
    expect([t.logged, t.plans, t.done, t.listeners.length]).toEqual([
      [
        'heard 4.2',
        'sync 0.0\tstill syncing',
        'sync 0.0\tconnected, but no exchange since the wake',
        'synced 3.1',
        'planned',
      ], // [UI-113] ADR 208's second amendment: sync's steps with their times
      ['planned'],
      [true],
      0,
    ]);
  });

  it('[UI-108] ADR 231: the shell’s call into the page settles only once the wake is over, so the page is kept running until then', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle();
    let over = false;
    const held = t.calls[0]!.then(() => (over = true));
    await t.settle();
    expect([t.calls.length, over]).toEqual([1, false]); // waiting for sync: the call still held
    t.advance(1000);
    t.status({ state: 'synced', upToDateSince: 1500 });
    await t.settle();
    await held;
    expect([over, t.done]).toEqual([true, [true]]);
  });

  it('[UI-108] with sync not up to date within the budget, it plans with what it has', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle();
    t.expireBudget();
    await t.settle();
    expect([t.logged, t.plans, t.done, t.listeners.length]).toEqual([
      ['heard 4.2', 'sync 0.0\tstill syncing', 'unsynced still syncing', 'planned'],
      ['planned'],
      [true],
      0,
    ]);
  });

  it('[UI-113] the budget’s line says what sync was doing then: the last status it saw', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle();
    t.status({ state: 'lost', since: 900 });
    t.expireBudget();
    await t.settle();
    expect(t.logged).toEqual([
      'heard 4.2',
      'sync 0.0\tstill syncing',
      'sync 0.0\tthe connection was lost',
      'unsynced the connection was lost',
      'planned',
    ]);
  });

  it('[UI-113] ADR 208’s second amendment: when iOS ends the wake first, the page writes nothing more in its name and plans nothing', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle();
    t.advance(1200);
    t.status({ state: 'lost', since: 2000 });
    t.iosEnds(); // the shell logged its own line, with the seconds iOS gave
    t.expireBudget(); // a timer that would have fired: already cleared
    await t.settle();
    expect([t.logged, t.plans, t.done]).toEqual([
      ['heard 4.2', 'sync 0.0\tstill syncing', 'sync 1.2\tthe connection was lost'],
      [],
      [], // iOS's expiry already ended the task: the page's `done` ends nothing
    ]);
  });

  it('[UI-113] a wait frozen with the app runs on later, by the clock past iOS’s most: no late "Not up to date" line, no plan', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle();
    t.advance(70 * 60_000); // iOS suspended the app; it runs again 70 minutes on, before the expiry's event reaches the page
    t.expireBudget();
    await t.settle();
    expect([t.logged, t.plans, t.done]).toEqual([['heard 4.2', 'sync 0.0\tstill syncing'], [], [false]]); // review F4 of 1ede575: a task still kept is ended
  });

  it('[UI-108] [UI-113] ADR 208 decision 15: a wait run on 27 s after iOS woke the app is over, counted from the waking, not from when the page took it', async () => {
    const late = setUp({ ageMs: 3000 }); // the page had to load first: it took the wake 3 s after iOS woke the app
    late.wakes.start();
    await late.settle();
    late.advance(WAKE_SYNC_BUDGET_MS + 4500); // frozen; it runs on 24.5 s after it took the wake, 27.5 s after the waking
    late.expireBudget();
    await late.settle();
    expect([late.logged, late.plans, late.done]).toEqual([['heard 4.2', 'sync 0.0\tstill syncing'], [], [false]]);

    const inTime = setUp({ ageMs: 3000 }); // the budget's 20 s end, 23 s after the waking: the wake goes on
    inTime.wakes.start();
    await inTime.settle();
    inTime.advance(WAKE_SYNC_BUDGET_MS);
    inTime.expireBudget();
    await inTime.settle();
    expect([inTime.plans, inTime.done]).toEqual([['planned'], [true]]);
  });

  it('[UI-113] review F3 of 1ede575: iOS ending the wake before the wait began (as the page wrote its first line) still ends it', async () => {
    const t = setUp({ endsAtHeard: true });
    t.wakes.start();
    await t.settle();
    expect([t.logged, t.plans, t.done]).toEqual([['heard 4.2'], [], []]);
  });

  it('[UI-108] a device that doesn’t sync, or is paused, waits for nothing', async () => {
    for (const o of [{ relay: null }, { paused: true }]) {
      const t = setUp(o);
      t.wakes.start();
      await t.settle();
      expect([t.logged, t.done]).toEqual([['heard 4.2', 'local', 'planned'], [true]]);
    }
  });

  it('[UI-108] no wake waiting: nothing runs; one that comes later while the page runs is heard', async () => {
    const t = setUp({ taken: false, relay: null });
    t.wakes.start();
    await t.settle();
    expect(t.logged).toEqual([]);
    t.wakeAgain();
    await t.settle();
    expect([t.logged, t.done]).toEqual([['heard 4.2', 'local', 'planned'], [true]]);
  });

  it('[UI-113] a plan that fails is logged by its type and its cause’s, never their messages (ADR 232 decision 7), and iOS told, never thrown', async () => {
    const t = setUp({
      relay: null,
      plan: async () => {
        throw new Error('the OS refused “Call Anna”', { cause: { type: 'NotAllowed' } });
      },
    });
    t.wakes.start();
    await t.settle();
    expect([t.logged, t.done]).toEqual([['heard 4.2', 'local', 'failed Error ← NotAllowed'], [false]]);
  });

  it('[UI-113] ADR 232 decision 7: a wake of each outcome on a marked account writes no user text: up to date, out of time, failed, ended by iOS, not syncing', async () => {
    const marked = new Error(`couldn’t plan “${MARKED.title}” for ${MARKED.relay} (${MARKED.phrase})`, {
      cause: new TypeError(MARKED.notes),
    });
    const outcomes = [
      async () => {
        const t = setUp({ relay: MARKED.relay });
        t.wakes.start();
        await t.settle();
        t.status({ state: 'failed', problem: 'other', detail: 'TransportError' }); // storage's: the error's type
        t.status({ state: 'synced', upToDateSince: t.now() + 1 });
        await t.settle();
        return t.logged;
      },
      async () => {
        const t = setUp({ relay: MARKED.relay });
        t.wakes.start();
        await t.settle();
        t.expireBudget();
        await t.settle();
        return t.logged;
      },
      async () => {
        const t = setUp({ relay: MARKED.relay, plan: () => Promise.reject(marked) });
        t.wakes.start();
        await t.settle();
        t.status({ state: 'synced', upToDateSince: t.now() + 1 });
        await t.settle();
        return t.logged;
      },
      async () => {
        const t = setUp({ relay: MARKED.relay, endsAtHeard: true });
        t.wakes.start();
        await t.settle();
        return t.logged;
      },
      async () => {
        const t = setUp({ relay: null, plan: () => Promise.reject(marked) });
        t.wakes.start();
        await t.settle();
        return t.logged;
      },
    ];
    const logs = [];
    for (const run of outcomes) logs.push(await run());
    expect(logs.map((l) => l.length > 0)).toEqual([true, true, true, true, true]); // each wake wrote its lines
    expect(logs.flatMap((l) => l.filter((line) => line.startsWith('failed')))).toEqual([
      'failed Error ← TypeError',
      'failed Error ← TypeError',
    ]);
    expect(logs.flatMap((l) => markedLines(l.join('\n')))).toEqual([]);
  });

  it('[UI-108] going to the background asks iOS for a wake', () => {
    const t = setUp();
    t.wakes.hidden();
    expect(t.logged).toEqual(['ask']);
  });

  it('[UI-108] review F1 of eea2497: a wake frozen past its end, run on by the next wake, ends nothing of the next one’s', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle(); // wake 1 waits for sync
    t.iosEnds(false); // iOS ends wake 1 and suspends the app before the page hears of it
    t.advance(60 * 60_000);
    t.wakeAgain(); // iOS starts wake 2, which runs the frozen page again
    await t.settle();
    t.endedLate(1); // wake 1's event, delivered now: it ends wake 1, never wake 2 (review N1 of 4655e59)
    t.expireBudget(); // wake 1's timer (past iOS's most: over) and wake 2's (its budget)
    await t.settle();
    expect([t.plans, t.done]).toEqual([['planned'], [true]]); // wake 2 planned and was told done; wake 1 ended nothing
  });

  it('[UI-113] review N2 of 4655e59: a wake the shell replaced with a newer one writes nothing more, and plans once', async () => {
    const t = setUp();
    t.wakes.start();
    await t.settle(); // wake 1 waits for sync
    t.wakeAgain(); // iOS starts wake 2 before wake 1 ended: the shell ends wake 1's task
    await t.settle();
    t.advance(1000);
    t.status({ state: 'synced', upToDateSince: 1500 });
    await t.settle();
    expect([t.logged.filter((l) => l.startsWith('synced')).length, t.plans, t.done]).toEqual([1, ['planned'], [true]]);
  });

  it('[UI-108] review F2 of eea2497: iOS ending the wake during the plan leaves no "Reminders planned" after its line', async () => {
    let t: ReturnType<typeof setUp> | null = null;
    t = setUp({ plan: async () => t?.iosEnds() });
    t.wakes.start();
    await t.settle();
    t.expireBudget();
    await t.settle();
    expect([t.logged.at(-1), t.done]).toEqual(['unsynced still syncing', []]);
  });

  it('[UI-116] Help → Diagnostics shows the summary in its own place and the log newest first; [UI-113] Copy copies it oldest first and says so', async () => {
    const t = setUp();
    t.keep(['{"at":1,"step":"asked"}', '{"at":2,"step":"woken"}'].join('\n'));
    expect(t.wakes.shown()).toEqual({ summary: [], lines: [] });
    await t.read();
    expect(t.wakes.shown()).toEqual({
      summary: ['Background wakes on builds before these lines (since t2): 1. Not up to date: 1 (not ended yet 1).'], // ADR 232 decision 3
      lines: [`t2 · iOS woke ${APP_DISPLAY_NAME} in the background`, 't1 · Asked iOS for a background wake'],
    });
    t.wakes.copy();
    await t.settle();
    expect([t.copied[0]?.split('\n').slice(0, 3), t.toasts]).toEqual([
      [
        `${APP_DISPLAY_NAME} Version 0.1.0 · Build 2240 (abc1234) · Detailed timing off · copied t${t.now()}`,
        'Background wakes on builds before these lines (since t2): 1. Not up to date: 1 (not ended yet 1).',
        't1 · Asked iOS for a background wake',
      ],
      [WAKE_WORDS.copied],
    ]); // before the start, the shell's facts aren't known: the version alone
  });

  it('[UI-113] ADR 232 decision 3: while a wake runs the page tells the shell each second; once it is over, no more', async () => {
    const t = setUp(); // sync not up to date: the wake waits
    t.wakes.start();
    await t.settle();
    expect(t.beats).toEqual([1]);
    const [beat] = [...t.timers]; // the beat's timer, armed before the wait's budget
    beat!();
    await t.settle();
    expect(t.beats).toEqual([1, 1]); // a second, a second later
    t.status({ state: 'synced', upToDateSince: t.now() + 1 });
    await t.settle();
    expect([t.done, t.beats.length]).toEqual([[true], 2]);
    for (const tick of [...t.timers]) tick(); // a beat left armed would beat again
    await t.settle();
    expect(t.beats.length).toBe(2);
  });

  it('[UI-113] ADR 232 decision 2: the start writes which build started; the copy’s header then names the build, the system and the model', async () => {
    const t = setUp({ relay: null });
    t.wakes.logStart();
    await t.settle();
    expect(t.started).toEqual(['2240']);
    await t.read();
    t.wakes.copy();
    await t.settle();
    expect(t.copied[0]?.split('\n')[0]).toBe(
      `${APP_DISPLAY_NAME} Version 0.1.0 · Build 2240 (abc1234) · iOS 27.2.1 (24B156) · iPhone18,2 · Detailed timing off · copied t${t.now()}`,
    );
  });

  it('[UI-113] Clear empties the log on this device, shows it empty at once, and says so', async () => {
    const t = setUp();
    t.keep('{"at":1,"step":"asked"}');
    await t.read();
    await t.wakes.clear(); // inside its command's job now: awaited as the job awaits it
    await t.settle();
    expect([t.wakes.shown()?.lines, t.toasts]).toEqual([[], [WAKE_WORDS.cleared]]);
    await t.read(); // as the page opens again: the shell's file is empty too
    expect(t.wakes.shown()?.lines).toEqual([]);
  });

  it('[UI-113] ADR 223: a slow job writes its busy line to the log, a quick one none; without a shell, and nothing else listening, nothing is measured (ADR 226)', async () => {
    const t = setUp();
    const measure = measureFor([slowJobLogger(t.shell)], () => 0);
    measure.begin();
    await measure.timed('the outline', async () => undefined);
    measure.end('Quick', false);
    measure.begin();
    await measure.timed('the outline', async () => undefined);
    measure.end('The minute', true);
    await t.settle();
    expect(t.logged).toHaveLength(1);
    expect(t.logged[0]).toMatch(/^busy \d+\.\d\u00a0s: The minute$/); // a step under a tenth of a second isn't named
    expect(measureFor([slowJobLogger(null)], () => 0)).toBe(NO_MEASURE);
  });

  it('[UI-113] ADR 224’s amendment: a slow job’s busy line, then every stage’s lines over its span', async () => {
    const t = setUp();
    let span: [number, number] | null = null;
    const collect = async () => ({
      between: (from: number, to: number) => {
        span = [from, to];
        return {
          requests: [],
          deliveries: [],
          gaps: [],
          locks: [{ name: 'local-state', in: 'page', requestedAt: from + 100, grantedAt: from + 1_100 }],
        };
      },
      missing: ['database' as const],
    });
    const measure = measureFor(
      [slowJobLogger(t.shell, { eventsSince: () => [], collect, detailed: () => true })],
      () => 0,
    );
    measure.begin();
    measure.end('Open the view', true);
    await t.settle();
    expect(t.logged[0]).toMatch(/^busy \d+\.\d\u00a0s: Open the view$/); // written at once, before the collection
    expect(t.logged.slice(1)).toEqual([
      expect.stringMatching(
        /^trace The database’s requests: 0 from the start of “Open the view” to \+\d+\.\d\u00a0s; none slow$/,
      ),
      'trace Evolu’s messages delivered late: none',
      'trace Threads not running: none',
      'trace Locks granted late: +0.1 local-state for the page after 1000\u00a0ms',
      'trace Not collected: the database worker didn’t answer in time',
    ]);
    expect(span![1] - span![0]).toBeGreaterThanOrEqual(0);
  });

  it('[UI-113] ADR 224’s amendment, ADR 232 decision 5: with Detailed timing, a job of 0.4 s or more is written though it showed no “Working…”; without, only a job that showed it', async () => {
    const t = setUp();
    let on = true;
    const collect = async () => ({
      between: () => ({ requests: [], deliveries: [], gaps: [], locks: [] }),
      missing: [],
    });
    const listener = slowJobLogger(t.shell, { eventsSince: () => [], collect, detailed: () => on })!;
    const job = (ms: number, slow = false) => ({
      name: `Open the view ${ms}`,
      ms,
      hiddenMs: 0,
      steps: new Map(),
      slow,
    });
    listener.ended(job(399));
    listener.ended(job(600));
    await t.settle();
    expect(t.logged.filter((l) => l.startsWith('busy'))).toEqual(['busy 0.6\u00a0s: Open the view 600']);
    on = false;
    listener.ended(job(700));
    listener.ended(job(1_200, true));
    await t.settle();
    expect(t.logged.filter((l) => l.startsWith('busy')).slice(1)).toEqual(['busy 1.2\u00a0s: Open the view 1200']);
  });
});
