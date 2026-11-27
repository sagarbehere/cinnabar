import { createPageLife } from './page-life';
import { describe, expect, it } from 'vitest';
import type { LocalState, StorageAdapter } from '@cinnabar/storage/adapter';
import {
  heardHiding,
  jobMeasure,
  measuredLocalState,
  measuredNotifier,
  measuredStorage,
  measureFor,
  NO_MEASURE,
  type JobListener,
  type SlowJob,
} from './job-measure';
import type { Notifier } from './notifier';

// [UI-113] ADR 223's amendment (2026-11-23): what a job waits on, wherever it waits, and how long the app was hidden.

function clocked() {
  let at = 0;
  let hiddenAt: number | null = null;
  const jobs: SlowJob[] = [];
  const measure = jobMeasure({
    now: () => at,
    listeners: [{ ended: ({ slow, ...j }) => void (slow && jobs.push(j)) }],
    hiddenAt: () => hiddenAt,
  });
  /** The page hidden: its time kept by the page's life, then the measure told, as `page-life.ts` does. */
  const hide = () => ((hiddenAt = at), measure.hidden());
  return { measure, jobs, hide, lifeHides: () => void (hiddenAt = at), pass: (ms: number) => void (at += ms) };
}

describe('the job measure (ADR 223)', () => {
  it('[UI-113] a slow job is reported with each label’s time and count; a quick one is not; outside a job a step only runs', async () => {
    const t = clocked();
    expect(await t.measure.timed('outside', async () => 'ran')).toBe('ran');
    t.measure.begin();
    await t.measure.timed('the database', async () => t.pass(400));
    await t.measure.timed('the database', async () => t.pass(100));
    t.measure.end('Quick', false);
    t.measure.begin();
    await t.measure.timed('iOS: permission', async () => t.pass(1_500));
    t.measure.end('Plan reminders', true);
    expect(t.jobs.map((j) => ({ ...j, steps: [...j.steps] }))).toEqual([
      { name: 'Plan reminders', ms: 1_500, hiddenMs: 0, steps: [['iOS: permission', { ms: 1_500, count: 1 }]] },
    ]);
  });

  it('ADR 226: every listener hears every job begin and end, quick or slow; with none, `measureFor` measures nothing', () => {
    const heard: string[] = [];
    const listener = (tag: string): JobListener => ({
      begun: () => void heard.push(`${tag} begun`),
      ended: (j) => void heard.push(`${tag} ${j.name} ${j.slow ? 'slow' : 'quick'}`),
    });
    const measure = jobMeasure({ now: () => 0, listeners: [listener('a'), listener('b')], hiddenAt: () => null });
    measure.begin();
    measure.end('One', false);
    measure.begin();
    measure.end('Two', true);
    expect(heard).toEqual([
      'a begun',
      'b begun',
      'a One quick',
      'b One quick',
      'a begun',
      'b begun',
      'a Two slow',
      'b Two slow',
    ]);
    expect(measureFor([undefined, undefined], () => null)).toBe(NO_MEASURE);
    expect(measureFor([listener('c')], () => null)).not.toBe(NO_MEASURE);
  });

  it('ADR 186: a step is counted in the job it starts in, even when it ends after the job (review F3 of d8f2833)', async () => {
    const t = clocked();
    let finish: () => void = () => undefined;
    t.measure.begin();
    const pending = t.measure.timed('the database', () => new Promise<void>((resolve) => (finish = resolve)));
    t.measure.end('Short', true);
    finish();
    await pending;
    expect(t.jobs.map((j) => j.steps.get('the database')?.count)).toEqual([1]);
  });

  it('[UI-113] a job during which the app was hidden says how much of its time that was', () => {
    const t = clocked();
    t.pass(1_000);
    t.measure.begin();
    t.pass(200);
    t.hide();
    t.pass(60_000);
    t.measure.shown();
    t.pass(300);
    t.measure.end('Keep what is typed', true);
    expect(t.jobs[0]).toMatchObject({ ms: 60_500, hiddenMs: 60_000 });
    t.measure.begin(); // a job that ends with the page still hidden counts the hide going on
    t.pass(100);
    t.hide();
    t.pass(5_000);
    t.measure.end('Plan reminders', true);
    expect(t.jobs[1]).toMatchObject({ ms: 5_100, hiddenMs: 5_000 });
  });

  it('[UI-113] the storage and the notifier handed to the store are timed under their labels; without a measure, they are the same objects', async () => {
    const t = clocked();
    const storage = {
      query: async () => (t.pass(300), []),
      mutate: async () => void t.pass(200),
    } as unknown as StorageAdapter;
    const notifier = {
      os: 'iOS',
      permission: async () => (t.pass(5_000), 'granted'),
      held: async () => (t.pass(100), []),
      schedule: async () => void t.pass(2_000),
      cancel: async () => void t.pass(50),
    } as unknown as Notifier;
    const s = measuredStorage(storage, t.measure);
    const n = measuredNotifier(notifier, t.measure) as Notifier;
    t.measure.begin();
    await s.query({ sql: 'x', params: [] });
    await s.mutate([]);
    await n.permission();
    await n.held();
    await n.schedule([{} as never, {} as never], 3);
    await n.cancel([1]);
    t.measure.end('Plan reminders as notifications are allowed now', true);
    expect([...(t.jobs[0]?.steps.keys() ?? [])]).toEqual([
      'the database',
      'writing',
      'iOS: permission',
      'iOS: what it holds',
      'iOS: schedule 2 reminders',
      'iOS: cancel 1 reminder',
    ]);
    expect(measuredStorage(storage, NO_MEASURE)).toBe(storage);
    expect(measuredNotifier(notifier, NO_MEASURE)).toBe(notifier);
  });

  it('[UI-113] this device’s values are timed too: a read, a write, a turn one window at a time (review F1 of 9c9fb93)', async () => {
    const t = clocked();
    const local = {
      get: async () => (t.pass(800), true),
      set: async () => void t.pass(300),
      onChange: () => () => undefined,
      oneAtATime: async <T>(job: () => Promise<T>) => job(),
    } as unknown as LocalState;
    const m = measuredLocalState(local, t.measure);
    t.measure.begin();
    await m.get('notify');
    await m.oneAtATime(() => m.set('kept', 1));
    t.measure.end('Keep what is typed', true);
    expect([...(t.jobs[0]?.steps.keys() ?? [])]).toEqual([
      "this device's values",
      "this device's values, one window at a time", // entered as it starts, around the write it runs
      'keeping on this device',
    ]);
    expect(measuredLocalState(local, NO_MEASURE)).toBe(local);
  });

  it('[UI-113] a page loaded hidden for a wake, frozen in a hide while a job runs: the job says how much of its time that was', () => {
    let at = 0;
    const listeners = new Map<string, (() => void)[]>();
    const on = (type: string, l: () => void) =>
      void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(l);
    const life = createPageLife({
      doc: { visibilityState: 'hidden', addEventListener: on } as unknown as Document,
      win: { addEventListener: on } as unknown as Window,
      locks: { request: () => new Promise<never>(() => undefined), query: async () => ({}) } as unknown as LockManager,
      newId: () => 'w1',
      now: () => at,
    });
    const jobs: SlowJob[] = [];
    const measure = jobMeasure({
      now: () => at,
      listeners: [{ ended: (j) => void jobs.push(j) }],
      hiddenAt: life.hiddenAt,
    });
    life.onHidden(measure.hidden);
    measure.begin();
    at += 100;
    listeners.get('pagehide')?.forEach((l) => l()); // the wake's page, frozen as iOS ends the wake
    at += 5_000;
    measure.end('Plan reminders', true);
    expect(jobs[0]).toMatchObject({ ms: 5_100, hiddenMs: 5_000 });
  });

  it('[UI-113] the store’s page hidden and shown reach the measure first, then the store’s own (review F1 of 045a1e1)', () => {
    const t = clocked();
    const calls: string[] = [];
    const surface = heardHiding(
      { pageHidden: () => void calls.push('hidden'), pageShown: () => void calls.push('shown'), other: 1 },
      t.measure,
    );
    t.measure.begin();
    t.lifeHides(); // the page's life keeps the hide's time before its listeners hear it
    surface.pageHidden();
    t.pass(5_000);
    surface.pageShown();
    t.measure.end('Keep what is typed', true);
    expect([calls, surface.other, t.jobs[0]?.hiddenMs]).toEqual([['hidden', 'shown'], 1, 5_000]);
  });
});
