// The sync test harness (ADR 049, decision 4): Evolu replicas of one account, each its own device
// (`isolated`), syncing through a relay inside the test process. Tests make changes through core on
// each replica, and wait for `settled()` instead of sleeping.
import { expect } from 'vitest';
import { maintenance } from '../../packages/core/src/maintenance';
import { relayProblem } from '../../packages/core/src/relay';
import type { Clock } from '../../packages/core/src/clock';
import type { Schema } from '../../packages/core/src/query';
import {
  addMockProperties,
  coreOn,
  fixedClock,
  storedRows,
  testClock,
  type TestCore,
} from '../../packages/core/src/testing';
import { openTestEvolu } from '../../packages/storage/src/testing';
import type { OpenedEvolu } from '../../packages/storage/src/evolu/open';
import type { Row } from '../../packages/storage/src/adapter';
import { SCHEMA, STORAGE_FACTS, type ColumnType } from '../../packages/storage/src/schema';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import { replicaTimeoutMs } from '../../scripts/lib/load-limits';
import { startTestRelay, type TestRelay } from './relay';

/** How long `settled()` waits for the replicas to agree: under the test's timeout (`REPLICA_TEST_MS`, the `sync` project's), so a non-convergence names itself ("replicas didn't converge") rather than "Test timed out" (R-337, B-65). It returns as soon as they agree. */
const SETTLE_MS = replicaTimeoutMs() - 5_000;

export interface Replicas {
  /** One core per device, by the name given (also its device label). */
  devices: Record<string, TestCore>;
  relay: TestRelay;
  /** The account's recovery phrase, which a later device joins by (`join`, or another set of replicas' `mnemonic`). */
  mnemonic: string;
  /** Opens one more device of the account by its phrase, on an empty database, syncing as the others do: a device joining. */
  join: (name: string) => Promise<TestCore>;
  /**
   * Resolves once every replica holds the same rows in every table and the relay has been quiet for a
   * while, so no message is still on its way; fails after `timeoutMs`, or on any Evolu error.
   */
  settled: (timeoutMs?: number) => Promise<void>;
  /** Runs `edits` with the relay holding every message, so the changes made are concurrent; then settles. */
  concurrently: (edits: () => Promise<void>) => Promise<void>;
  /**
   * Every device's maintenance (its repairs, as after a sync) at once, then settles (R-100). `repairs`: a device's own way
   * to run them, by name, where its repairs run in a queue of its own (the agent's runner).
   */
  maintainAll: (repairs?: Readonly<Record<string, () => Promise<unknown>>>) => Promise<void>;
  /** Closes the device's connection: its changes stay on it, and nothing reaches it, until `online`. */
  offline: (name: string) => void;
  /** Opens the device's connection again, as the app does when sync resumes. */
  online: (name: string) => void;
  /** Writes a row on a device opened with a newer version's schema (`ReplicaOptions.newer`), as that version would. */
  newerWrite: (name: string, table: string, values: Row & { id: string }) => Promise<void>;
  close: () => Promise<void>;
}

const POLL_MS = 20;
/** How long the relay must have been silent before replicas count as settled (review F2). */
const QUIET_MS = 100;

/** A row's columns this version knows (a device with a newer schema holds more), but the owner's. */
const knownColumns = (table: (typeof SYNCED_TABLES)[number], row: Row): Row =>
  Object.fromEntries(
    Object.entries(row).filter(
      ([c]) =>
        !STORAGE_FACTS.columns.localOnly.includes(c) &&
        (c in SCHEMA[table] || ['id', 'isDeleted', ...STORAGE_FACTS.columns.managed].includes(c)),
    ),
  );

/** Every stored row of every table, as two devices that have synced must hold them, in the columns this version knows. */
async function snapshot(t: TestCore): Promise<string> {
  const tables = await Promise.all(SYNCED_TABLES.map(async (table) => [table, await storedRows(t, table)] as const));
  return JSON.stringify(tables.map(([table, rows]) => [table, rows.map((row) => knownColumns(table, row))]));
}

/** A device's clock on `day` in `zone`, its now moving a second at each read (as `testClock`'s), from 09:00 there (R-448). */
export function clockOn(day: string, zone = 'UTC'): Clock {
  let t = Date.parse(fixedClock(day, zone).now());
  return { ...fixedClock(day, zone), now: () => new Date((t += 1000)).toISOString() };
}

/** Each device's own clock, by name, where a test needs devices on different days or in different zones (R-448); the rest share one. */
export interface ReplicaOptions {
  clocks?: Readonly<Record<string, Clock>>;
  /**
   * A device's database in a file instead of in memory, by name: its folder, and the app name its file is named from,
   * so a copy of the folder opens as the same database (ADR 234: a backup restored onto another device).
   */
  files?: Readonly<Record<string, { dir: string; appName: string }>>;
  /** The account's phrase, for devices of an account an earlier set of replicas made; else the first device makes one. */
  mnemonic?: string;
  /** Devices that play a newer version, by name: the columns and tables its schema has beyond this one's. */
  newer?: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, ColumnType>>>>>>;
}

async function createReplicas(names: readonly string[], o: ReplicaOptions = {}): Promise<Replicas> {
  const relay = await startTestRelay();
  const problem = relayProblem(relay.url); // the address a device could have set ([SYNC-19], review F6)
  if (problem) throw new Error(`The test relay's address isn't one a device could set: ${problem}`);
  const clock = testClock();
  const devices: Record<string, TestCore> = {};
  const errors: string[] = [];
  let mnemonic = o.mnemonic;
  const opened: { dispose: () => Promise<void> }[] = [];
  const connections: Record<string, { connect: () => void; stop?: () => void }> = {};
  const newerWrites: Record<string, NonNullable<OpenedEvolu['newerWrite']>> = {};
  const open = async (name: string): Promise<TestCore> => {
    const file = o.files?.[name];
    const replica = await openTestEvolu(file?.appName ?? `sync-${name}`, {
      isolated: true,
      ...(file ? { dir: file.dir, memoryOnly: false } : {}),
      ...(mnemonic ? { mnemonic } : {}),
      ...(o.newer?.[name] ? { newerSchema: o.newer[name] } : {}),
      faults: {
        onFault: (f) => void (f && errors.push(`${name}: ${JSON.stringify(f.detail)}`)),
        onError: (e) => void errors.push(`${name}: ${JSON.stringify(e)}`),
      },
    });
    // As the app does once it has read the device's relay ([SYNC-15]), which relayProblem took.
    const connection: { connect: () => void; stop?: () => void } = {
      connect: () => void (connection.stop = replica.syncThrough(relay.url)),
    };
    connection.connect();
    connections[name] = connection;
    opened.push(replica);
    if (replica.newerWrite) newerWrites[name] = replica.newerWrite;
    mnemonic ??= replica.mnemonic;
    return (devices[name] = coreOn(replica.adapter, { device: name }, o.clocks?.[name] ?? clock));
  };
  for (const name of names) await open(name);

  /** A relay error fails the test that caused it: at its next `settled()`, else at teardown (review F1). */
  const throwRelayErrors = () => {
    const found = relay.takeErrors();
    if (found.length) throw new Error(`The relay reported: ${found.join('; ')}`);
  };
  const settled = async (timeoutMs = SETTLE_MS) => {
    const started = Date.now();
    const deadline = started + timeoutMs;
    for (;;) {
      if (errors.length) throw new Error(`Evolu reported: ${errors.join('; ')}`);
      throwRelayErrors();
      const all = await Promise.all(Object.values(devices).map(snapshot));
      // Equal rows aren't enough: a message still on its way could change them (review F2).
      // And never before a full quiet window since the call: a write a replica made but hasn't sent yet
      // is invisible to the relay (review F8); Evolu sends within milliseconds of a write.
      if (all.every((s) => s === all[0]) && relay.quiet(QUIET_MS) && Date.now() - started >= QUIET_MS) return;
      if (Date.now() > deadline) throw new Error(`replicas didn't converge within ${timeoutMs} ms`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  };

  return {
    devices,
    relay,
    mnemonic: mnemonic as string,
    join: open,
    settled,
    concurrently: async (edits) => {
      relay.hold();
      try {
        await edits();
      } finally {
        relay.release();
      }
      await settled();
    },
    maintainAll: async (repairs = {}) => {
      relay.hold();
      try {
        for (const [name, device] of Object.entries(devices)) await (repairs[name]?.() ?? maintenance(device.ctx));
      } finally {
        relay.release();
      }
      await settled();
    },
    offline: (name) => {
      const connection = connections[name];
      if (!connection?.stop) throw new Error(`${name} isn't online`);
      connection.stop();
      delete connection.stop;
    },
    online: (name) => {
      const connection = connections[name];
      if (!connection || connection.stop) throw new Error(`${name} isn't offline`);
      connection.connect();
    },
    newerWrite: (name, table, values) => {
      const write = newerWrites[name];
      if (!write) throw new Error(`${name} wasn't opened with a newer schema`);
      return write(table, values);
    },
    close: async () => {
      for (const replica of opened) await replica.dispose(); // R-118: each device's database and run
      await relay.close();
      throwRelayErrors();
    },
  };
}

/** One account on as many devices as names given, each named by its label. */
export const replicas = (names: readonly string[], o?: ReplicaOptions): Promise<Replicas> => createReplicas(names, o);

/** The usual pair (R-109): one account on two devices, `mac` (`mac-studio`) and `phone` (`iphone`). */
export type TwoReplicas = Replicas & { mac: TestCore; phone: TestCore };

/** What both devices of `sync` read, which must be the same on each: the value read. */
export async function readOnBoth<T>(sync: TwoReplicas, read: (t: TestCore) => Promise<T>): Promise<T> {
  const [onMac, onPhone] = [await read(sync.mac), await read(sync.phone)];
  expect(onPhone).toEqual(onMac);
  return onMac;
}

export async function twoReplicas(o: { macClock?: Clock; phoneClock?: Clock } = {}): Promise<TwoReplicas> {
  const sync = await createReplicas(['mac-studio', 'iphone'], {
    clocks: { ...(o.macClock ? { 'mac-studio': o.macClock } : {}), ...(o.phoneClock ? { iphone: o.phoneClock } : {}) },
  });
  return Object.assign(sync, { mac: sync.devices['mac-studio'] as TestCore, phone: sync.devices.iphone as TestCore });
}

/** The pair sharing the fixture's properties (made on the Mac) and "Plan trip", made there with `props`; settled (R-100). */
export async function twoWithTrip(
  props: (schema: Schema) => Record<string, unknown> = () => ({}),
): Promise<TwoReplicas & { task: string }> {
  const sync = await twoReplicas();
  await addMockProperties(sync.mac);
  const task = await sync.mac.task({ title: 'Plan trip', props: props(await sync.mac.schema()) });
  await sync.settled();
  return Object.assign(sync, { task });
}
