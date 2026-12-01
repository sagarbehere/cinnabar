// [UI-113] The page shown again: one probe a showing, read by the trace and the stuck check (ADR 224, ADR 233).
import { readWakeLog } from '@cinnabar/core';
import { memoryWakes } from './dev-wakes';
import type { DiagnosticLog } from './tauri-wakes';
import { describe, expect, it, vi } from 'vitest';
import { createPageLife } from './page-life';
import { followShowings } from './follow-showings';
import { probedShowings } from './showing-probe';

/** A page whose visibility the test sets (`page-life.ts` over it), on the faked clock. */
function pageEvents() {
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) =>
    void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(listener);
  const doc = { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: on };
  const life = createPageLife({
    doc: doc as unknown as Document,
    win: { addEventListener: on } as unknown as Window,
    locks: { request: () => new Promise<never>(() => undefined), query: async () => ({}) } as unknown as LockManager,
    newId: () => 'w1',
    now: () => Date.now(),
  });
  const set = (state: DocumentVisibilityState) => {
    doc.visibilityState = state;
    listeners.get('visibilitychange')?.forEach((l) => l());
  };
  return { life, set, fire: (type: string) => listeners.get(type)?.forEach((l) => l()) };
}

describe('the page shown again, probed once (ADR 233)', () => {
  it('[UI-113] each showing’s probe is sent once, when first asked for, whoever asks', () => {
    const page = pageEvents();
    let pings = 0;
    const onShowing = probedShowings(page.life, () => (pings++, new Promise<number>(() => undefined)), Date.now);
    const sent: number[] = [];
    onShowing((s) => void sent.push(s.probe().sentAt));
    onShowing((s) => void sent.push(s.probe().sentAt));
    page.set('hidden');
    page.set('visible');
    expect([pings, sent.length, sent[0] === sent[1]]).toEqual([1, 2, true]);
  });

  /** The device's wiring on a host, the page hidden 351 s (two words of the hide) and shown again over a database that never answers. */
  async function deviceOn(host: { oneWindow: boolean }, log: DiagnosticLog | null = null) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const page = pageEvents();
    let pings = 0;
    const reloads: number[] = [];
    followShowings(
      { ping: () => (pings++, new Promise<number>(() => undefined)), unconfirmedWrites: () => 0 },
      {
        host,
        wakes: null,
        log,
        guards: { queuedSoFar: () => 0, oldestWaiting: () => null, somethingOpen: () => false },
        lastInput: () => null,
        life: page.life,
        reload: () => void reloads.push(1),
      },
    );
    page.set('hidden');
    page.fire('pagehide');
    await vi.advanceTimersByTimeAsync(351_000);
    page.set('visible');
    await vi.advanceTimersByTimeAsync(1_500);
    const lines = logged.mock.calls.map((c) => String(c[0]));
    logged.mockRestore();
    vi.useRealTimers();
    return { reloads: reloads.length, pings, lines };
  }

  it('[UI-113] the Mac app (one window, ADR 242’s amendment decision 5: a log): one ping, a reload, its line to the log', async () => {
    const log = memoryWakes(Date.now);
    expect(await deviceOn({ oneWindow: true }, log)).toEqual({ reloads: 1, pings: 1, lines: [] }); // none to the console
    const stuck = readWakeLog(await log.read()).filter((e) => e.step === 'stuck');
    expect(stuck.map((e) => e.detail)).toEqual([
      'Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading',
    ]);
  });

  it('[UI-113] a native window without a log (a build for another system): its line to the console; a browser’s tab doesn’t check', async () => {
    expect(await deviceOn({ oneWindow: true })).toEqual({
      reloads: 1,
      pings: 1,
      lines: ['Shown again after 351\u00a0s: the database didn’t answer in 1.5\u00a0s; reloading'],
    });
    expect(await deviceOn({ oneWindow: false })).toEqual({ reloads: 0, pings: 0, lines: [] });
  });
});
