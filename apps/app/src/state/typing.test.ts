import { describe, expect, it } from 'vitest';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { shareTyped, useDraft } from '@cinnabar/ui/logic';
import { effectScope } from 'vue';
import { createTestStore, inboxWith } from './testing';

/** A store, then a second start on the same account and device, as the app opens again after iOS ended it. */
async function hiddenThenAgain(type: (t: Awaited<ReturnType<typeof inboxWith>>) => Promise<() => void>) {
  const localState = createMemoryLocalState();
  const first = await inboxWith(['Plan trip'], { localState });
  const stop = await type(first);
  first.store.pageHidden();
  await first.store.idle();
  stop(); // the page went
  const again = await createTestStore({ localState, storage: first.core.storage, newAccount: false, device: first.core.ctx.device, clock: first.core.ctx.clock });
  await again.store.idle();
  return { first, again, localState };
}

describe('what is typed survives the app being ended while hidden (ADR 175)', () => {
  it('[UI-90] a new task’s title being typed comes back in the entry, in its view, at the next start; once', async () => {
    const { first, again, localState } = await hiddenThenAgain(async ({ store }) => {
      await store.run('view.jump.2');
      await store.run('task.new');
      return shareTyped('entry', () => 'Buy milk');
    });
    expect(again.store.state.viewId).toBe(first.store.state.viewId);
    expect(again.store.state.entry).toMatchObject({ parent: null, text: 'Buy milk' });
    expect(await localState.get('typing')).toBeNull(); // brought back once
  });

  it('[UI-90] an open row edit comes back on its task, with its text', async () => {
    let task = '';
    const { again } = await hiddenThenAgain(async ({ store, ids }) => {
      task = ids[0]!;
      store.select(task, 'replace');
      await store.idle();
      await store.run('task.rename');
      return shareTyped('rename', () => 'Plan the trip');
    });
    expect(again.store.state.editingId).toBe(task);
    expect(again.store.state.editText).toBe('Plan the trip');
  });

  it('[UI-90] shown again, the page still holds it: nothing is kept to bring back', async () => {
    const localState = createMemoryLocalState();
    const { store } = await createTestStore({ localState });
    await store.run('task.new');
    const stop = shareTyped('entry', () => 'Buy milk');
    store.pageHidden();
    await store.idle();
    expect(await localState.get('typing')).toMatchObject([{ kind: 'entry', text: 'Buy milk' }]);
    store.pageShown();
    await store.idle();
    expect(await localState.get('typing')).toBeNull();
    stop();
  });

  it('[UI-90] hidden saves every field’s draft being typed in, through the store (R-299)', async () => {
    const { store } = await createTestStore();
    const saved: string[] = [];
    const scope = effectScope();
    const notes = scope.run(() => useDraft({ source: () => '', save: (text) => void saved.push(text) }))!;
    notes.start();
    notes.text.value = 'Call before noon';
    store.pageHidden();
    expect(saved).toEqual(['Call before noon']);
    scope.stop();
  });

  it('[UI-90] a second window started while the first is still open leaves the first’s text alone (review F1 of 50b8561)', async () => {
    const localState = createMemoryLocalState();
    const first = await createTestStore({ localState, windows: { id: 'test-first', open: async () => new Set(['test-first']) } });
    await first.store.run('task.new');
    const stop = shareTyped('entry', () => 'Buy milk');
    first.store.pageHidden(); // switched to another tab
    await first.store.idle();
    stop();
    const both = async () => new Set(['test-first', 'test-second']);
    const second = await createTestStore({ localState, storage: first.core.storage, newAccount: false, device: first.core.ctx.device, clock: first.core.ctx.clock, windows: { id: 'test-second', open: both } });
    await second.store.idle();
    expect(second.store.state.entry).toBeNull(); // the first window, still open, holds its own
    expect(await localState.get('typing')).toHaveLength(1);
  });
});

