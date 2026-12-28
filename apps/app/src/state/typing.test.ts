import { foldOf, isGroupFolded } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { shareTyped, useDraft } from '@cinnabar/ui/logic';
import { effectScope } from 'vue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { createTestStore, inboxWith } from './testing';

/** A store, then a second start on the same account and device, as the app opens again after iOS ended it. */
async function hiddenThenAgain(
  type: (t: Awaited<ReturnType<typeof inboxWith>>) => Promise<() => void>,
  meanwhile?: (t: Awaited<ReturnType<typeof inboxWith>>) => Promise<void>,
  titles = ['Plan trip'],
) {
  const localState = createMemoryLocalState();
  const first = await inboxWith(titles, { localState });
  const stop = await type(first);
  first.store.pageHidden();
  await first.store.testing.idle();
  stop(); // the page went
  await meanwhile?.(first); // what changed before the next start (another device, as storage sees it)
  const again = await createTestStore({
    localState,
    storage: first.core.storage,
    newAccount: false,
    device: first.core.ctx.device,
    clock: first.core.ctx.clock,
  });
  await again.store.testing.idle();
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
      store.testing.select(task, 'replace');
      await store.testing.idle();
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
    await store.testing.idle();
    expect(await localState.get('typing')).toMatchObject([{ kind: 'entry', text: 'Buy milk' }]);
    store.pageShown();
    await store.testing.idle();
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
    const first = await createTestStore({
      localState,
      windows: { id: 'test-first', open: async () => new Set(['test-first']) },
    });
    await first.store.run('task.new');
    const stop = shareTyped('entry', () => 'Buy milk');
    first.store.pageHidden(); // switched to another tab
    await first.store.testing.idle();
    stop();
    const both = async () => new Set(['test-first', 'test-second']);
    const second = await createTestStore({
      localState,
      storage: first.core.storage,
      newAccount: false,
      device: first.core.ctx.device,
      clock: first.core.ctx.clock,
      windows: { id: 'test-second', open: both },
    });
    await second.store.testing.idle();
    expect(second.store.state.entry).toBeNull(); // the first window, still open, holds its own
    expect(await localState.get('typing')).toHaveLength(1);
  });

  describe('D85: where it comes back when its place has left the view', () => {
    type T = Awaited<ReturnType<typeof inboxWith>>;
    /** Anytime, sorted by hand, so a new task's place is where its row was opened. */
    const inAnytime = async ({ store }: T) => {
      await store.openFromSidebar(store.state.views.find((v) => v.name === 'Anytime')!.id);
      await store.testing.idle();
    };
    /** A do date takes a task out of Anytime, as another device's change would. */
    const outOfAnytime =
      (i: number) =>
      async ({ store, ids }: T) => {
        await store.run('task.setDoDate', { date: FIXTURE_TODAY }, store.testing.on([ids[i]!]));
        await store.testing.idle();
      };
    const typedBelow = (i: number) => async (t: T) => {
      await inAnytime(t);
      t.store.testing.select(t.ids[i]!, 'replace');
      await t.store.testing.idle();
      await t.store.run('task.newBelow');
      expect(t.store.state.entry?.place).toEqual({ after: t.ids[i] });
      return shareTyped('entry', () => 'Buy milk');
    };

    it('[UI-90] [CMD-27] a new task’s title comes back at the place it was, below the task it followed, which Tab nests under', async () => {
      const { again, first } = await hiddenThenAgain(typedBelow(0), undefined, ['Plan trip', 'Book train']);
      expect(again.store.state.entry).toMatchObject({
        parent: null,
        place: { after: first.ids[0] },
        text: 'Buy milk',
        previous: first.ids[0],
      }); // [CMD-27] B-170: Tab nests under it
    });

    it('[UI-90] [CMD-27] B-170 review F1 of 107dcf7: in a view sorted by fields, the task N opened the row below is still what Tab nests it under after the app comes back', async () => {
      const { again, first } = await hiddenThenAgain(
        async (t) => {
          await t.store.run('view.save', {
            view: {
              name: 'Fruit',
              filter: { field: 'title', op: 'contains', value: 's' },
              sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] },
            },
          });
          await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'Fruit')!.id);
          await t.store.testing.idle();
          t.store.testing.select(t.ids[0]!, 'replace'); // Apples, drawn above Pears: the row goes at the end, below Pears
          await t.store.testing.idle();
          await t.store.run('task.newBelow');
          expect(t.store.state.entry?.place).toBe('last'); // a sorted level keeps no task to follow
          return shareTyped('entry', () => 'Wash');
        },
        undefined,
        ['Apples', 'Pears'],
      );
      expect(again.store.state.entry).toMatchObject({ parent: null, text: 'Wash', previous: first.ids[0] });
      await again.store.entry.indent(); // Tab
      expect(again.store.state.entry?.parent).toBe(first.ids[0]);
    });

    it('[UI-90] [CMD-29] [VIEW-18] B-166: the group it was opened in comes back with it, not the first copy’s of its parent', async () => {
      let p2 = '';
      const { again } = await hiddenThenAgain(
        async (t) => {
          await t.store.run('property.create', {
            key: 'priority',
            name: 'Priority',
            type: 'select',
            options: [{ label: 'P1' }, { label: 'P2' }],
          });
          const priority = (await t.core.schema()).properties.find((p) => p.key === 'priority')!;
          const [p1, second] = priority.options!.map((o) => o.id);
          p2 = second!;
          await t.store.run('view.save', {
            view: { name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: priority.key } },
          });
          await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
          const trip = t.ids[0]!; // no priority: drawn dimmed in P1 and in P2
          const [pack, book] = [
            await t.core.task({ title: 'Pack', parentId: trip, props: { priority: p1! } }),
            await t.core.task({ title: 'Book', parentId: trip, props: { priority: p2 } }),
          ];
          await t.store.testing.idle();
          await t.store.rowsInView([trip, pack, book]);
          t.store.testing.select(`${trip}@${p2}`, 'replace');
          await t.store.testing.idle();
          await t.store.run('task.newSubtask');
          expect(t.store.state.entry?.group).toBe(p2);
          return shareTyped('entry', () => 'Tickets');
        },
        async (first) => {
          // [CMD-55] review F1 of bbcbcad: its group folded while the app was away (another window, say)
          await first.store.run('view.foldGroup', { group: p2 });
          await first.store.testing.idle();
        },
        ['Trip'],
      );
      expect(again.store.state.entry).toMatchObject({ text: 'Tickets', group: p2 });
      expect(isGroupFolded(foldOf(again.store.state.folds, again.store.state.viewId), p2)).toBe(false); // reopened in it: unfolded
    });

    it('[UI-90] the task it followed gone from the view: at the end of its parent’s tasks', async () => {
      const { again } = await hiddenThenAgain(typedBelow(0), outOfAnytime(0), ['Plan trip', 'Book train']);
      expect(again.store.state.entry).toMatchObject({ parent: null, place: 'last', text: 'Buy milk' });
    });

    it('[UI-90] the task it followed gone from the view, its parent still shown: at the end of that parent’s tasks', async () => {
      let parent = '';
      const { again } = await hiddenThenAgain(
        async (t) => {
          parent = t.ids[0]!;
          const child = await t.core.task({ title: 'Pack bags', parentId: parent, inbox: true });
          await inAnytime(t);
          await t.store.rowsInView([parent, child]); // as the list does for the rows it draws
          t.store.testing.select(child, 'replace');
          await t.store.testing.idle();
          await t.store.run('task.newBelow');
          expect(t.store.state.entry).toMatchObject({ parent, place: { after: child } });
          t.ids.push(child);
          return shareTyped('entry', () => 'Book hotel');
        },
        outOfAnytime(2),
        ['Plan trip', 'Book train'],
      );
      expect(again.store.state.entry).toMatchObject({ parent, place: 'last', text: 'Book hotel' });
    });

    it('[UI-90] its parent gone from the view: at the end of the list, so its task goes where its row is drawn', async () => {
      const { again } = await hiddenThenAgain(
        async (t) => {
          await inAnytime(t);
          t.store.testing.select(t.ids[0]!, 'replace');
          await t.store.testing.idle();
          await t.store.run('task.newSubtask');
          expect(t.store.state.entry?.parent).toBe(t.ids[0]);
          return shareTyped('entry', () => 'Pack bags');
        },
        outOfAnytime(0),
        ['Plan trip', 'Book train'],
      );
      expect(again.store.state.entry).toMatchObject({ parent: null, place: 'last', text: 'Pack bags' });
    });

    it('[UI-90] a row edit whose task the view no longer shows doesn’t come back', async () => {
      const { again } = await hiddenThenAgain(
        async (t) => {
          await inAnytime(t);
          t.store.testing.select(t.ids[0]!, 'replace');
          await t.store.testing.idle();
          await t.store.run('task.rename');
          return shareTyped('rename', () => 'Plan the trip');
        },
        outOfAnytime(0),
        ['Plan trip', 'Book train'],
      );
      expect(again.store.state.editingId).toBeNull();
      expect(again.store.state.entry).toBeNull();
    });
  });
});
