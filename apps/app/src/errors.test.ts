import { CoreError, type LogDetail, type WakeStep } from '@cinnabar/core';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afterFault,
  errorsTo,
  NO_PROBLEMS,
  problemReporter,
  problemText,
  reportError,
  reportLogFailure,
  withFatal,
} from './errors';
import { heldLog } from './held-log';

afterEach(() => {
  errorsTo(null);
  vi.restoreAllMocks();
});

const fault = (kind: StorageFault['kind']) => ({ kind, detail: { type: kind } });

describe('where errors are shown (ADR 052)', () => {
  it('[UI-73] no database to use replaces the window; a runtime error shows the banner and keeps the list', () => {
    expect(afterFault(NO_PROBLEMS, fault('needs-newer-version'))).toEqual({
      fatal: { kind: 'needs-newer-version' },
      banner: false,
    });
    expect(afterFault(NO_PROBLEMS, fault('other-version-open')).fatal?.kind).toBe('other-version-open');
    expect(afterFault(NO_PROBLEMS, fault('runtime'))).toEqual({ fatal: null, banner: true });
    expect(afterFault(NO_PROBLEMS, fault('held-elsewhere')).fatal?.kind).toBe('held-elsewhere');
  });

  it('[UI-73] the wait for another version ends when the error clears; the banner stays until restart', () => {
    const waiting = afterFault(NO_PROBLEMS, fault('other-version-open'));
    expect(afterFault(waiting, null)).toEqual(NO_PROBLEMS);
    const both = afterFault(afterFault(NO_PROBLEMS, fault('runtime')), null);
    expect(both.banner).toBe(true);
    const newer = afterFault(NO_PROBLEMS, fault('needs-newer-version'));
    expect(afterFault(newer, null)).toEqual(newer); // only the wait clears itself
  });

  it('[UI-73] [CMD-53] an erase’s message stays: a storage fault after this window let go of its database never replaces it or its Reload (R-255, D65)', () => {
    for (const kind of ['erasing-elsewhere', 'erase-failed', 'erase-unfinished'] as const) {
      const erased = withFatal(NO_PROBLEMS, { kind, reason: 'x' });
      for (const f of ['held-elsewhere', 'other-version-open', 'needs-newer-version', 'runtime'] as const)
        expect(afterFault(erased, fault(f)).fatal, `${kind} ${f}`).toEqual(erased.fatal); // the window shows only it, banner or not
      expect(afterFault(erased, null)).toEqual(erased);
      expect(withFatal(erased, { kind: 'cannot-open', reason: 'gone' }), `${kind} then the start fails`).toEqual(
        erased,
      ); // another window erased while this one started (review F1 of ddcfb26)
    }
    const elsewhere = withFatal(NO_PROBLEMS, { kind: 'erasing-elsewhere' });
    expect(withFatal(elsewhere, { kind: 'erase-failed', reason: 'held' }).fatal?.kind).toBe('erase-failed'); // an erase's own end replaces an erase's message
    expect(afterFault(withFatal(NO_PROBLEMS, { kind: 'cannot-open' }), fault('held-elsewhere')).fatal?.kind).toBe(
      'held-elsewhere',
    ); // any other is replaced, as before
  });

  it('[UI-73] a command error: the app’s own words, or "Couldn’t finish" with the raw error reported by its id', () => {
    const t = logged();
    expect(problemText(new CoreError('A view needs a name.'), 'view.save', 'Save view')).toBe('A view needs a name.');
    expect([t.console, t.lines]).toEqual([[], []]); // the person is told: no error
    const raw = new Error('SQLITE_ERROR: no such column: x');
    expect(problemText(raw, 'view.save', 'Save view')).toBe('Couldn’t finish “Save view”.');
    expect(t.console).toEqual([['view.save', raw]]);
    expect(t.lines).toEqual([{ step: 'error', detail: 'view.save (Error)' }]); // [UI-113] never the message
  });

  it('[UI-73] [UI-113] the store’s reporter: the line by the command’s id or the job’s name, the text by its title', () => {
    const t = logged();
    const shown: string[] = [];
    const r = problemReporter({
      titleOf: (id) => ({ 'view.save': 'Save “Work” view' })[id] ?? id,
      show: (text) => shown.push(text),
    });
    expect(r.problemOf(new Error('x'), 'view.save')).toBe('Couldn’t finish “Save “Work” view”.');
    expect(r.problemOf(new RangeError('no such column'), 'Show the list')).toBe('Couldn’t finish “Show the list”.');
    r.showProblem(new Error('lost focus'), 'A key'); // [UI-73] R-121: a key's or a drop's follow-up
    expect(shown).toEqual(['Couldn’t finish “A key”.']);
    expect(t.console).toHaveLength(3);
    expect(t.lines.map((l) => l.detail)).toEqual(['view.save (Error)', 'Show the list (RangeError)', 'A key (Error)']);
  });

  it('[UI-113] a failure to write the log goes to the console alone, and an error before the page knows its log too', () => {
    const t = logged();
    reportLogFailure(new Error('disk full'));
    expect([t.console.length, t.lines]).toEqual([1, []]);
    errorsTo(null); // the page's first moment, or a browser: no log
    reportError('the start', new Error('x'));
    expect([t.console.length, t.lines]).toEqual([2, []]);
  });

  it('[UI-113] an error whose line can’t be written is reported to the console once, never again as an error', async () => {
    const consoleLines: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => void consoleLines.push(parts));
    errorsTo(heldLog({ log: () => Promise.reject(new Error('disk full')) }, () => 0, reportLogFailure));
    reportError('the start', new Error('x'));
    await Promise.resolve();
    await Promise.resolve();
    expect(consoleLines.map((p) => p[0])).toEqual(['the start', 'the diagnostic log']);
  });

  it('[UI-113] ADR 243 decision 2: the same error again within a minute is held, and counted in the next line of it', () => {
    const t = logged();
    const e = () => new TypeError('x');
    reportError('the start', e());
    t.at(30_000);
    reportError('the start', e());
    reportError('the start', new RangeError('x')); // another kind: its own line
    t.at(61_000);
    reportError('the start', e());
    expect(t.lines.map((l) => l.detail)).toEqual([
      'the start (TypeError)',
      'the start (RangeError)',
      'the start (TypeError)\tmore\t1\t30000',
    ]);
    expect(t.console).toHaveLength(4); // the console has every one
  });
});

/** A held writer over a log in memory, errors written to it, and the console's writes caught; `at` sets the clock. */
function logged() {
  let now = 0;
  const lines: { step: WakeStep; detail?: LogDetail | undefined }[] = [];
  const console_: unknown[][] = [];
  vi.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => void console_.push(parts));
  errorsTo(heldLog({ log: async (step, detail) => void lines.push({ step, detail }) }, () => now, reportLogFailure));
  return { lines, console: console_, at: (ms: number) => void (now = ms) };
}
