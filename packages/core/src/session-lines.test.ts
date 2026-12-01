import { failureKind } from '@cinnabar/storage/failure-words';
import { describe, expect, it } from 'vitest';
import { NO_REPAIRS } from './maintenance';
import { heldDetail } from './repeat-hold';
import type { FailureKind, SyncStatus } from '@cinnabar/storage/adapter';
import {
  accountDetail,
  connectionStep,
  errorLine,
  lengthWords,
  repairLines,
  START_SYNC_BUDGET_MS,
  startSyncLine,
  startTimesDetail,
  syncActionDetail,
  type SyncAction,
  type SyncDrop,
  readReloadMark,
  RELOAD_MARK_MS,
  reloadedDetail,
  reloadMark,
  updateCheckDetail,
  updateOutcome,
} from './session-lines';
import { LOST_GRACE_MS, syncShown } from './sync-status';
import { TERMINATED_AGAIN, wakeLines } from './wake-log';

const at = (ms: number) => `t${ms}`;
const shown = (step: 'error' | 'repaired', detail: string) => wakeLines([{ at: 0, step, detail }], at)[0];

describe('the lines of what happens while the app runs (ADR 243)', () => {
  it('[UI-113] an error: where, in the code’s words, and the failure’s type and causes, never its message', () => {
    const e = new TypeError('Cannot read “Buy milk”', { cause: new DOMException('denied', 'NotAllowedError') });
    const { key, detail } = errorLine('task.complete', failureKind(e));
    expect(key).toBe('error task.complete TypeError ← NotAllowedError');
    expect(shown('error', detail)).toBe('t0 · Error: task.complete (TypeError ← NotAllowedError)');
    expect(detail).not.toContain('milk');
  });

  it('[UI-113] repairs: a line a kind, by its words and count, and one when the passes ran out', () => {
    const report = {
      ...NO_REPAIRS,
      keys: [{ key: 'secret_key', keptId: 'p1', kept: 'Secret', renamed: [] }],
      statuses: ['t1', 't2'],
    };
    expect(repairLines(report).map((l) => [l.key, shown('repaired', l.detail)])).toEqual([
      ['repaired keys', 't0 · Repaired: duplicate property keys ×1'],
      ['repaired statuses', 't0 · Repaired: unreadable statuses ×2'],
    ]);
    expect(repairLines({ ...NO_REPAIRS, unsettledAfter: 5 }).map((l) => shown('repaired', l.detail))).toEqual([
      't0 · Repairs didn’t settle after 5 passes',
    ]);
    expect(repairLines(NO_REPAIRS)).toEqual([]);
  });

  it('[UI-113] a held count: after a line written again, or alone at a hide, at the log’s time', () => {
    const line = errorLine('the start', 'TypeError' as FailureKind).detail;
    const held = { count: 12, since: 41 };
    expect(shown('error', heldDetail(line, held, false))).toBe('t0 · Error: the start (TypeError); 12 more since t41');
    expect(shown('error', heldDetail(line, held, true))).toBe(
      't0 · Error: the start (TypeError): held back 12 times since t41',
    );
    expect(shown('repaired', heldDetail(repairLines({ ...NO_REPAIRS, statuses: ['t'] })[0]!.detail, held, true))).toBe(
      't0 · Repaired: unreadable statuses ×1: held back 12 times since t41',
    );
  });
});

describe('sync, the start and the account in the diagnostic log (ADR 243 decisions 4, 6, 13)', () => {
  const shownOf = (status: SyncStatus, now: number, o: { relay?: string | null; paused?: boolean } = {}) =>
    syncShown({
      relay: o.relay === undefined ? 'wss://relay' : o.relay,
      paused: o.paused ?? false,
      status,
      now,
      timeOf: at,
    });
  const step = (drop: SyncDrop, status: SyncStatus, now: number, o: { relay?: string | null; paused?: boolean } = {}) =>
    connectionStep({ drop, shown: shownOf(status, now, o), status, now });
  const words = (r: { line: { detail: string } | null }) => r.line?.detail ?? null;

  it('[UI-113] a connection lost within its grace writes nothing; past it, a line; up to date again, how long after', () => {
    const lost: SyncStatus = { state: 'lost', since: 10_000 };
    const quick = step(null, lost, 11_000);
    expect([quick.drop, words(quick)]).toEqual([null, null]); // an unlock's reconnect
    const late = step(null, lost, 10_000 + LOST_GRACE_MS);
    expect(words(late)).toBe('Sync: the connection was lost');
    expect(words(step(late.drop, lost, 30_000))).toBeNull(); // still lost: one line
    const back = step(late.drop, { state: 'synced', upToDateSince: 250_000 }, 250_000);
    expect([back.drop, words(back), back.line?.key]).toEqual([
      null,
      'Sync: up to date again after 4 min',
      'sync again',
    ]);
  });

  it('[UI-113] a failure by its short words, once while it lasts; another failure its own; off or paused, nothing', () => {
    const quota: SyncStatus = { state: 'failed', problem: 'quota', detail: '' };
    const first = step(null, quota, 0);
    expect(words(first)).toMatch(/^Sync failed: /);
    expect(words(step(first.drop, quota, 5_000))).toBeNull();
    const other = step(first.drop, { state: 'failed', problem: 'other', detail: 'TypeError' }, 9_000);
    expect([words(other), other.drop?.since]).toEqual(['Sync failed: TypeError', 0]);
    expect(step(first.drop, quota, 9_000, { paused: true })).toEqual({ drop: null, line: null });
    expect(step(null, quota, 9_000, { relay: null })).toEqual({ drop: null, line: null });
    expect(lengthWords(42_000)).toBe('42.0 s');
    expect(lengthWords(125 * 60_000)).toBe('2 h 5 min');
  });

  it('[UI-113] sync after the start: up to date, or not after 30 s with what it was doing; nothing where it is off or paused', () => {
    const syncing: SyncStatus = { state: 'syncing' };
    const at2 = startSyncLine({ shown: shownOf(syncing, 0), status: syncing, ms: 2_000 });
    expect(at2).toEqual({ done: false, line: null });
    const synced: SyncStatus = { state: 'synced', upToDateSince: 0 };
    expect(startSyncLine({ shown: shownOf(synced, 0), status: synced, ms: 2_300 }).line).toBe(
      'Sync: up to date 2.3 s after the start',
    );
    expect(startSyncLine({ shown: shownOf(syncing, 0), status: syncing, ms: START_SYNC_BUDGET_MS }).line).toBe(
      'Sync: not up to date 30 s after the start: still syncing',
    );
    expect(startSyncLine({ shown: shownOf(syncing, 0, { paused: true }), status: syncing, ms: 40_000 })).toEqual({
      done: true,
      line: null,
    });
  });

  it('[UI-113] the start’s times, drawn or started hidden; the account’s size; the person’s sync actions', () => {
    const t = { readyMs: 1_200, storageMs: 400, firstLoadMs: 600 };
    expect(startTimesDetail({ ...t, drawnMs: 1_300 })).toBe(
      'Start: ready 1.2 s after the page loaded (the storage 0.4 s, the first load 0.6 s); drawn at 1.3 s',
    );
    expect(startTimesDetail({ ...t, drawnMs: null })).toMatch(/; started hidden$/);
    expect(accountDetail({ tasks: 1234, done: 56, views: 12 })).toBe('Account: 1,234 tasks (56 done), 12 views');
    expect(accountDetail({ tasks: 1, done: 0, views: 1 })).toBe('Account: 1 task (0 done), 1 view');
    expect(['on', 'paused', 'resumed', 'stopped'].map((a) => syncActionDetail(a as SyncAction))).toEqual([
      'Sync: turned on',
      'Sync: paused',
      'Sync: resumed',
      'Sync: stopped',
    ]);
  });
});

describe('reloads, the update check and the page’s process (ADR 243 decisions 7, 9, 11)', () => {
  it('[UI-113] a reload’s mark read by the next start: its reason when young and known; anything else none', () => {
    const mark = reloadMark('stuck-checked', 1_000);
    expect(readReloadMark(mark, 5_000)).toBe('stuck-checked');
    expect(reloadedDetail('stuck-checked')).toBe('Reloaded: a stuck database (ADR 233)');
    expect(readReloadMark(mark, 1_000 + RELOAD_MARK_MS)).toBeNull(); // a crash's leftover
    expect(readReloadMark(mark, 500)).toBeNull(); // the clock set back
    for (const text of [null, '', '{', '{"why":"later","at":1000}', '{"why":"join"}', '[1]'])
      expect(readReloadMark(text, 2_000), String(text)).toBeNull();
  });

  it('[UI-81] [UI-113] the update check’s answer: a version as parsed, the latest, or not a version; never its text', () => {
    expect(updateOutcome(' 99.0.0\n', '0.9.0')).toEqual({ kind: 'newer', version: '99.0.0' });
    expect(updateOutcome('0.9.0', '0.9.0')).toEqual({ kind: 'latest' });
    expect(updateOutcome('<html>zqx</html>', '0.9.0')).toEqual({ kind: 'unreadable' });
    expect(updateCheckDetail({ kind: 'unreadable' })).not.toContain('zqx');
  });

  it('[UI-113] the shell’s line as WebKit ends the page’s process: reloading, or not again within a minute', () => {
    const words = (detail?: string) => wakeLines([{ at: 0, step: 'terminated', ...(detail ? { detail } : {}) }], at)[0];
    expect(words()).toBe('t0 · The system ended the page’s process; reloading');
    expect(words(TERMINATED_AGAIN)).toBe(
      't0 · The system ended the page’s process again within a minute; not reloading',
    );
  });
});
