import type { FailureKind } from '@cinnabar/storage/adapter';
import { failureKind } from '@cinnabar/storage/failure-words';
import { describe, expect, it } from 'vitest';
import { NO_REPAIRS } from './maintenance';
import { errorLine, heldDetail, repairLines } from './session-lines';
import { wakeLines } from './wake-log';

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
