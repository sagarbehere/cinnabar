import { describe, expect, it } from 'vitest';
import type { NewVersion } from '@cinnabar/core';
import { APP_VERSION } from '@cinnabar/core/app-info';
import { MAC_UPDATE_CHECK_MS } from '@cinnabar/ui/logic';
import { startMacUpdates } from './mac-updates';

// [UI-81] ADR 219 amendment 2: the Mac app's release build asks for the latest release and reports a newer one.

const HOUR = 60 * 60_000;
const newer = (() => {
  const [a, b, c] = APP_VERSION.split('.').map(Number);
  return `${a}.${b}.${(c ?? 0) + 1}`;
})();

/** A Mac app whose clock, window and shell the test drives: each ask waits until the test answers it. */
function mac(o: { offered?: boolean; website?: string | null; switchedOn?: boolean } = {}) {
  let now = 0;
  let shown = true;
  const due = new Map<number, { at: number; fn: () => void }>();
  let handle = 0;
  const life = { shown: [] as (() => void)[], hidden: [] as (() => void)[] };
  const asks: { address: string; answer: (v: string) => void; fail: (e: unknown) => void }[] = [];
  const opened: string[] = [];
  const logs: unknown[][] = [];
  const noted: string[] = [];
  const updates = startMacUpdates(
    { macUpdates: o.offered ?? true },
    {
      timers: {
        set: (fn, ms) => (due.set(++handle, { at: now + ms, fn }), handle),
        clear: (h) => void due.delete(h as number),
      },
      life: {
        shown: () => shown,
        onShown: (l) => void life.shown.push(l),
        onHidden: (l) => void life.hidden.push(l),
      },
      now: () => now,
      website: o.website === undefined ? 'https://example.org' : o.website,
      latest: (address) =>
        new Promise<string>((answer, fail) => {
          asks.push({ address, answer, fail });
        }),
      open: async (url) => void opened.push(url),
      log: (...parts) => void logs.push(parts),
      noted: (line) => void noted.push(line.detail ?? ''), // the update check's line, its step core's
    },
  );
  const reports: (NewVersion | null)[] = [];
  updates?.onWaiting((next) => void reports.push(next));
  if (o.switchedOn ?? true) updates?.switchTo?.(true); // as the store does once the account is open: on unless turned off
  return {
    updates,
    asks,
    opened,
    logs,
    noted,
    reports,
    advance: async (ms: number) => {
      now += ms;
      for (const [h, t] of [...due]) {
        if (t.at > now) continue;
        due.delete(h);
        t.fn();
      }
      await Promise.resolve();
    },
    hide: () => ((shown = false), life.hidden.forEach((l) => l())),
    show: () => ((shown = true), life.shown.forEach((l) => l())),
    settle: () => new Promise((r) => setTimeout(r, 0)),
  };
}

describe('the Mac app’s newer release', () => {
  it('[UI-81] a build without the check (a development build, anyone’s own, a browser), or a fork with no website, never asks', () => {
    const m = mac({ offered: false });
    const n = mac({ website: null });
    expect([m.updates, m.asks, n.updates, n.asks]).toEqual([null, [], null, []]);
  });

  it('[UI-81] it asks the website’s address once switched on (at launch, once the account is open); a newer version is reported once, to download; Download opens the Install page’s update steps', async () => {
    const m = mac();
    expect(m.asks.map((a) => a.address)).toEqual(['https://example.org/mac/latest.json']);
    m.asks[0]!.answer(` ${newer}\n`); // as the file may end: the banner shows the version alone
    await m.settle();
    expect(m.reports).toEqual([{ kind: 'download', version: newer }]);
    await m.updates!.apply();
    expect(m.opened).toEqual(['https://example.org/docs/install#updating-the-mac-app']);
  });

  it('[UI-81] ADR 254 decision 5: it asks nothing until its switch is read, not at launch nor shown again, and nothing while off', async () => {
    const m = mac({ switchedOn: false });
    await m.advance(MAC_UPDATE_CHECK_MS * 2);
    expect(m.asks).toEqual([]);
    m.updates!.switchTo!(false);
    await m.advance(MAC_UPDATE_CHECK_MS);
    expect(m.asks).toEqual([]);
  });

  it('[UI-81] ADR 254 decision 5: switched on, it asks at once; switched off, a version it told of is told as gone', async () => {
    const m = mac({ switchedOn: false });
    m.updates!.switchTo!(true);
    expect(m.asks).toHaveLength(1);
    m.asks[0]!.answer(newer);
    await m.settle();
    m.updates!.switchTo!(false);
    expect(m.reports).toEqual([{ kind: 'download', version: newer }, null]);
    await m.advance(MAC_UPDATE_CHECK_MS);
    expect(m.asks).toHaveLength(1); // off: the 6-hourly ask asks nothing
    m.updates!.switchTo!(true);
    expect(m.asks).toHaveLength(2); // on again: at once
    m.updates!.switchTo!(true);
    expect(m.asks).toHaveLength(2); // told again it is on: nothing more asked
  });

  it('[UI-81] its 6 hours count from its first ask, not from the launch', async () => {
    const m = mac({ switchedOn: false });
    await m.advance(MAC_UPDATE_CHECK_MS / 2); // the account opens late: the switch is read then
    m.updates!.switchTo!(true);
    expect(m.asks).toHaveLength(1);
    m.asks[0]!.answer(newer);
    await m.settle();
    await m.advance(MAC_UPDATE_CHECK_MS);
    expect(m.asks).toHaveLength(2); // 6 hours after the first ask, not 12
  });

  it('[UI-81] turned off and on again, its next ask is 6 hours after the ask at switching on, not on the first one’s phase', async () => {
    const m = mac(); // switched on at launch: its ask at 0
    m.asks[0]!.answer(APP_VERSION);
    await m.settle();
    await m.advance(5 * HOUR);
    m.updates!.switchTo!(false);
    await m.advance(HOUR); // 6 hours on, off: nothing asked
    await m.advance(HOUR); // 7 hours on: turned on again, it asks at once
    m.updates!.switchTo!(true);
    expect(m.asks).toHaveLength(2);
    m.asks[1]!.answer(APP_VERSION);
    await m.settle();
    await m.advance(6 * HOUR - 1);
    expect(m.asks).toHaveLength(2); // the first switching on's timer is gone: nothing at its 6 or 12 hours
    await m.advance(1);
    expect(m.asks).toHaveLength(3); // 6 hours after the ask at switching on again
  });

  it('[UI-81] the same or an older version, or a file that isn’t one, reports nothing', async () => {
    for (const answer of [APP_VERSION, '0.0.1', '<html>']) {
      const m = mac();
      m.asks[0]!.answer(answer);
      await m.settle();
      expect(m.reports).toEqual([]);
    }
  });

  it('[UI-81] a failed ask is logged and shows nothing; the next ask, 6 hours on, tries again', async () => {
    const m = mac();
    m.asks[0]!.fail(new Error('offline'));
    await m.settle();
    expect([m.reports, m.logs.length]).toEqual([[], 1]);
    await m.advance(MAC_UPDATE_CHECK_MS);
    expect(m.asks).toHaveLength(2);
    m.asks[1]!.answer(newer);
    await m.settle();
    expect(m.reports).toEqual([{ kind: 'download', version: newer }]);
  });

  it('[UI-81] every 6 hours while shown; shown again it asks only once 6 hours have passed since the last ask', async () => {
    const m = mac();
    m.asks[0]!.answer(APP_VERSION);
    await m.settle();
    await m.advance(HOUR);
    m.hide();
    m.show(); // an hour after the launch's ask: not yet
    expect(m.asks).toHaveLength(1);
    m.hide();
    await m.advance(6 * HOUR);
    expect(m.asks).toHaveLength(1); // hidden: no ask
    m.show(); // 7 hours on: due
    expect(m.asks).toHaveLength(2);
  });

  it('[UI-81] a listener added after a newer version is known hears it at once; the same version asked again isn’t reported twice', async () => {
    const m = mac();
    m.asks[0]!.answer(newer);
    await m.settle();
    await m.advance(MAC_UPDATE_CHECK_MS);
    m.asks[1]!.answer(newer);
    await m.settle();
    const late: (NewVersion | null)[] = [];
    m.updates!.onWaiting((next) => void late.push(next));
    expect([m.reports, late]).toEqual([[{ kind: 'download', version: newer }], [{ kind: 'download', version: newer }]]);
  });

  it('[UI-81] [UI-113] ADR 243 decision 7: the check’s first answer, then each change, in a line: never the answer’s text', async () => {
    const m = mac();
    const answer = async (a: string | Error) => {
      const ask = m.asks.at(-1)!;
      if (typeof a === 'string') ask.answer(a);
      else ask.fail(a);
      await m.settle();
      await m.advance(MAC_UPDATE_CHECK_MS);
    };
    await answer(APP_VERSION);
    await answer(APP_VERSION); // no change: no line
    await answer('<html>not found</html>');
    await answer(new TypeError('offline'));
    await answer(`${newer}\n`);
    expect(m.noted).toEqual([
      'Looked for a new version: this is the latest',
      'Looked for a new version: the answer didn’t read as a version',
      'Looking for a new version failed: TypeError',
      `Looked for a new version: ${newer} is out`,
    ]);
  });
});
