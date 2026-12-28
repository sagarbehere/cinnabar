import { zonedClock } from '@cinnabar/core';
import type { Filter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { draftOf } from '@cinnabar/ui/logic';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

// [UI-100] [FILT-22] ADR 200 decision 13: a list or a sidebar count whose filter names now follows the minute; nothing else is read again.

const LATE: Filter = {
  all: [
    { field: 'status', op: 'eq', value: 'open' },
    { field: 'due_date', op: 'lt', value: { rel: 'now' } },
  ],
};

/** A store at `now` (UTC, the test clock's zone) whose minute the test moves (`moved`), counting the queries it runs. */
async function storeAt(start: string) {
  const at = { now: start, queries: 0 };
  let moved = (): void => undefined;
  const { store, core, faults } = await createTestStore({
    clock: zonedClock('UTC', () => at.now),
    watchMinute: (m) => void (moved = m),
    onStorage: (e) => void (e === 'query' && at.queries++),
  });
  await store.testing.idle(); // the start's jobs (the counts, the repairs) done before the minute moves
  const minute = async (now: string) => {
    at.now = now;
    at.queries = 0;
    moved();
    await store.testing.idle();
  };
  return { store, core, faults, at, minute };
}

describe('the minute (ADR 200 decision 13)', () => {
  it('[UI-100] [FILT-22] a list whose filter names now is read again at the minute, and its count: a task due at 09:30 joins at 09:31', async () => {
    const { store, core, faults, minute } = await storeAt(`${FIXTURE_TODAY}T09:29:00.000Z`);
    const id = await core.task({ title: 'Call the bank', due_date: FIXTURE_TODAY, due_time: '09:30' });
    await store.testing.openViewEditor(null, {
      draft: { ...draftOf(undefined, { properties: [] }), name: 'Late', filter: LATE },
    });
    await store.saveView();
    const late = store.testing.view.value!;
    expect([
      late.name,
      store.listRows.value.some((r) => r.kind === 'task' && r.id === id),
      store.state.counts[late.id],
    ]).toEqual(['Late', false, { rest: 0, someday: 0 }]);

    await minute(`${FIXTURE_TODAY}T09:30:30.000Z`); // 09:30: due now, not before it
    expect(store.listRows.value.some((r) => r.kind === 'task' && r.id === id)).toBe(false);
    await minute(`${FIXTURE_TODAY}T09:31:00.000Z`);
    expect([store.listRows.value.some((r) => r.kind === 'task' && r.id === id), store.state.counts[late.id]]).toEqual([
      true,
      { rest: 1, someday: 0 },
    ]);
    expect(faults).toEqual([]);
  });

  it('[UI-100] with nothing naming now, the minute reads nothing again', async () => {
    const { store, at, minute } = await storeAt(`${FIXTURE_TODAY}T09:29:00.000Z`);
    expect(store.state.views.length).toBeGreaterThan(0);
    await minute(`${FIXTURE_TODAY}T09:31:00.000Z`);
    expect(at.queries).toBe(0);
  });
});
