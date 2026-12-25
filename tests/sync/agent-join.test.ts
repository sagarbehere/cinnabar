import { heldTaskCount } from '../../packages/core/src/account';
import { HOME_ZONE_NEEDED_TEXT } from '../../packages/core/src/settings';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import { fixedClock, storedRows, type TestCore } from '../../packages/core/src/testing';
import { seedNewAccount } from '../../packages/core/src/views';
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { DATABASE_FILE_SUFFIXES } from '../../packages/storage/src/evolu/node';
import { takeLock } from '../../apps/agent/src/lock';
import { installationFiles, joinAccount } from '../../apps/agent/src/installation';
import { openReplica, type Replica } from '../../apps/agent/src/replica';
import { replicaTimeoutMs } from '../../scripts/lib/load-limits';
import { testDir } from '../setup/test-dir';
import { replicas, type Replicas } from './harness';

// [AGENT-33] [AGENT-36] ADR 250 decision 23: the agent joins an account another device made, on real Evolu replicas
// through a relay, catches up, and neither its join nor its later start writes anything to the account (§4 rule 4).

let sync: Replicas | undefined;
let other: Replicas | undefined;
let agent: Replica | undefined;
afterEach(async () => {
  await agent?.close();
  await sync?.close();
  await other?.close();
  [agent, sync, other] = [undefined, undefined, undefined];
});

const quiet = { warn: () => {} };
const options = (waitMs: number) => ({
  uid: process.getuid!(),
  clock: fixedClock(),
  logger: quiet,
  waitMs,
  isolated: true,
});

/** Every synced table's rows on `device`, as text to compare. */
const everything = async (device: TestCore) =>
  JSON.stringify(await Promise.all(SYNCED_TABLES.map((table) => storedRows(device, table))));

/**
 * An account as the app makes it, with two tasks: seeded on the device that created it (its views and its home time zone,
 * [DATA-42]), or, `older`, as one made before the home time zone, which has none.
 */
async function account(o: { older?: boolean } = {}): Promise<{ sync: Replicas; mac: TestCore }> {
  const made = await replicas(['mac']);
  const mac = made.devices['mac']!;
  if (!o.older) await seedNewAccount(mac.ctx);
  await mac.task({ title: 'Plan trip' });
  await mac.task({ title: 'Call mum' });
  await made.settled();
  return { sync: made, mac };
}

describe('the agent joining an account', () => {
  it('[AGENT-33] [AGENT-36] joins, catches up, and writes nothing to the account, joining or starting again', async () => {
    const made = await account();
    sync = made.sync;
    const before = await everything(made.mac);
    const dir = testDir('agent-join');
    const asked = { dir, phrase: sync.mnemonic, relay: sync.relay.url, name: 'Studio agent' };
    expect(await joinAccount(asked, options(replicaTimeoutMs() / 2))).toEqual({
      caughtUp: true,
      lines: ['Joined the account. This installation is “Studio agent”.'],
    });
    // [AGENT-43] the file a service starts on, left once the join let go of the lock (a service finds it free)
    expect(existsSync(installationFiles(dir).joined)).toBe(true);
    expect(() => takeLock(installationFiles(dir).lock)()).not.toThrow();
    await sync.settled();
    expect(await everything(made.mac)).toBe(before);
    // the service's start: the replica opens caught up, holding the account's tasks, and writes nothing either
    agent = await openReplica({ ...asked, logger: quiet, clock: fixedClock(), isolated: true });
    expect(agent.caughtUp()).toBe(true);
    expect(await agent.runner.read((ctx) => heldTaskCount(ctx), 'Count the tasks')).toBe(2);
    await agent.runner.settled();
    await sync.settled();
    expect(await everything(made.mac)).toBe(before);
  });

  it('[AGENT-15] [DATA-42] [AGENT-33] says where to set a home time zone when the account has none', async () => {
    const made = await account({ older: true });
    sync = made.sync;
    const dir = testDir('agent-join');
    const asked = { dir, phrase: sync.mnemonic, relay: sync.relay.url, name: 'Studio agent' };
    expect(await joinAccount(asked, options(replicaTimeoutMs() / 2))).toEqual({
      caughtUp: true,
      lines: [
        'Joined the account. This installation is “Studio agent”.',
        `This account has no home time zone. ${HOME_ZONE_NEEDED_TEXT}`,
      ],
    });
  });

  it('[AGENT-33] a join that failed after its replica opened leaves nothing that a join of another account then reads', async () => {
    const first = await account();
    sync = first.sync;
    const dir = testDir('agent-join');
    // the first account's join opens its replica (its files made) and catches up, then fails before its mark is written
    const failing: typeof openReplica = async (o) => {
      const opened = await openReplica(o);
      await opened.whenCaughtUp(replicaTimeoutMs() / 2);
      await opened.close();
      throw new Error('The connection went away.');
    };
    await expect(
      joinAccount(
        { dir, phrase: sync.mnemonic, relay: sync.relay.url, name: 'Studio agent' },
        { ...options(replicaTimeoutMs() / 2), open: failing },
      ),
    ).rejects.toThrow('The connection went away.');
    const left = readdirSync(dir).filter((name) => DATABASE_FILE_SUFFIXES.some((suffix) => name.endsWith(suffix)));
    expect(left.length).toBeGreaterThan(0); // the first account's database is there, holding its two tasks
    // another account, with one task: joined into the same folder, it is that account the agent holds
    other = await replicas(['phone']);
    const phone = other.devices['phone']!;
    await seedNewAccount(phone.ctx);
    await phone.task({ title: 'Water the plants' });
    await other.settled();
    const asked = { dir, phrase: other.mnemonic, relay: other.relay.url, name: 'Studio agent' };
    expect(await joinAccount(asked, options(replicaTimeoutMs() / 2))).toMatchObject({ caughtUp: true });
    agent = await openReplica({ ...asked, logger: quiet, clock: fixedClock(), isolated: true });
    expect(await agent.runner.read((ctx) => heldTaskCount(ctx), 'Count the tasks')).toBe(1);
  });

  it('[AGENT-36] says it is still catching up when it hasn’t by the time it stops waiting', async () => {
    const made = await account();
    sync = made.sync;
    const dir = testDir('agent-join');
    const unreachable = 'ws://127.0.0.1:9'; // nothing listens there: it can't catch up
    const joined = await joinAccount(
      { dir, phrase: sync.mnemonic, relay: unreachable, name: 'Studio agent' },
      options(0),
    );
    expect(joined).toEqual({
      caughtUp: false,
      lines: [
        'Joined the account. This installation is “Studio agent”.',
        'Still catching up with it: the service finishes that when it starts.',
      ],
    });
  });
});
