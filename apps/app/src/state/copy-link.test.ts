// [CMD-64] ADR 144 Amendment 1: *Copy link*, a command that copies: its key, its menu item and its pick in the palette each
// start the copy while that key or click is handled (before anything queued runs), from the selection as it is then;
// its job then says so in turn, or why the copy failed.
import { describe, expect, it } from 'vitest';
import { inboxWith, testAccount } from './testing';

/** A store whose copies are recorded, or refused with `refuse`, as a browser refuses a copy. */
async function copying(titles: readonly string[], refuse?: Error) {
  const account = testAccount();
  const copied = refuse ? { ...account, copy: async () => Promise.reject(refuse) } : account;
  const t = await inboxWith(titles, { account: copied });
  const copies = () => account.calls.filter((c) => c.startsWith('copy '));
  return { ...t, copies };
}

describe('[CMD-64] Copy link', () => {
  it('[CMD-64] by its key: the copy starts as the key is handled, the app’s address of the selected task; the toast follows in turn', async () => {
    const { store, ids, copies } = await copying(['Plan trip']);
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    const ran = store.runKey('Alt+C');
    expect(copies()).toEqual([`copy cinnabar://task/${ids[0]}`]); // before the queue ran anything
    await ran;
    await store.testing.idle();
    expect(store.state.toast?.message).toBe('Link copied');
    expect(store.state.toast?.undoVersion ?? null).toBeNull(); // it changed nothing: no Undo
  });

  it('[CMD-64] the selection as it is when the key is pressed, not as keys queued before it leave it', async () => {
    const { store, ids, copies } = await copying(['Plan trip', 'Book train']);
    await store.rowsInView(ids);
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    const down = store.runKey('ArrowDown'); // queued: it selects the next row in its turn
    const ran = store.runKey('Alt+C');
    expect(copies()).toEqual([`copy cinnabar://task/${ids[0]}`]);
    await Promise.all([down, ran]);
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[1]]);
    expect(copies()).toHaveLength(1); // never again in its turn
  });

  it('[CMD-64] [UI-50] from the row’s menu, and from the palette, as the click or pick is handled', async () => {
    const { store, ids, copies } = await copying(['Plan trip']);
    await store.rowsInView(ids);
    store.onRowContext(ids[0]!);
    await store.testing.idle();
    expect(store.contextMenu.value.map((i) => i.label)).toContain('Copy link');
    const fromMenu = store.run('task.copyLink');
    expect(copies()).toHaveLength(1);
    await fromMenu;
    await store.run('palette.open');
    const fromPalette = store.onPick({ kind: 'command', id: 'task.copyLink' });
    expect(copies()).toEqual([`copy cinnabar://task/${ids[0]}`, `copy cinnabar://task/${ids[0]}`]);
    await fromPalette;
    await store.testing.idle();
    expect([store.state.picker, store.state.toast?.message]).toEqual([null, 'Link copied']);
  });

  it('[CMD-64] behind keys typed ahead, ⌥C copies nothing, and in its turn says so with its key', async () => {
    const { store, ids, copies } = await copying(['Plan trip']);
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    await Promise.all([store.runKey('Q', 'q'), store.runKey('Alt+C')]); // q, bound to nothing, still waits as ⌥C is pressed
    await store.testing.idle();
    expect(copies()).toEqual([]);
    expect(store.state.toast?.message).toBe(`Not copied: press ${store.keyOf('task.copyLink')} again`);
  });

  it('[CMD-64] behind keys typed ahead with no task selected, ⌥C is no command there: it says nothing', async () => {
    const { store, copies } = await copying(['Plan trip']);
    await Promise.all([store.runKey('Q', 'q'), store.runKey('Alt+C')]);
    await store.testing.idle();
    expect(copies()).toEqual([]);
    expect(store.state.toast).toBeNull();
  });

  it('[CMD-64] [UI-73] a copy refused says why, never “Link copied”', async () => {
    const { store, ids } = await copying(
      ['Plan trip'],
      new DOMException('Write permission denied.', 'NotAllowedError'),
    );
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    await store.runKey('Alt+C');
    await store.testing.idle();
    expect(store.state.toast?.message).toBe('Couldn’t finish “Copy link”.'); // the queue's report of the job's error
  });

  it('[CMD-64] with no task, or several, selected it isn’t offered: the key copies nothing', async () => {
    const { store, ids, copies } = await copying(['Plan trip', 'Book train']);
    await store.runKey('Alt+C');
    store.testing.select(ids[0]!, 'replace');
    store.testing.select(ids[1]!, 'extend');
    await store.testing.idle();
    await store.runKey('Alt+C');
    await store.testing.idle();
    expect(copies()).toEqual([]);
  });
});
