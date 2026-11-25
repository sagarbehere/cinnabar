import { expect, it } from 'vitest';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { undoable } from '../../packages/core/src/commands/undoable';
import { findCycles } from '../../packages/core/src/cycles';
import { listTrash } from '../../packages/core/src/trash';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import { CoreError } from '../../packages/core/src/context';
import type { ChangeSet, Tx } from '../../packages/core/src/tx';
import { commandContext, liveTasks, storedRows, type TestCore } from '../../packages/core/src/testing';
import { clockOn, replicas, type ReplicaOptions, type Replicas } from '../sync/harness';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// What the chaos tests share (ADR 156): a seeded generator, devices making steps as commands do and going offline
// and online at random, and the check that every device, all online and repaired, holds the same sound tree.

export const LONG = !!process.env.CHAOS_LONG;
/** Fixed seeds, so a failure repeats; the long run adds one new seed per run, printed in its name. */
export const SEEDS = LONG ? [...Array.from({ length: 12 }, (_, i) => i + 1), Date.now() % 1_000_000] : [1, 2];
const DEVICES = ['mac-studio', 'firefox', 'webkit'] as const;
/** Each device in its own zone, all on the fixture's day at 09:00 there (R-448, R-449): a time set on one is read and edited on another. */
const ZONES: Record<(typeof DEVICES)[number], string> = {
  'mac-studio': 'Europe/Berlin',
  firefox: 'Asia/Kolkata',
  webkit: 'America/New_York',
};
/** Fresh clocks for each run, so one run's reads never carry the next past its day. */
const zonedDevices = (): ReplicaOptions => ({
  clocks: Object.fromEntries(DEVICES.map((n) => [n, clockOn(FIXTURE_TODAY, ZONES[n])])),
});
/** The chaos tests' replicas: `DEVICES`, each in its own zone. */
export type { Replicas };
export const openReplicas = (): Promise<Replicas> => replicas(DEVICES, zonedDevices());
/** The chance in a round that a device goes offline, or comes back online. */
const TOGGLE = 0.15;
/** At most this long between rounds, so some messages arrive mid-way and some wait (ms). */
const MAX_PAUSE_MS = 15;
/** How long the replicas may take to converge once every device is online: a bound on a hang, stretched by the full run (ADR 217). */
const SETTLE_MS = scaledTimeout(30_000);

/** mulberry32: a small seeded generator, so a seed repeats the same choices. */
export function generator(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { next, below, pick: <T>(items: readonly T[]): T | undefined => items[below(items.length)] };
}
export type Random = ReturnType<typeof generator>;

const pad = (n: number) => String(n).padStart(2, '0');
/** A time of day on the quarter hour, as a person would set one. */
export const randomTime = (r: Random): string => `${pad(r.below(24))}:${pad(15 * r.below(4))}`;

export interface Device {
  name: string;
  core: TestCore;
  undo: UndoStack;
  online: boolean;
}

/** The devices of `sync`, all online, each with an undo stack of its own. */
export const devicesOf = (sync: Replicas): Device[] =>
  DEVICES.map((name) => ({ name, core: sync.devices[name]!, undo: new UndoStack(), online: true }));

/** As `undoable` runs a command's transaction (R-197): the same function, its notification unheard; `label` may read the step's changes. */
export const step = (
  d: Device,
  label: string | ((set: ChangeSet) => string),
  write: (tx: Tx) => Promise<unknown>,
): Promise<void> =>
  undoable(
    { ...commandContext(d.core, { undo: d.undo }).ctx, notify: () => undefined },
    label,
    async (tx) => void (await write(tx)),
  );

/** `rounds` rounds in which each device may go offline or online, then makes one `edit`, with a short pause between rounds; then all online. */
export async function rounds(
  sync: Replicas,
  devices: Device[],
  r: Random,
  count: number,
  edit: (d: Device) => Promise<void>,
): Promise<void> {
  for (let round = 0; round < count; round++) {
    for (const d of devices) {
      if (r.next() < TOGGLE) {
        (d.online ? sync.offline : sync.online)(d.name);
        d.online = !d.online;
      }
      await edit(d);
    }
    await new Promise((resolve) => setTimeout(resolve, r.below(MAX_PAUSE_MS)));
  }
  for (const d of devices.filter((x) => !x.online)) sync.online(d.name);
}

/** Every stored row of every synced table (the catalogue's, R-198), as one text: what a write would change. */
async function rowsText(t: TestCore): Promise<string> {
  return JSON.stringify(await Promise.all(SYNCED_TABLES.map((table) => storedRows(t, table))));
}

/** `settled()` already holds every device to the same rows in every table; this adds what one device's rows must be. */
export async function checkConverged(sync: Replicas, devices: Device[]): Promise<void> {
  await sync.settled(SETTLE_MS);
  await sync.maintainAll(); // each repairs on its own (cycles, orphans, lifecycle mixes), then they sync
  const repaired = await Promise.all(devices.map((d) => rowsText(d.core)));
  await sync.maintainAll();
  for (const [i, d] of devices.entries())
    expect(await rowsText(d.core), `a second repair wrote something on ${d.name} (§4 rule 4)`).toBe(repaired[i]);
  // ADR 169: every task not deleted for good, live or in the Trash; one deleted for good is read by nothing
  const tasks = (await storedRows(devices[0]!.core, 'task')).filter((t) => lifecycleOf(t) !== 'gone');
  expect(findCycles(new Map(tasks.map((t) => [t.id as string, t.parent_id as string | null])))).toEqual([]);
  const live = await liveTasks(devices[0]!.core);
  const liveIds = new Set(live.map((t) => t.id));
  const underDeleted = live.filter((t) => typeof t.parent_id === 'string' && !liveIds.has(t.parent_id));
  expect(underDeleted, 'a live task under a deleted parent ([TREE-18])').toEqual([]);
  for (const d of devices.slice(1)) expect(await liveTasks(d.core), `${d.name} reads differently`).toEqual(live);
}

/** How often each kind of edit ran, and how often it was refused. */
export type Tally = Record<string, { ran: number; refused: number }>;

/** Runs the edit `name`; a refusal (`CoreError`: a move into its own branch, a row gone meanwhile) is an answer, counted. */
export async function tallied(tally: Tally, name: string, edit: () => Promise<void>): Promise<void> {
  const kind = (tally[name] ??= { ran: 0, refused: 0 });
  kind.ran++;
  try {
    await edit();
  } catch (e) {
    if (!(e instanceof CoreError)) throw e;
    kind.refused++;
  }
}

/** R-198: a kind run this often that never once succeeded refuses what it should take (undo aside: it may have nothing to undo). */
const MIN_RUNS = 3;
const neverSucceeded = (tally: Tally) =>
  Object.entries(tally)
    .filter(([name, k]) => name !== 'undo' && k.ran >= MIN_RUNS && k.refused === k.ran)
    .map(([name, k]) => `${name} (${k.ran}×)`);

/** Every seed's tally summed: a rare kind (weight 1) can run under `MIN_RUNS` times in one seed (review F1 of 8ff3b40). */
export function seedTotals() {
  const total: Tally = {};
  /** How many seeds' runs reached their end: the sum means something only when all did (not under `-t`, nor after a failure). */
  let done = 0;
  return {
    /** Adds a seed's tally, and checks that no kind it ran often was refused every time. */
    add(from: Tally) {
      expect(neverSucceeded(from), 'kinds of edit refused every time they ran').toEqual([]);
      for (const [name, k] of Object.entries(from)) {
        const sum = (total[name] ??= { ran: 0, refused: 0 });
        sum.ran += k.ran;
        sum.refused += k.refused;
      }
      done++;
    },
    /** The test over every seed (skipped unless every seed ran to its end); `kinds`, every kind of edit the test may choose. */
    itRanEveryKind(kinds: readonly string[]) {
      it('over every seed, each kind of edit ran, and none was refused every time it ran', (ctx) => {
        if (done !== SEEDS.length) return ctx.skip(`only ${done} of ${SEEDS.length} seeds ran to their end`);
        expect(
          kinds.filter((k) => !total[k]),
          'kinds of edit that never ran',
        ).toEqual([]);
        expect(neverSucceeded(total), 'kinds of edit refused every time they ran, over every seed').toEqual([]);
      });
    },
  };
}

/** The edit that undoes this device's last step, if it has one. */
export const undoLast = async (d: Device): Promise<void> =>
  void (d.undo.canUndo ? await d.undo.undo(d.core.ctx) : undefined);
/** A branch in this device's Trash, picked at random: its top's id. */
export const trashed = async (d: Device, r: Random): Promise<string | undefined> =>
  r.pick(await listTrash(d.core.ctx))?.id;
