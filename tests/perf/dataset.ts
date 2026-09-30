// A large, seeded dataset for the performance budget ([UI-36], [UI-37]): 10,000 tasks, depth 8.
import type { MutationOp, StorageAdapter } from '../../packages/storage/src/adapter';
import { generateNKeysBetween } from 'fractional-indexing';
import { FIXTURE_PROPERTIES, optionId } from '../fixtures/dataset';

// Real fractional-indexing keys, so tasks can be inserted between generated ones.
const ORDER_KEYS = generateNKeysBetween(null, null, 20_000);
const orderKey = (i: number) => ORDER_KEYS[i] as string;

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

const TAGS = ['work', 'home', 'calls', 'admin', 'vps', 'sync', 'errand', 'reading', 'someday', 'health', 'money', 'garden'];

export async function loadLargeDataset(
  storage: StorageAdapter,
  { tasks = 10_000, maxDepth = 8, seed = 42, mapId = (id: string) => id }: { tasks?: number; maxDepth?: number; seed?: number; mapId?: (id: string) => string } = {},
): Promise<{ deepest: number }> {
  const random = rng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)] as T;
  const ops: MutationOp[] = FIXTURE_PROPERTIES.map((p, i) => ({
    type: 'insert', table: 'property_def',
    values: {
      isDeleted: 0, id: mapId(p.id), key: p.key, name: p.name, type: p.type, default_value: null, show_as_chip: p.showAsChip ? 1 : 0, order_key: orderKey(i),
      options: JSON.stringify((p.options ?? []).map((label) => ({ id: optionId(p.key, label), label }))),
    },
  }));
  const depthOf: number[] = [];
  const ids: string[] = [];
  let deepest = 0;
  for (let i = 0; i < tasks; i++) {
    const id = mapId(`t${i}`);
    // Roots first, then attach to a random earlier task that still has room below it.
    let parent: number | null = null;
    if (i >= 60) {
      for (let tries = 0; tries < 8 && parent === null; tries++) {
        const candidate = Math.floor(random() * i);
        if ((depthOf[candidate] ?? 0) < maxDepth - 1) parent = candidate;
      }
    }
    const depth = parent === null ? 0 : (depthOf[parent] ?? 0) + 1;
    depthOf.push(depth);
    ids.push(id);
    deepest = Math.max(deepest, depth);
    const r = random();
    const status = r < 0.7 ? 'open' : 'done';
    const doOffset = random() < 0.6 ? Math.floor(random() * 60) - 30 : null;
    const doDate = doOffset === null ? null : new Date(Date.UTC(2026, 8, 27 + doOffset)).toISOString().slice(0, 10);
    ops.push({
      type: 'insert', table: 'task',
      values: {
        isDeleted: 0, id, title: `Task ${i}`, parent_id: parent === null ? null : (ids[parent] as string), order_key: orderKey(i),
        status, notes: null, completed_at: status === 'open' ? null : '2026-09-20T10:00:00.000Z', do_date: doDate, do_time: null,
        due_date: null, deadline: random() < 0.1 ? doDate : null, recurrence: null, created_by: 'mac-studio', updated_by: 'mac-studio',
      },
    });
    const tagCount = random() < 0.3 ? 1 + Math.floor(random() * 2) : 0;
    for (const tag of new Set(Array.from({ length: tagCount }, () => pick(TAGS)))) {
      ops.push({ type: 'insert', table: 'task_tag', values: { isDeleted: 0, id: storage.idFromString(`task_tag:${id}:${tag}`), task_id: id, tag } });
    }
    const props: [string, unknown][] = [];
    if (random() < 0.4) props.push(['prop-priority', optionId('priority', pick(['P1', 'P2', 'P3', 'P4']))]);
    if (random() < 0.5) props.push(['prop-estimate', pick([15, 30, 45, 60, 90, 120])]);
    if (random() < 0.3) props.push(['prop-energy', optionId('energy', pick(['high', 'medium', 'low']))]);
    if (random() < 0.2) props.push(['prop-context', [optionId('context', pick(['Laptop', 'Phone', 'Errand']))]]);
    for (const [propertyId, value] of props) {
      ops.push({
        type: 'insert', table: 'task_prop',
        values: { isDeleted: 0, id: storage.idFromString(`task_prop:${id}:${mapId(propertyId)}`), task_id: id, property_id: mapId(propertyId), value: JSON.stringify(value), orphaned: null },
      });
    }
  }
  await storage.mutate(ops);
  return { deepest };
}
