// ADR 167, R-304 (review F3 of 6d31505): what a device keeps, on Evolu, as two windows of one account share it: a
// read-change-write in each at once keeps both changes, under the lock named for the database; another database's
// values don't wait for it.
import { keepFold, readLocal, updateLocal, VIEW_FOLDS } from '@cinnabar/core';
import { openEvoluNode } from '@cinnabar/storage/evolu/node';
import { tmpdir } from 'node:os';
import { describe, expect, it, onTestFinished } from 'vitest';

/** [DATA-13] ADR 188: `id` collapsed in the view `today`, kept as a window keeps it. */
const collapse = (local: Parameters<typeof keepFold>[0], id: string) =>
  keepFold(local, 'today', { task: id, collapsed: true }, new Set());
/** What is kept collapsed in `today`. */
const kept = async (local: Parameters<typeof readLocal>[0]) => (await readLocal(local, VIEW_FOLDS))?.today?.except;

const open = async (appName: string, mnemonic?: string) => {
  const opened = await openEvoluNode({ appName, dir: tmpdir(), memoryOnly: true, ...(mnemonic ? { mnemonic } : {}) });
  onTestFinished(opened.dispose);
  return opened;
};

describe('a kept value two windows of one account change at once, on Evolu (R-304)', () => {
  it('[DATA-13] each window’s collapse is kept: neither writes over the other’s', async () => {
    const first = await open('local-lock');
    const second = await open('local-lock', first.mnemonic); // another window of the same account
    await collapse(first.localState, 'seen');
    expect(await kept(second.localState)).toEqual(['seen']); // one database: each window reads the other’s
    await Promise.all([
      collapse(first.localState, 'a'),
      collapse(second.localState, 'b'),
      collapse(first.localState, 'c'),
    ]);
    expect(await kept(first.localState)).toEqual(['a', 'b', 'c', 'seen']);
  });

  it('[DATA-13] a read under the lock sees what the window that held it kept, though this window loaded the value before (review F1 of 90bea0e)', async () => {
    const first = await open('local-fresh');
    const second = await open('local-fresh', first.mnemonic);
    await collapse(first.localState, 'seen');
    expect(await kept(first.localState)).toEqual(['seen']); // the first window has loaded it
    const writing = second.localState.oneAtATime(() =>
      second.localState.set(VIEW_FOLDS.key, { today: { mode: 'expanded', except: ['seen', 'b'] } }),
    ); // holds the lock first
    const read = updateLocal(first.localState, VIEW_FOLDS, (now) => ({ answer: now?.today?.except })); // waits for it
    await writing;
    expect(await read).toEqual(['seen', 'b']); // not the load from before the other window's write
  });

  it('[DATA-13] ADR 230: a read another window’s change prompts sees it, though this window read its copy before', async () => {
    const first = await open('local-copy');
    const second = await open('local-copy', first.mnemonic);
    expect(await kept(second.localState)).toBeUndefined(); // the second window's copy, loaded before the write
    const heard: Promise<unknown>[] = []; // each read the other window's change prompted
    const stop = second.localState.onChange(() => void heard.push(kept(second.localState)));
    await collapse(first.localState, 'a');
    await expect.poll(() => heard.length).toBeGreaterThan(0);
    expect(await heard.at(-1)).toEqual(['a']);
    stop();
  });

  it('[DATA-13] the lock is the database’s: another account’s values don’t wait while it is held', async () => {
    const held = await open('local-lock-held');
    const other = await open('local-lock-other');
    let release = () => undefined as void;
    const holding = held.localState.oneAtATime(() => new Promise<void>((resolve) => (release = resolve)));
    await collapse(other.localState, 'a'); // would wait for `release` under one lock
    expect(await kept(other.localState)).toEqual(['a']);
    release();
    await holding;
  });
});
