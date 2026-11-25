import { createUnknownError } from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { CAUSE_DEPTH, failureWords } from './failure-words';

describe('failureWords', () => {
  it('[UI-73] words an error by its message, its name first unless a plain error, its name alone without a message', () => {
    expect(failureWords(new Error('quota exceeded'))).toBe('quota exceeded');
    expect(failureWords(new RangeError('Out of memory'))).toBe('RangeError: Out of memory');
    expect(failureWords(new TypeError(''))).toBe('TypeError');
  });

  it('[UI-73] words a result’s error by its type, and anything else as text', () => {
    expect(failureWords({ type: 'SqliteWasmCompileError' })).toBe('SqliteWasmCompileError');
    expect([failureWords('gone'), failureWords(42), failureWords(null), failureWords(undefined)]).toEqual([
      'gone',
      '42',
      'null',
      'undefined',
    ]);
  });

  it('[UI-113] follows the causes, an error’s and a result error’s, after an arrow', () => {
    const typed = { type: 'SqliteWasmCompileError', cause: new RangeError('Out of memory') };
    expect(failureWords(new Error('SqliteWasmCompileError', { cause: typed }))).toBe(
      'SqliteWasmCompileError ← SqliteWasmCompileError ← RangeError: Out of memory',
    );
    expect(failureWords(new Error('read failed', { cause: 'disk' }))).toBe('read failed ← disk');
  });

  it('[UI-113] stops after three links, and at a cause that is undefined', () => {
    const deep = new Error('a', { cause: new Error('b', { cause: new Error('c', { cause: new Error('d') }) }) });
    expect(failureWords(deep)).toBe('a ← b ← c');
    expect(failureWords(deep).split(' ← ')).toHaveLength(CAUSE_DEPTH);
    expect(failureWords(new Error('a', { cause: undefined }))).toBe('a');
  });

  it('[UI-113] reads the error Evolu’s UnknownError wraps as a plain object, its own cause after it', () => {
    const unknown = createUnknownError(new TypeError('Load failed', { cause: new Error('offline') }));
    expect(failureWords(unknown)).toBe('UnknownError ← TypeError: Load failed ← offline');
    expect(failureWords(new Error('write failed', { cause: createUnknownError('gone') }))).toBe(
      'write failed ← UnknownError ← gone',
    );
    expect(failureWords({ message: 'no name' })).toBe('no name');
  });
});
