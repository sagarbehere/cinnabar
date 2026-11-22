// A large, seeded dataset for the performance budget ([UI-36], [UI-37]) and `?seed=large`: by default
// 10,000 tasks, depth 8, a timed due date on some, built through core like the fixture (ADR 050). Deterministic: the same
// options give the same rows.
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { createSeeder, type Seeded, type SeedTask } from './build';

/** Deterministic pseudo-random numbers (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAGS = [
  'work',
  'home',
  'calls',
  'admin',
  'vps',
  'sync',
  'errand',
  'reading',
  'someday',
  'health',
  'money',
  'garden',
];
/** The first tasks are top level; later ones attach below an earlier task with room. */
const ROOTS = 60;

export interface LargeOptions {
  tasks?: number;
  maxDepth?: number;
  seed?: number;
}

type Random = () => number;
const pickFrom =
  (random: Random) =>
  <T>(xs: readonly T[]) =>
    xs[Math.floor(random() * xs.length)] as T;

/** An earlier task with room below it, or null (top level): the first tasks are all top level. */
function pickParent(random: Random, i: number, depthOf: readonly number[], maxDepth: number): number | null {
  if (i < ROOTS) return null;
  for (let tries = 0; tries < 8; tries++) {
    const candidate = Math.floor(random() * i);
    if ((depthOf[candidate] ?? 0) < maxDepth - 1) return candidate;
  }
  return null;
}

/** Property values by label: a priority, an estimate, an energy and a context, each on some tasks. */
function randomProps(random: Random): Record<string, unknown> {
  const pick = pickFrom(random);
  const props: Record<string, unknown> = {};
  if (random() < 0.4) props.priority = pick(['P1', 'P2', 'P3', 'P4']);
  if (random() < 0.5) props.estimate = pick([15, 30, 45, 60, 90, 120]);
  if (random() < 0.3) props.energy = pick(['high', 'medium', 'low']);
  if (random() < 0.2) props.context = [pick(['Laptop', 'Phone', 'Errand'])];
  return props;
}

/**
 * [UI-100] The times a timed due date takes: half at the minute the tick's measurement turns red (`LARGE_DUE_MINUTE`), the
 * earliest, so Today's "At a set time" section ([VIEW-20], earliest first) draws them first, in view.
 */
const DUE_TIMES = ['09:30', '09:30', '09:30', '18:30', '12:15', '17:45'];
/** [UI-100] The instant (the seed's zone, UTC) of the large dataset's most common due time today: at the minute after it, its chips turn red. */
export const LARGE_DUE_MINUTE = `${FIXTURE_TODAY}T09:30:00.000Z`;

/**
 * [UI-100] A due date with a time on some tasks: 3 % due today, 3 % on their do date (or today); with their subtasks, which
 * inherit it, about a fifth of the tasks are due today at a set time. From a random sequence of its own, so every other value is the one the dataset gave before times (the perf numbers stay comparable).
 */
function randomDue(random: Random, doDate: string | undefined): Pick<SeedTask, 'due' | 'dueTime'> {
  const draw = random();
  const time = DUE_TIMES[Math.floor(random() * DUE_TIMES.length)] as string;
  if (draw < 0.03) return { due: FIXTURE_TODAY, dueTime: time };
  if (draw < 0.06) return { due: doDate ?? FIXTURE_TODAY, dueTime: time };
  return {};
}

/** Task `i`: done or open, a do date within a month of today on most, a deadline on some, tags. */
function randomTask(random: Random, i: number, parent: number | null): SeedTask {
  const pick = pickFrom(random);
  const done = random() >= 0.7;
  const doOffset = random() < 0.6 ? Math.floor(random() * 60) - 30 : null;
  const doDate = doOffset === null ? undefined : addDays(FIXTURE_TODAY, doOffset);
  const deadline = random() < 0.1 ? doDate : undefined;
  const tags = [
    ...new Set(Array.from({ length: random() < 0.3 ? 1 + Math.floor(random() * 2) : 0 }, () => pick(TAGS))),
  ];
  return {
    name: `t${i}`,
    title: `Task ${i}`,
    ...(parent === null ? {} : { parent: `t${parent}` }),
    ...(doDate ? { do: doDate } : {}),
    ...(deadline ? { deadline } : {}),
    tags,
    props: randomProps(random),
    ...(done ? { completedAt: '2026-09-20T10:00:00.000Z' } : {}),
  };
}

/** Writes the large dataset into an empty database, through core. */
export async function seedLarge(storage: StorageAdapter, o: LargeOptions = {}): Promise<Seeded & { deepest: number }> {
  const { tasks = 10_000, maxDepth = 8, seed = 42 } = o;
  const random = rng(seed);
  const dueRandom = rng(seed + 1);
  const seeder = createSeeder(storage, 'large');
  await seeder.properties();
  const depthOf: number[] = [];
  for (let i = 0; i < tasks; i++) {
    const parent = pickParent(random, i, depthOf, maxDepth);
    depthOf.push(parent === null ? 0 : (depthOf[parent] ?? 0) + 1);
    const task = randomTask(random, i, parent);
    await seeder.task({ ...task, ...randomDue(dueRandom, task.do) });
  }
  return { idOf: seeder.idOf, nameOf: seeder.nameOf, deepest: Math.max(0, ...depthOf) };
}
