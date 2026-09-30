// The canonical sample dataset used by tests and the executable docs examples. It mirrors the
// Paper mocks (docs/design/). Today is Sunday 27 September 2026; the week starts Monday.
// Ids are readable so expected results stay legible in tests and docs.
import type { MutationOp, Row, StorageAdapter } from '../../packages/storage/src/adapter';
import { generateNKeysBetween } from 'fractional-indexing';

export const FIXTURE_TODAY = '2026-09-27';

interface FixtureProperty {
  id: string;
  key: string;
  name: string;
  type: string;
  options?: string[];
  showAsChip?: boolean;
}

export const FIXTURE_PROPERTIES: FixtureProperty[] = [
  { id: 'prop-priority', key: 'priority', name: 'Priority', type: 'select', options: ['P1', 'P2', 'P3', 'P4'], showAsChip: true },
  { id: 'prop-energy', key: 'energy', name: 'Energy', type: 'select', options: ['high', 'medium', 'low'] },
  { id: 'prop-estimate', key: 'estimate', name: 'Estimate', type: 'duration', showAsChip: true },
  { id: 'prop-context', key: 'context', name: 'Context', type: 'multi_select', options: ['Laptop', 'Phone', 'Errand'] },
  { id: 'prop-waiting', key: 'waiting_on', name: 'Waiting on', type: 'text' },
];

/** Option ids are `opt-<key>-<label>`, e.g. `opt-priority-P1`. */
export const optionId = (key: string, label: string) => `opt-${key}-${label}`;

interface FixtureTask {
  id: string;
  title: string;
  parent?: string;
  status?: 'open' | 'done';
  do?: string;
  due?: string;
  deadline?: string;
  tags?: string[];
  props?: Record<string, unknown>;
  by?: string;
  deleted?: boolean;
  completedAt?: string;
  /** In the Inbox ([DATA-28]). */
  inbox?: boolean;
  /** Parked ([DATA-30]). */
  someday?: boolean;
}

const P = (label: string) => optionId('priority', label);
const E = (label: string) => optionId('energy', label);
const C = (...labels: string[]) => labels.map((l) => optionId('context', l));

export const FIXTURE_TASKS: FixtureTask[] = [
  { id: 'todo-app', title: 'Todo app' },
  { id: 'evolu-spike', title: 'Evolu spike', parent: 'todo-app', do: '2026-09-27', deadline: '2026-10-03', props: { priority: P('P1') } },
  { id: 'vue-wrapper', title: 'Vue composable wrapper', parent: 'evolu-spike', status: 'done', do: '2026-09-27', completedAt: '2026-09-26T16:00:00.000Z' },
  { id: 'raw-sql', title: 'Raw SQL WHERE through Kysely', parent: 'evolu-spike', do: '2026-09-27', tags: ['sync', 'spike'], props: { priority: P('P1'), estimate: 60, energy: E('high'), context: C('Laptop') } },
  { id: 'ios-test', title: 'iOS persistence test', parent: 'evolu-spike', do: '2026-09-27', props: { estimate: 120 } },
  { id: 'force-quit', title: 'Force-quit and reopen', parent: 'ios-test', do: '2026-09-27', props: { estimate: 15 } },
  { id: 'storage-pressure', title: 'Simulate storage pressure', parent: 'ios-test', do: '2026-09-27', props: { estimate: 45 } },
  { id: 'relay', title: 'Relay on sync host with Access bypass', parent: 'evolu-spike', do: '2026-09-27', tags: ['vps'], props: { estimate: 60 } },
  { id: 'headless', title: 'Headless Node client on VPS', parent: 'evolu-spike', do: '2026-09-27', tags: ['vps'], props: { priority: P('P2'), estimate: 120 } },
  { id: 'home', title: 'Home' },
  { id: 'electrician', title: 'Call electrician about the inverter', parent: 'home', do: '2026-09-27', tags: ['calls'], props: { estimate: 15, energy: E('high'), context: C('Phone') } },
  { id: 'car-insurance', title: 'Renew car insurance', parent: 'home', do: '2026-09-27', deadline: '2026-09-29', props: { priority: P('P1') } },
  { id: 'water-purifier', title: 'Service the water purifier', parent: 'home', do: '2026-09-30', props: { priority: P('P2') } },
  { id: 'gym', title: 'Renew gym membership', parent: 'home', status: 'done', completedAt: '2026-09-20T08:00:00.000Z' },
  { id: 'finances', title: 'Finances' },
  { id: 'property-tax', title: 'Pay property tax', parent: 'finances', do: '2026-09-27', due: '2026-09-30', tags: ['admin'] },
  { id: 'invoice', title: 'Send invoice', parent: 'finances', do: '2026-09-24', props: { priority: P('P1'), estimate: 30, context: C('Laptop') } },
  { id: 'receipts', title: 'File receipts', parent: 'finances', props: { waiting_on: 'Accountant', context: C('Laptop', 'Errand') } },
  { id: 'printer-paper', title: 'Buy printer paper', inbox: true },
  { id: 'standing-desk', title: 'Look into standing desks', by: 'hermes', inbox: true },
  { id: 'learn-rust', title: 'Learn Rust properly', someday: true },
  { id: 'photo-library', title: 'Clean up photo library', tags: ['home'], props: { energy: E('low') } },
  { id: 'tax-return', title: 'Prepare tax return', do: '2026-10-05', deadline: '2026-10-15', tags: ['admin'], props: { priority: P('P3') } },
  { id: 'dentist', title: 'Book dentist', status: 'done', do: '2026-09-25', completedAt: '2026-09-25T11:00:00.000Z', by: 'hermes' },
  { id: 'old-idea', title: 'Old idea', deleted: true },
];

// Real fractional-indexing keys, so tasks can be inserted between fixture tasks ([CMD-22]).
const ORDER_KEYS = generateNKeysBetween(null, null, 200);
const orderKey = (i: number) => ORDER_KEYS[i] as string;

/**
 * Writes the fixture through the adapter. `idFromString` gives the same row ids core uses.
 * `mapId` turns the readable ids into the adapter's id format where it requires one (Evolu).
 */
export async function loadFixture(storage: StorageAdapter, mapId: (id: string) => string = (id) => id): Promise<void> {
  const ops: MutationOp[] = [];
  FIXTURE_PROPERTIES.forEach((p, i) => {
    ops.push({
      type: 'insert', table: 'property_def',
      values: {
        isDeleted: 0, id: mapId(p.id), key: p.key, name: p.name, type: p.type, default_value: null, show_as_chip: p.showAsChip ? 1 : 0, order_key: orderKey(i),
        options: JSON.stringify((p.options ?? []).map((label) => ({ id: optionId(p.key, label), label }))),
      },
    });
  });
  FIXTURE_TASKS.forEach((t, i) => {
    const values: Row = {
      id: mapId(t.id), title: t.title, parent_id: t.parent ? mapId(t.parent) : null, order_key: orderKey(i), status: t.status ?? 'open', notes: null,
      completed_at: t.completedAt ?? null, do_date: t.do ?? null, do_time: null, due_date: t.due ?? null, deadline: t.deadline ?? null,
      recurrence: null, created_by: t.by ?? 'mac-studio', updated_by: t.by ?? 'mac-studio', isDeleted: t.deleted ? 1 : 0, inbox: t.inbox ? 1 : null, someday: t.someday ? 1 : null,
    };
    ops.push({ type: 'insert', table: 'task', values });
    for (const tag of t.tags ?? []) {
      ops.push({ type: 'insert', table: 'task_tag', values: { isDeleted: 0, id: storage.idFromString(`task_tag:${mapId(t.id)}:${tag}`), task_id: mapId(t.id), tag } });
    }
    for (const [key, value] of Object.entries(t.props ?? {})) {
      const p = FIXTURE_PROPERTIES.find((x) => x.key === key)!;
      ops.push({
        type: 'insert', table: 'task_prop',
        values: {
          isDeleted: 0, id: storage.idFromString(`task_prop:${mapId(t.id)}:${mapId(p.id)}`), task_id: mapId(t.id), property_id: mapId(p.id),
          value: JSON.stringify(value), orphaned: null,
        },
      });
    }
  });
  await storage.mutate(ops);
}
