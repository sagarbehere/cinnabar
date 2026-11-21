import { CoreError } from '@cinnabar/core';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { describe, expect, it, vi } from 'vitest';
import { afterFault, NO_PROBLEMS, problemReporter, problemText, reasonOf, withFatal } from './errors';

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
    expect([reasonOf(new Error('quota exceeded')), reasonOf('gone')]).toEqual(['quota exceeded', 'gone']);
  });

  it('[UI-73] a command error: the app’s own words, or "Couldn’t finish" with the raw error logged', () => {
    const log = vi.fn();
    expect(problemText(new CoreError('A view needs a name.'), 'Save view', log)).toBe('A view needs a name.');
    expect(log).not.toHaveBeenCalled();
    const raw = new Error('SQLITE_ERROR: no such column: x');
    expect(problemText(raw, 'Save view', log)).toBe('Couldn’t finish “Save view”.');
    expect(log).toHaveBeenCalledWith(raw);
  });

  it('[UI-73] the store’s reporter: a command’s title from its id, or the phrase a job is named by', () => {
    const log = vi.fn();
    const shown: string[] = [];
    const r = problemReporter({
      titleOf: (id) => ({ 'view.save': 'Save view' })[id] ?? id,
      log,
      show: (text) => shown.push(text),
    });
    expect(r.problemOf(new Error('x'), 'view.save')).toBe('Couldn’t finish “Save view”.');
    expect(r.problemOf(new Error('no such column'), 'Show the list')).toBe('Couldn’t finish “Show the list”.');
    r.showProblem(new Error('lost focus'), 'A key'); // [UI-73] R-121: a key's or a drop's follow-up
    expect(shown).toEqual(['Couldn’t finish “A key”.']);
    expect(log).toHaveBeenCalledTimes(3);
  });
});
