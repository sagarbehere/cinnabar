import { addDays } from '@cinnabar/filter';
import { zonedClock } from '@cinnabar/core';
import { seedFixture } from '@cinnabar/core/seed';
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

/** The storage, with every write it is given kept in `writes` before it is made. */
function watchingWrites(storage: StorageAdapter): { storage: StorageAdapter; writes: unknown[] } {
  const writes: unknown[] = [];
  const watched = new Proxy(storage, {
    get: (target, name, receiver) =>
      name === 'mutate'
        ? (ops: Parameters<StorageAdapter['mutate']>[0]) => (writes.push(ops), target.mutate(ops))
        : Reflect.get(target, name, receiver),
  });
  return { storage: watched, writes };
}

describe('nothing writes synced data at start-up or on refresh (docs/architecture.md §4 rule 4, ADR 083)', () => {
  it('[VIEW-02] a second start of an existing account, its screens and a new day’s refresh, write nothing', async () => {
    const first = await createTestStore(); // a new account: its built-in views written once, here
    await seedFixture(first.core.storage);
    await first.store.testing.idle();

    const { storage, writes } = watchingWrites(first.core.storage);
    let newDay = (): void => undefined;
    let day = first.core.ctx.clock.today();
    let now = `${day}T09:00:00.000Z`;
    const again = await createTestStore({
      storage,
      newAccount: false,
      device: first.core.ctx.device,
      clock: zonedClock('UTC', () => now),
      watchMinute: (f) => (newDay = f),
    });
    await again.store.testing.idle();
    for (const command of [
      'view.jump.1',
      'view.jump.2',
      'view.jump.3',
      'trash.open',
      'settings.open',
      'help.open',
      'view.jump.1',
    ] as const) {
      await again.store.run(command);
      await again.store.testing.idle();
    }
    const views = again.store.state.views;
    day = addDays(day, 1);
    now = `${day}T09:00:00.000Z`; // R-472: the day turns with the clock's now, not its today alone
    newDay(); // [DATA-03] the minute's turn finds a new day, and refreshes everything (review F1 of 759dd94)
    await again.store.testing.idle();
    expect([again.store.state.today, again.store.state.views === views]).toEqual([day, false]); // a refresh ran

    expect(again.store.state.outline.length).toBeGreaterThan(0); // it read the fixture
    expect(writes).toEqual([]);
    expect(again.faults).toEqual([]);
  });
});
