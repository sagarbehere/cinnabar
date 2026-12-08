import { createUnknownError } from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { CAUSE_DEPTH, failureCode, failureKind, failureWords } from './failure-words';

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

describe('failureKind', () => {
  const MARK = 'Groceries for Anna';
  it('[UI-113] ADR 232 decision 7: names each link by its type and code, never its message', () => {
    const sqlite = Object.assign(new Error(`no such task “${MARK}”`), { name: 'SqliteError', code: 'SQLITE_BUSY' });
    expect(failureKind(new RangeError(MARK))).toBe('RangeError');
    expect(failureKind(new DOMException(MARK, 'NotFoundError'))).toBe('NotFoundError');
    expect(failureKind(sqlite)).toBe('SqliteError (SQLITE_BUSY)');
    expect(failureKind(new Error('x', { cause: { type: 'SqliteWasmCompileError', error: new TypeError(MARK) } }))).toBe(
      'Error ← SqliteWasmCompileError ← TypeError',
    );
    expect(failureKind(createUnknownError(new RangeError(MARK)))).toMatch(/^UnknownError ← RangeError$/);
  });

  it('[UI-113] a name, type or code that reads as text, and anything thrown that isn’t an object, by its kind alone', () => {
    expect(failureKind({ type: MARK })).toBe('Error');
    expect(failureKind(Object.assign(new Error(''), { name: MARK, code: MARK }))).toBe('Error');
    expect([failureKind(MARK), failureKind(42), failureKind(null), failureKind(undefined)]).toEqual([
      'string',
      'number',
      'null',
      'undefined',
    ]);
  });
});

describe('failureCode', () => {
  const MARK = 'Groceries for Anna';
  it('[AGENT-34] a system call’s code alone, else the failure’s kind; never a message', () => {
    expect(failureCode(Object.assign(new Error(`open ${MARK}`), { code: 'ENOENT' }))).toBe('ENOENT');
    expect(failureCode(new SyntaxError(MARK))).toBe('SyntaxError');
    expect(failureCode({ code: MARK })).not.toContain(MARK); // a code that isn't a code word is no code
  });
});
