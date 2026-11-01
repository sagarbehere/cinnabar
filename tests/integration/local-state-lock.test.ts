// ADR 167, R-304 (review F3 of 6d31505): what a device keeps, on Evolu, as two windows of one account share it: a
// read-change-write in each at once keeps both changes, under the lock named for the database; another database's
// values don't wait for it.
import { COLLAPSED, readLocal, setCollapsed, updateLocal } from '@cinnabar/core';
import { openEvoluNode } from '@cinnabar/storage/evolu/node';
import { tmpdir } from 'node:os';
import { describe, expect, it, onTestFinished } from 'vitest';

const open = async (appName: string, mnemonic?: string) => {
  const opened = await openEvoluNode({ appName, dir: tmpdir(), memoryOnly: true, ...(mnemonic ? { mnemonic } : {}) });
  onTestFinished(opened.dispose);
  return opened;
};

describe('a kept value two windows of one account change at once, on Evolu (R-304)', () => {
  it('[DATA-13] each window’s collapse is kept: neither writes over the other’s', async () => {
    const first = await open('local-lock');
    const second = await open('local-lock', first.mnemonic); // another window of the same account
    await setCollapsed(first.localState, 'seen', true);
    expect(await readLocal(second.localState, COLLAPSED)).toEqual(['seen']); // one database: each window reads the other’s
    await Promise.all([setCollapsed(first.localState, 'a', true), setCollapsed(second.localState, 'b', true), setCollapsed(first.localState, 'c', true)]);
    expect([...((await readLocal(first.localState, COLLAPSED)) ?? [])].sort()).toEqual(['a', 'b', 'c', 'seen']);
  });

  it('[DATA-13] a read under the lock sees what the window that held it kept, though this window loaded the value before (review F1 of 90bea0e)', async () => {
    const first = await open('local-fresh');
    const second = await open('local-fresh', first.mnemonic);
    await setCollapsed(first.localState, 'seen', true);
    expect(await readLocal(first.localState, COLLAPSED)).toEqual(['seen']); // the first window has loaded it
    const writing = second.localState.oneAtATime(() => second.localState.set(COLLAPSED.key, ['seen', 'b'])); // holds the lock first
    const read = updateLocal(first.localState, COLLAPSED, (kept) => ({ answer: kept })); // waits for it
    await writing;
    expect(await read).toEqual(['seen', 'b']); // not the load from before the other window's write
  });

  it('[DATA-13] the lock is the database’s: another account’s values don’t wait while it is held', async () => {
    const held = await open('local-lock-held');
    const other = await open('local-lock-other');
    let release = () => undefined as void;
    const holding = held.localState.oneAtATime(() => new Promise<void>((resolve) => (release = resolve)));
    await setCollapsed(other.localState, 'a', true); // would wait for `release` under one lock
    expect(await readLocal(other.localState, COLLAPSED)).toEqual(['a']);
    release();
    await holding;
  });
});
