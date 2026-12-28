// [UI-124] A task's address opened (ADR 250 decision 18): the OS's, through a fake linker as the shell's would hand them,
// and the web app's own address; each opened once the start listens, as quick find opens a task, or said in words.
import { builtinViewId } from '@cinnabar/core';
import { trashed } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import type { Linker } from '../linker';
import { createTestStore, inboxWith, loggingShell, memoryHistory } from './testing';

/** A linker as macOS's would be: the address that launched the app handed over as it listens; `open` one while it runs. */
function testLinker(launched: string | null = null) {
  let heard: ((url: string) => void) | null = null;
  const linker: Linker = {
    onOpen: async (opened) => {
      heard = opened;
      if (launched !== null) opened(launched);
    },
  };
  return { linker, open: (url: string) => heard?.(url), listening: () => heard !== null };
}

describe('[UI-124] a task’s address opened', () => {
  it('[UI-124] one that launched the app opens its task once the app has started, selected with its details, as quick find does', async () => {
    const first = await createTestStore();
    const id = await first.core.task({ title: 'Call the bank', inbox: false });
    await first.store.testing.idle();
    const { linker } = testLinker(`cinnabar://task/${id}`);
    const t = await createTestStore({ linker, storage: first.core.storage });
    await t.store.testing.idle();
    expect([t.store.state.viewId, t.store.state.selection, t.store.state.detailOpen]).toEqual([
      builtinViewId(t.core.ctx, 'all'),
      [id],
      true,
    ]);
    expect(t.faults).toEqual([]);
  });

  it('[UI-124] one opened while the app runs: a done task opens in All tasks; one in the Trash and one not here say so; another address, nothing', async () => {
    const os = testLinker();
    const logged: string[] = [];
    const { store, core, ids, faults } = await inboxWith(['Old plan'], {
      linker: os.linker,
      log: loggingShell(logged),
    });
    expect(os.listening()).toBe(true);
    const done = await core.task({ title: 'Renew passport', status: 'done' }); // the Inbox doesn't list it
    await store.testing.idle();
    os.open(`cinnabar://task/${done}`);
    await store.testing.idle();
    expect([store.state.viewId, store.state.selection]).toEqual([builtinViewId(core.ctx, 'all'), [done]]);
    await trashed(core, ids[0]!);
    await store.testing.idle();
    os.open(`cinnabar://task/${ids[0]}`);
    await store.testing.idle();
    expect(store.state.toast?.message).toBe('That task is in the Trash');
    os.open('cinnabar://task/not-synced-here-yet000');
    await store.testing.idle();
    expect(store.state.toast?.message).toBe('That task isn’t on this device: deleted for good, or not synced here yet');
    os.open('cinnabar://settings');
    await store.testing.idle();
    expect(store.state.selection).toEqual([done]); // nothing changed
    expect(logged.filter((l) => l.startsWith('link '))).toEqual([
      'link A task’s address opened: its task opened',
      'link A task’s address opened: its task was in the Trash',
      'link A task’s address opened: its task wasn’t on this device',
      'link A task’s address opened: nothing opened (not a task’s address)',
    ]);
    expect(logged.join('\n')).not.toMatch(new RegExp(`${done}|${ids[0]}`)); // never its id
    expect(faults).toEqual([]);
  });

  it('[UI-124] in the web app: the page’s own address opens its task, and the address bar reads `/` at once', async () => {
    const first = await createTestStore();
    const id = await first.core.task({ title: 'Call the bank', inbox: false });
    await first.store.testing.idle();
    const history = memoryHistory(`https://tasks.example.com/task/${id}`);
    const t = await createTestStore({ history: history.host, storage: first.core.storage });
    await t.store.testing.idle();
    expect([history.address(), t.store.state.selection, t.store.state.detailOpen]).toEqual([
      'https://tasks.example.com/',
      [id],
      true,
    ]);
    const plain = memoryHistory('https://tasks.example.com/?seed=x');
    await (await createTestStore({ history: plain.host, storage: first.core.storage })).store.testing.idle();
    expect(plain.address()).toBe('https://tasks.example.com/?seed=x'); // not a task's address: left as it is
  });

  it('[UI-124] [UI-85] on the phone in the selection mode, an address opened leaves it, its task alone selected', async () => {
    const os = testLinker();
    const { store, ids } = await inboxWith(['Plan trip', 'Book hotel'], {
      linker: os.linker,
      arrangement: { phone: () => true, follow: () => undefined },
      history: memoryHistory().host,
    });
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    store.testing.select(ids[1]!, 'toggle');
    expect(store.state.selecting).toBe(true);
    os.open(`cinnabar://task/${ids[1]}`);
    await store.testing.idle();
    expect([store.state.selecting, store.state.selection]).toEqual([false, [ids[1]]]);
  });
});
