// The machinery the seed datasets share (ADR 050): a context whose ids come from a fixed sequence and
// whose clock the seed sets, and one transaction per write, through core's own Tx functions, so the
// data is what the app itself would have written.
import { FIXTURE_PROPERTIES, FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { zonedClock } from '../clock';
import type { CoreContext } from '../context';
import { createContext } from '../wiring';
import { seedRowId } from '../ids';
import { findPropertyByKey, loadSchema, type Schema } from '../query';
import { createProperty } from '../operations/properties';
import { inTx } from '../tx';
import { completeTaskTx, createTaskTx, type NewTask } from '../tasks';
import { deleteTaskTx } from '../trash';

/** A task of a seed dataset: readable names, and property values by option label. */
export interface SeedTask {
  name: string;
  title: string;
  parent?: string;
  /** Completed at this instant. */
  completedAt?: string;
  do?: string;
  due?: string;
  /** The due date's time (`HH:MM`), fixed in the seed's zone (UTC). */
  dueTime?: string;
  deadline?: string;
  tags?: readonly string[];
  /** Values by property key; select and multi-select values by option label. */
  props?: Readonly<Record<string, unknown>>;
  /** The device that made it (default `mac-studio`). */
  by?: string;
  /** Moved to the Trash after it was made. */
  deleted?: boolean;
  inbox?: boolean;
  someday?: boolean;
}

/** What a seeding returns: the readable names and the ids they were given. */
export interface Seeded {
  idOf: (name: string) => string;
  nameOf: (id: string) => string | undefined;
}

export interface Seeder extends Seeded {
  /** Creates the fixture's properties (Priority, Energy, Estimate, Context, Waiting on). */
  properties: () => Promise<void>;
  /** Creates one task, then completes or deletes it if it says so. */
  task: (t: SeedTask) => Promise<string>;
}

/**
 * Whether the database holds any task row at all, purged ones included: a dev seed fills only an empty one (ADR 050),
 * since its ids are fixed and would land on rows a purge left. Not `heldTaskCount` ([UI-23]), which counts what joining replaces.
 */
export async function hasTasks(storage: StorageAdapter): Promise<boolean> {
  const [row] = await storage.query<{ n: number }>({ sql: 'SELECT count(*) AS n FROM task', params: [] });
  return Number(row?.n ?? 0) > 0;
}

/** Tasks are made a second apart from here: before every completion and deletion in the datasets. */
const SEED_START = Date.UTC(2026, 8, 1, 9, 0, 0);

/**
 * The device the sample datasets say made their tasks, and the device a test core signs with: part of the
 * sample data, never this device's label ([DATA-09]; R-103).
 */
// arch-exception(literal-device-label): a label inside the fixture's data, like its titles; the app signs with deviceLabel
export const FIXTURE_DEVICE = 'mac-studio';

/** The sample data's properties (`FIXTURE_PROPERTIES`), made through core on `ctx`: the seed's step, and the test cores' (R-103). */
export async function createFixtureProperties(ctx: CoreContext): Promise<void> {
  for (const p of FIXTURE_PROPERTIES) {
    const s = await loadSchema(ctx);
    await inTx(
      ctx,
      async (tx) =>
        void (await createProperty(tx, ctx, s, { ...p, options: (p.options ?? []).map((label) => ({ label })) })),
    );
  }
}

/** A dataset's value of property `key` as stored: a choice's option by its id, found by its label. */
function seedValue(dataset: string, s: Schema, key: string, v: unknown): unknown {
  const p = findPropertyByKey(s, key, { flagged: false });
  if (!p) throw new Error(`seed ${dataset}: no property “${key}”`);
  const option = (label: unknown) => {
    const found = p.options.find((o) => o.label === label);
    if (!found) throw new Error(`seed ${dataset}: no option “${String(label)}” for ${key}`);
    return found.id;
  };
  return p.type === 'select' ? option(v) : p.type === 'multi_select' ? (v as unknown[]).map(option) : v;
}

export function createSeeder(storage: StorageAdapter, dataset: string): Seeder {
  let n = 0;
  let at = SEED_START;
  // arch-exception(clock-new-date): this is a Clock (the seed's settable one), so it is where instants are made; `at` is a fixed counter, never the wall time
  const clock = { ...zonedClock('UTC', () => new Date(at).toISOString()), today: () => FIXTURE_TODAY };
  const base = createContext({
    storage,
    device: FIXTURE_DEVICE,
    clock,
    ids: () => seedRowId(storage, dataset, n++),
    logger: { warn: () => {} },
  });
  const byName = new Map<string, string>();
  const byId = new Map<string, string>();
  let schema: Schema | null = null;

  const idOf = (name: string) => {
    const id = byName.get(name);
    if (id === undefined) throw new Error(`seed ${dataset}: no task “${name}” yet`);
    return id;
  };

  return {
    idOf,
    nameOf: (id) => byId.get(id),
    properties: async () => {
      await createFixtureProperties(base);
      schema = await loadSchema(base);
    },
    task: async (t) => {
      at += 1000; // each task a distinct creation time, so newest-first orders are stable
      const ctx: CoreContext = { ...base, device: t.by ?? FIXTURE_DEVICE };
      const s = schema ?? (schema = await loadSchema(base));
      const input: NewTask = {
        title: t.title,
        parentId: t.parent ? idOf(t.parent) : null,
        do_date: t.do ?? null,
        due_date: t.due ?? null,
        ...(t.dueTime ? { due_time: t.dueTime } : {}),
        deadline: t.deadline ?? null,
        tags: t.tags ?? [],
        props: Object.fromEntries(Object.entries(t.props ?? {}).map(([k, v]) => [k, seedValue(dataset, s, k, v)])),
        ...(t.inbox ? { inbox: true } : {}),
        ...(t.someday ? { someday: true } : {}),
      };
      let id = '';
      await inTx(ctx, async (tx) => void (id = await createTaskTx(tx, ctx, s, input)));
      byName.set(t.name, id);
      byId.set(id, t.name);
      if (t.completedAt) {
        const made = at;
        // arch-exception(clock-zone): `at` is the seed's settable Clock (above), so a fixture instant is read into it here
        at = Date.parse(t.completedAt);
        await inTx(ctx, (tx) => completeTaskTx(tx, ctx, id));
        at = made;
      }
      if (t.deleted) await inTx(ctx, (tx) => deleteTaskTx(tx, ctx, id));
      return id;
    },
  };
}
