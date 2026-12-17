import type { PropId } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../commands/defaults';
import { exportData } from '../export';
import { taskPropId } from '../ids';
import { maintenance, repairToast } from '../maintenance';
import { createProperty } from '../operations/properties';
import { loadSchema, queryTasks } from '../query';
import { commandContext, createTestCore, storedRows, type TestCore, writtenElsewhere, runOp } from '../testing';
import { keyRepairText, suffixedKey } from './keys';
import { oneLineName } from '../one-line';

// [DATA-39] Two properties with one key, as sync or a merge import leaves them (Q29, ADR 087 decision 2).

/** A property made here, then given `key` as another device's sync would: no check runs. */
let made = 0;
async function twin(t: TestCore, key: string, type: 'text' | 'number', name: string): Promise<PropId> {
  const id = await runOp(t, createProperty, { key: `made_${made++}`, name, type });
  await writtenElsewhere(t, 'property_def', id, { key });
  return id;
}

/** A task's stored value for a property, as sync writes it. */
const setValue = (t: TestCore, task: string, property: PropId, value: unknown) =>
  writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, task, property), {
    task_id: task,
    property_id: property,
    value: JSON.stringify(value),
    isDeleted: 0,
  });

const live = async (t: TestCore) =>
  (await storedRows(t, 'property_def'))
    .filter((r) => r.isDeleted !== 1)
    .map((r) => ({ id: r.id, key: r.key, name: r.name }));

describe('two properties with one key (Q29)', () => {
  it('[DATA-39] the lowest id keeps the key; the other gets <key>_2 and “(2)”, with every value kept', async () => {
    const t = createTestCore();
    const [x, y] = [await twin(t, 'priority', 'text', 'Priority'), await twin(t, 'priority', 'number', 'Priority')];
    const [low, high] = [x, y].sort();
    const task = await t.task({ title: 'Plan trip' });
    const valueOf: Record<string, unknown> = { [x]: 'high', [y]: 3 }; // each twin's value of its own type
    await setValue(t, task, x, valueOf[x]);
    await setValue(t, task, y, valueOf[y]);

    const report = await maintenance(t.ctx);
    expect(report.keys).toEqual([
      {
        key: 'priority',
        keptId: expect.any(String),
        kept: 'Priority',
        renamed: [{ id: high, key: 'priority_2', name: 'Priority (2)' }],
      },
    ]);
    expect(repairToast(report)).toBe('Two devices each made a property “priority”. One is now “priority_2”.');
    const rows = await storedRows(t, 'property_def');
    expect(rows.find((r) => r.id === low)).toMatchObject({ key: 'priority', name: 'Priority' });
    expect(rows.find((r) => r.id === high)).toMatchObject({ key: 'priority_2', name: 'Priority (2)' });
    const [row] = await queryTasks(t.ctx, await loadSchema(t.ctx), { ids: [task] });
    expect([row!.priority, row!.priority_2]).toEqual([valueOf[low!], valueOf[high!]]);
    expect((await maintenance(t.ctx)).keys).toEqual([]); // nothing left to repair
  });

  it('[DATA-39] three twins, and a suffix already taken: each gets the smallest free one, in id order', async () => {
    const t = createTestCore();
    const ids = [
      await twin(t, 'energy', 'text', 'Energy'),
      await twin(t, 'energy', 'text', 'Energy'),
      await twin(t, 'energy', 'text', 'Energy'),
    ].sort();
    const taken = await twin(t, 'energy_2', 'text', 'Energy 2');
    const report = await maintenance(t.ctx);
    expect(report.keys).toEqual([
      {
        key: 'energy',
        keptId: expect.any(String),
        kept: 'Energy',
        renamed: [
          { id: ids[1], key: 'energy_3', name: 'Energy (3)' },
          { id: ids[2], key: 'energy_4', name: 'Energy (4)' },
        ],
      },
    ]);
    expect((await live(t)).find((p) => p.id === taken)!.key).toBe('energy_2');
    expect(repairToast(report)).toBe(
      '3 devices each made a property “energy”. The others are now “energy_3” and “energy_4”.',
    );
  });

  it('[DATA-39] before the repair, the schema shows the key once, from the lowest id, and inherited values come only from it', async () => {
    const t = createTestCore();
    const [low, high] = [
      await twin(t, 'context', 'text', 'Context'),
      await twin(t, 'context', 'text', 'Context'),
    ].sort();
    await writtenElsewhere(t, [
      { table: 'property_def', id: low!, values: { inherited: 1 } },
      { table: 'property_def', id: high!, values: { inherited: 1 } },
    ]);
    const parent = await t.task({ title: 'Home' });
    const child = await t.task({ title: 'Fix the gutter', parentId: parent });
    await setValue(t, parent, high!, 'garden');
    const schema = await loadSchema(t.ctx);
    expect(schema.properties.filter((p) => p.key === 'context').map((p) => p.id)).toEqual([low]);
    const [row] = await queryTasks(t.ctx, schema, { ids: [child] });
    expect(row!.context).toBeNull(); // the hidden twin's value doesn't leak into the owner's column
  });

  it('[DATA-39] a merge import that brings a property whose key is already used here: renamed the same way, in the import’s own step, so nothing is left to repair', async () => {
    const make = async (t: TestCore, type: 'text' | 'number') =>
      runOp(t, createProperty, { key: 'priority', name: 'Priority', type });
    const source = createTestCore();
    await make(source, 'text');
    const target = createTestCore();
    await make(target, 'number');
    const file = await exportData(source.ctx);
    await createDefaultRegistry().run('data.import', commandContext(target).ctx, {
      text: JSON.stringify(file),
      mode: 'merge',
    });
    expect((await live(target)).map((p) => p.key).sort()).toEqual(['priority', 'priority_2']);
    expect((await maintenance(target.ctx)).keys).toEqual([]);
  });

  it('[DATA-39] [DATA-68] a name stored with a line break, or none at all, is renamed on one line, and said so', async () => {
    const t = createTestCore();
    const [low, high, none] = [
      await twin(t, 'phase', 'text', 'Phase'),
      await twin(t, 'phase', 'text', 'Phase'),
      await twin(t, 'phase', 'text', 'Phase'),
    ].sort();
    await writtenElsewhere(t, [
      { table: 'property_def', id: low!, values: { name: 'Project\nphase' } },
      { table: 'property_def', id: high!, values: { name: 'Project\r\n phase' } },
      { table: 'property_def', id: none!, values: { name: null } },
    ]);
    const [repair] = (await maintenance(t.ctx)).keys;
    expect(repair).toMatchObject({
      kept: 'Project phase',
      renamed: [
        { id: high, name: 'Project phase (2)' },
        { id: none, name: '(3)' },
      ],
    });
    const rows = await storedRows(t, 'property_def');
    expect([high, none].map((id) => rows.find((r) => r.id === id)?.name)).toEqual(['Project phase (2)', '(3)']);
  });

  it('[DATA-39] a key ending in _ gets only the number: foo_2, never foo__2', async () => {
    const t = createTestCore();
    const [, high] = [
      await twin(t, 'waiting_', 'text', 'Waiting'),
      await twin(t, 'waiting_', 'text', 'Waiting'),
    ].sort();
    expect((await maintenance(t.ctx)).keys).toEqual([
      {
        key: 'waiting_',
        keptId: expect.any(String),
        kept: 'Waiting',
        renamed: [{ id: high, key: 'waiting_2', name: 'Waiting (2)' }],
      },
    ]);
  });

  it('[DATA-39] [PROP-22] copies of a key that is already invalid get a free suffix and stay flagged for renaming', async () => {
    const t = createTestCore();
    const [low, high] = [
      await twin(t, 'due_time', 'text', 'Due time'),
      await twin(t, 'due_time', 'text', 'Due time'),
    ].sort();
    expect((await maintenance(t.ctx)).keys).toEqual([
      {
        key: 'due_time',
        keptId: expect.any(String),
        kept: 'Due time',
        renamed: [{ id: high, key: 'due_time_2', name: 'Due time (2)' }],
      },
    ]);
    expect((await loadSchema(t.ctx)).flagged.map((p) => p.id).sort()).toEqual([low, high].sort());
  });

  it('[DATA-39] the suffix is what the toast and the rows say', () => {
    expect(suffixedKey('priority', 2)).toBe('priority_2');
    expect(suffixedKey('foo_', 2)).toBe('foo_2'); // not foo__2, which no key may be ([DATA-26])
    expect(
      keyRepairText([
        { key: 'a', keptId: '0', kept: 'A', renamed: [{ id: '1', key: 'a_2', name: oneLineName('A (2)') }] },
        { key: 'b', keptId: '0', kept: 'B', renamed: [{ id: '2', key: 'b_2', name: oneLineName('B (2)') }] },
      ]),
    ).toBe(
      'Two devices each made a property “a”. One is now “a_2”. Two devices each made a property “b”. One is now “b_2”.',
    );
  });
});
