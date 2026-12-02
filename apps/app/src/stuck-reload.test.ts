// [UI-113] ADR 233: the page shown again after a long hide probes the database; stuck, with no write waiting, it reloads.
import { describe, expect, it } from 'vitest';
import { createRunner } from './runner';
import { createPageLife } from './page-life';
import { probedShowings } from './showing-probe';
import { stuckReload } from './stuck-reload';

/** A page on a clock the test moves, its life and showings the app's own (`page-life.ts`, `showing-probe.ts`) over a fake document; the database answers when the test says. */
function pageOn(o: { shown?: boolean; waiting?: number; duringLog?: () => void } = {}) {
  let now = 1_000_000;
  let lastInput: number | null = null;
  let open = false;
  const queue = createRunner({ report: () => undefined, busy: { afterMs: 1e9, longMs: 1e9, show: () => undefined } });
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) =>
    void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(listener);
  const doc = { visibilityState: (o.shown ?? true) ? 'visible' : 'hidden', addEventListener: on };
  const life = createPageLife({
    doc: doc as unknown as Document,
    win: { addEventListener: on } as unknown as Window,
    locks: { request: () => new Promise<never>(() => undefined), query: async () => ({}) } as unknown as LockManager,
    newId: () => 'w1',
    now: () => now,
  });
  const turn = (state: DocumentVisibilityState) => {
    doc.visibilityState = state;
    listeners.get('visibilitychange')?.forEach((l) => l());
  };
  const timers: { at: number; fire: () => void }[] = [];
  const pings: { answer: () => void; fail: (e: unknown) => void }[] = [];
  const ping = () => new Promise<number>((answer, fail) => void pings.push({ answer: () => answer(0), fail }));
  const lines: string[] = [];
  const reloads: number[] = [];
  let waiting = o.waiting ?? 0;
  stuckReload({
    now: () => now,
    wait: (ms) => new Promise((resolve) => void timers.push({ at: now + ms, fire: () => resolve() })),
    unconfirmedWrites: () => waiting,
    guards: { queuedSoFar: queue.queuedSoFar, oldestWaiting: queue.oldestWaiting, somethingOpen: () => open },
    lastInput: () => lastInput,
    life,
    onShowing: probedShowings(life, ping, () => now),
    log: async (line) => {
      lines.push(line.detail ?? '');
      o.duringLog?.();
    },
    reload: () => void reloads.push(now),
    probeFailed: () => undefined,
    logFailed: () => undefined,
  });
  const settle = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  return {
    lines,
    reloads,
    pings,
    queue,
    setWaiting: (n: number) => void (waiting = n),
    setOpen: (on: boolean) => void (open = on),
    input: () => void (lastInput = now),
    hide: () => turn('hidden'),
    show: () => turn('visible'),
    advance: async (ms: number) => {
      now += ms;
      for (const t of timers.filter((x) => x.at <= now)) {
        timers.splice(timers.indexOf(t), 1);
        t.fire();
      }
      await settle();
    },
    settle,
  };
}

/** Hidden for `ms`, then shown again. */
async function away(p: ReturnType<typeof pageOn>, ms: number) {
  p.hide();
  await p.advance(ms);
  p.show();
  await p.settle();
}

describe('a stuck database, reloaded when nothing waits (ADR 233)', () => {
  it('[UI-113] a short hide, and a page’s first showing (a launch for a wake), are not checked', async () => {
    const quick = pageOn();
    await away(quick, 59_000);
    const woken = pageOn({ shown: false }); // loaded hidden, for a wake
    await away(woken, 600_000);
    expect([quick.pings.length, woken.pings.length, quick.lines, woken.lines]).toEqual([0, 0, [], []]);
  });

  it('[UI-113] answered in time: the line says so, nothing more', async () => {
    const p = pageOn();
    await away(p, 351_000);
    await p.advance(600);
    p.pings[0]!.answer();
    await p.settle();
    expect([p.lines, p.reloads]).toEqual([['Shown again after 351 s: the database answered after 0.6 s'], []]);
  });

  it('[UI-113] unanswered after 1.5 s with no write waiting: the line, then one reload', async () => {
    const p = pageOn();
    await away(p, 351_000);
    await p.advance(1_500);
    expect([p.lines, p.reloads.length]).toEqual([
      ['Shown again after 351 s: the database didn’t answer in 1.5 s; reloading'],
      1,
    ]);
  });

  it('[UI-113] a write waiting: no reload; the line when the database answers, or when the page is hidden again', async () => {
    const p = pageOn({ waiting: 1 });
    await away(p, 351_000);
    await p.advance(23_100);
    p.pings[0]!.answer();
    await p.settle();
    await away(p, 120_000);
    await p.advance(30_200);
    p.hide();
    await p.settle();
    expect([p.lines, p.reloads]).toEqual([
      [
        'Shown again after 351 s: the database didn’t answer in 1.5 s; 1 write waiting, so not reloaded: it answered after 23.1 s',
        'Shown again after 120 s: the database didn’t answer in 1.5 s; 1 write waiting, so not reloaded: it hadn’t answered when the page was hidden again after 30.2 s',
      ],
      [],
    ]);
  });

  it('[UI-113] hidden again within 1.5 s: nothing measured, nothing written; a probe that fails is written by its kind', async () => {
    const p = pageOn();
    await away(p, 351_000);
    await p.advance(500);
    p.hide();
    await p.advance(2_000);
    expect([p.lines, p.reloads]).toEqual([[], []]);
    const failing = pageOn();
    await away(failing, 351_000);
    failing.pings[0]!.fail(new DOMException('no task “Call Anna”', 'NotFoundError'));
    await failing.settle();
    expect([failing.lines, failing.reloads]).toEqual([
      ['Shown again after 351\u00a0s: the database’s probe failed: NotFoundError'],
      [],
    ]);
  });

  it('[UI-113] a job queued by the hide, still waiting behind the stuck database, keeps it from reloading', async () => {
    const p = pageOn();
    p.hide();
    p.queue.post(() => new Promise(() => undefined), 'Keep what is typed'); // the hide's own: what was typed, waiting
    await p.advance(351_000);
    p.show();
    await p.settle();
    await p.advance(1_500);
    expect([p.reloads, p.lines]).toEqual([[], []]); // the stall waited out
    await p.advance(20_000);
    p.pings[0]!.answer();
    await p.settle();
    expect(p.lines).toEqual([
      'Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; 1 write waiting, so not reloaded: it answered after 21.5\u00a0s',
    ]);
  });

  it('[UI-113] a command queued before the hide, still waiting, keeps it from reloading', async () => {
    const p = pageOn();
    p.queue.post(() => new Promise(() => undefined), 'task.complete'); // its write not yet made
    await away(p, 351_000);
    await p.advance(1_500);
    expect(p.reloads).toEqual([]);
  });

  it('[UI-113] the app’s own jobs while hidden or coming back count for nothing: the window’s focus before the showing (iOS’s order), the database stuck: it reloads', async () => {
    const p = pageOn();
    p.hide();
    await p.advance(200_000);
    p.queue.post(() => new Promise(() => undefined), 'Plan reminders (a wake)'); // a wake's plan while hidden
    await p.advance(151_000);
    p.queue.post(() => new Promise(() => undefined), 'Plan reminders as notifications are allowed now'); // the focus
    p.show();
    await p.settle();
    p.queue.post(() => new Promise(() => undefined), 'Forget what was kept'); // the showing's own
    await p.advance(1_500);
    expect([p.reloads.length, p.lines]).toEqual([
      1,
      ['Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading'],
    ]);
  });

  it('[UI-113] a key, tap or typing since the showing keeps it from reloading: the command or the text waits with it', async () => {
    const p = pageOn();
    await away(p, 351_000);
    await p.advance(1_000);
    p.input(); // the person acts while the database is stuck; its job queues behind it
    p.queue.post(() => new Promise(() => undefined), 'task.complete');
    await p.advance(500);
    expect(p.reloads).toEqual([]);
  });

  it('[UI-113] two showings in a row: each checked once, by its own hide', async () => {
    const p = pageOn();
    await away(p, 351_000);
    await p.advance(600);
    p.pings[0]!.answer();
    await p.settle();
    p.hide(); // a hide's second word is one hide: page-life.test.ts
    await p.advance(120_000);
    p.show();
    await p.settle();
    await p.advance(1_500);
    expect([p.lines.length, p.reloads.length, p.lines[1]]).toEqual([
      2,
      1,
      'Shown again after 120\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading',
    ]);
  });

  it('[UI-113] a form, dialog or pane open over the list keeps it from reloading: it may hold text only in memory', async () => {
    const p = pageOn();
    p.setOpen(true); // the view editor's draft, a rename's field, Join's typed phrase
    await away(p, 351_000);
    await p.advance(1_500);
    expect(p.reloads).toEqual([]);
  });

  it('[UI-113] something that comes while the reloading line is written calls the reload off, and says so', async () => {
    let p: ReturnType<typeof pageOn> | null = null;
    p = pageOn({ duringLog: () => p?.input() }); // a tap as the line is written
    await away(p, 351_000);
    await p.advance(1_500);
    expect([p.reloads, p.lines]).toEqual([
      [],
      [
        'Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading',
        'Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading called off: 1 write waiting by then',
      ],
    ]);
  });
});
