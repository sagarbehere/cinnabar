// [AGENT-36] ADR 250 decision 23: whether the agent's replica has caught up with the account once.
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { AGENT_CAUGHT_UP, hasCaughtUp, noteCaughtUp } from './caught-up';

const AT = '2026-12-07T10:00:00.000Z';

describe('[AGENT-36] caught up once', () => {
  it('[AGENT-36] is kept the first time a sync completes, and only then', async () => {
    const local = createMemoryLocalState();
    expect(await noteCaughtUp(local, { state: 'syncing' }, AT)).toBe(false);
    expect(await noteCaughtUp(local, { state: 'failed', problem: 'other', detail: 'Error' }, AT)).toBe(false);
    expect(await hasCaughtUp(local)).toBe(false);
    expect(await noteCaughtUp(local, { state: 'synced', upToDateSince: 1 }, AT)).toBe(true);
    expect([await hasCaughtUp(local), await local.get(AGENT_CAUGHT_UP.key)]).toEqual([true, AT]);
  });

  it('[AGENT-36] stays once kept, whatever the sync says after (a restart while offline)', async () => {
    const local = createMemoryLocalState({ [AGENT_CAUGHT_UP.key]: AT });
    expect(await noteCaughtUp(local, { state: 'lost', since: 1 }, '2026-12-08T10:00:00.000Z')).toBe(true);
    expect(await local.get(AGENT_CAUGHT_UP.key)).toBe(AT);
  });

  it('[AGENT-36] a kept value that isn’t a time reads as not caught up', async () => {
    expect(await hasCaughtUp(createMemoryLocalState({ [AGENT_CAUGHT_UP.key]: 42 }))).toBe(false);
  });
});
