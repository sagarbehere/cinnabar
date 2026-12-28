// [UI-113] ADR 243 decisions 2, 3 and 12: the diagnostic log's lines of errors and repairs, through the store's own
// paths: a command that fails, a failure shown outside a job, a repair after another device's change.
import { readWakeLog, type WakeEntry } from '@cinnabar/core';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryWakes } from '../dev-wakes';
import { errorsTo } from '../errors';
import { createTestStore, LOG_MARKER, MARKED, markedLines } from './testing';

afterEach(() => {
  errorsTo(null);
  vi.restoreAllMocks();
});

/** A store over a log kept in memory, its console caught: the log's lines of `step` read back. */
async function logged(o: Parameters<typeof createTestStore>[0] = {}) {
  const wakes = memoryWakes(() => Date.parse('2026-09-27T09:00:00Z'));
  const consoleLines: unknown[][] = [];
  vi.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => void consoleLines.push(parts));
  const t = await createTestStore({ ...o, log: wakes });
  const lines = async (step: WakeEntry['step']) =>
    readWakeLog(await wakes.read())
      .filter((e) => e.step === step)
      .map((e) => e.detail);
  return { ...t, wakes, lines, consoleLines };
}

describe('errors and repairs in the diagnostic log (ADR 243)', () => {
  it('[UI-113] [UI-73] a command that fails writes one line by its id and the failure’s type, never its title or message', async () => {
    const failing = { on: false };
    const t = await logged({ failing });
    await t.store.run('view.save', { view: { name: MARKED.view, filter: { all: [] } } });
    await t.store.testing.idle();
    failing.on = true;
    await t.store.run('view.save', { view: { name: `${MARKED.view} 2`, filter: { all: [] } } });
    failing.on = false;
    await t.store.testing.idle();
    expect(t.store.state.toast?.message).toMatch(/^Couldn’t finish/);
    const errors = await t.lines('error');
    expect(errors.filter((d) => d?.startsWith('view.save'))).toEqual(['view.save (Error)']); // one, not the job's too
    expect(markedLines((await t.wakes.read()) + errors.join('\n'))).toEqual([]);
    expect(t.consoleLines.some((p) => p[0] === 'view.save')).toBe(true); // the raw error is the console's
  });

  it('[UI-113] [UI-73] a job that fails writes one line by its name', async () => {
    const failing = { on: false };
    const t = await logged({ failing });
    const id = await t.core.task({ title: 'Plan the trip', inbox: true });
    await t.store.testing.idle();
    failing.on = true;
    await writtenElsewhere(t.core, 'task', id, { title: 'Renamed elsewhere' }); // the refresh's job reads, and fails
    await t.store.testing.idle();
    failing.on = false;
    const errors = await t.lines('error');
    expect(errors.length).toBeGreaterThan(0);
    expect(new Set(errors).size).toBe(errors.length); // each failure once: never the job's and its report's
    expect(errors.every((d) => /^[\w .’-]+ \(Error\)$/.test(d ?? ''))).toBe(true);
  });

  it('[UI-113] [UI-73] an error the person is told in the app’s words writes no line', async () => {
    const t = await logged();
    await t.store.run('view.save', { view: { name: '', filter: { all: [] } } });
    await t.store.testing.idle();
    expect(t.store.state.toast?.message).not.toMatch(/^Couldn’t finish/);
    expect(await t.lines('error')).toEqual([]);
  });

  it('[UI-113] a failure shown outside a job, its message the person’s text, writes its place and type alone', async () => {
    const t = await logged();
    t.store.showProblem(new TypeError(MARKED.title), 'A key');
    await t.store.testing.idle();
    expect(await t.lines('error')).toEqual(['A key (TypeError)']);
    expect(markedLines(await t.wakes.read())).toEqual([]);
  });

  it('[UI-113] [DATA-39] a repair after another device’s change writes its kind and count, never the key', async () => {
    const t = await logged();
    const key = `${LOG_MARKER}key`;
    await t.store.run('property.create', { key, name: MARKED.property, type: 'text' });
    await t.store.run('property.create', { key: 'other', name: 'Other', type: 'text' });
    await t.store.testing.idle();
    const other = (await t.core.schema()).properties.find((p) => p.key === 'other')!.id;
    await writtenElsewhere(t.core, 'property_def', other, { key }); // two devices gave two properties one key
    await t.store.testing.idle();
    expect(await t.lines('repaired')).toEqual(['Repaired: duplicate property keys ×1']);
    expect(markedLines(await t.wakes.read())).toEqual([]);
  });
});
