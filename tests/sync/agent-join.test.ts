import { heldTaskCount } from '../../packages/core/src/account';
import { fixedClock, storedRows } from '../../packages/core/src/testing';
import { HOME_ZONE_NEEDED_TEXT } from '../../packages/core/src/settings';
import { afterEach, describe, expect, it } from 'vitest';
import { joinAccount } from '../../apps/agent/src/installation';
import { openReplica, type Replica } from '../../apps/agent/src/replica';
import { REPLICA_TEST_MS } from '../../scripts/lib/paths';
import { testDir } from '../setup/test-dir';
import { replicas, type Replicas } from './harness';

// [AGENT-33] [AGENT-36] ADR 250 decision 23: the agent joins an account another device made, on real Evolu replicas
// through a relay, catches up, and its start writes nothing to the account (architecture §4 rule 4).

let sync: Replicas | undefined;
let agent: Replica | undefined;
afterEach(async () => {
  await agent?.close();
  await sync?.close();
  [agent, sync] = [undefined, undefined];
});

const quiet = { warn: () => {} };

describe('the agent joining an account', () => {
  it('[AGENT-33] [AGENT-36] joins, catches up with what another device holds, and keeps that it has', async () => {
    sync = await replicas(['mac']);
    const mac = sync.devices['mac']!;
    await mac.task({ title: 'Plan trip' });
    await mac.task({ title: 'Call mum' });
    await sync.settled();
    const dir = testDir('agent-join');
    const o = {
      uid: process.getuid!(),
      clock: fixedClock(),
      logger: quiet,
      waitMs: REPLICA_TEST_MS / 2,
      isolated: true,
    };
    const joined = await joinAccount({ dir, phrase: sync.mnemonic, relay: sync.relay.url, name: 'Studio agent' }, o);
    expect(joined).toEqual({
      caughtUp: true,
      lines: ['Joined the account as “Studio agent”.', `This account has no home time zone. ${HOME_ZONE_NEEDED_TEXT}`],
    });
    // the service's start: the replica opens caught up, holding the account's tasks
    const rowsBefore = JSON.stringify(await storedRows(mac, 'task'));
    agent = await openReplica({
      dir,
      phrase: sync.mnemonic,
      relay: sync.relay.url,
      logger: quiet,
      clock: fixedClock(),
      isolated: true,
    });
    expect(agent.caughtUp()).toBe(true);
    expect(await agent.runner.read((ctx) => heldTaskCount(ctx), 'Count the tasks')).toBe(2);
    await agent.runner.settled();
    await sync.settled();
    expect(JSON.stringify(await storedRows(mac, 'task'))).toBe(rowsBefore); // nothing written at start: no repair was due
  });
});
