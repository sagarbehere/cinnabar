import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { taskOptionId, taskPropId } from './ids';
import { changeOption } from './operations/task-lists';
import { editTaskInRow, moveToView } from './operations/tasks';
import { createView } from './operations/views';
import { changePropertyType } from './operations/properties';
import { queryTasks, type Schema, propertyByKey } from './query';
import { ownValues } from './own-values';
import { previewRowEdit } from './row-edit';
import { inTx } from './tx';
import { addMockProperties, createTestCore, optionId, readTask, type TestCore, writtenElsewhere } from './testing';
import { formatValue, namesUnknownOption } from './values';
import { asChanged } from './changed';

// [DATA-12] A value naming an option another device removed (Q27, ADR 087 decision 5): kept, shown as
// "Unknown option", never matched by a filter, replaced by a pick.

const GONE = 'removed-on-the-phone00';

/** A task holding `value` for `key`, written as sync writes it (no check runs): a multi-select as rows ([DATA-40]). */
async function holding(t: TestCore, key: string, value: unknown): Promise<string> {
  const id = await t.task({ title: 'Plan trip' });
  const p = (await t.schema()).properties.find((x) => x.key === key)!;
  await writtenElsewhere(
    t,
    p.type === 'multi_select'
      ? (value as string[]).map((o) => ({
          table: 'task_option' as const,
          id: taskOptionId(t.ctx, id, p.id, o),
          values: { task_id: id, property_id: p.id, option_id: o, isDeleted: 0 },
        }))
      : [
          {
            table: 'task_prop',
            id: taskPropId(t.ctx, id, p.id),
            values: { task_id: id, property_id: p.id, value: JSON.stringify(value), isDeleted: 0 },
          },
        ],
  );
  return id;
}
const matching = async (t: TestCore, text: string) => {
  const schema = await t.schema();
  const r = parseFilter(text, schema.filter);
  if (!r.ok) throw new Error(r.error.message);
  return (await queryTasks(t.ctx, schema, { filter: r.filter })).map((x) => x.title);
};
const prop = (s: Schema, key: string) => s.properties.find((p) => p.key === key)!;

describe('a value naming an option that no longer exists (Q27)', () => {
  it('[DATA-12] shows as “Unknown option” on the chip, in the pane and in text, and says so', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    for (const style of ['chip', 'text', 'edit'] as const)
      expect(formatValue(prop(s, 'priority'), GONE, style)).toBe('Unknown option');
    expect(formatValue(prop(s, 'context'), [optionId(s, 'context', 'Phone'), GONE], 'chip')).toBe(
      'Phone, Unknown option',
    );
    expect(namesUnknownOption(prop(s, 'priority'), GONE)).toBe(true);
    expect(namesUnknownOption(prop(s, 'priority'), optionId(s, 'priority', 'P1'))).toBe(false);
    expect(namesUnknownOption(prop(s, 'priority'), null)).toBe(false);
  });

  it('[DATA-12] a filter naming an option never matches it, and “no priority” doesn’t either: it holds a value', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    await holding(t, 'priority', GONE);
    expect(await matching(t, 'priority = P1')).toEqual([]);
    expect(await matching(t, 'no priority')).toEqual([]); // it holds a value (the owner, 2026-10-12)
    expect(await matching(t, 'has priority')).toEqual(['Plan trip']);
  });

  it('[DATA-12] picking a multi-select option keeps only the known ones: the unknown one is replaced', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const id = await holding(t, 'context', [GONE]);
    await inTx(t.ctx, (tx) =>
      changeOption(tx, t.ctx, s, {
        ids: [id],
        id: propertyByKey(s, 'context', { flagged: false }).id,
        toggle: optionId(s, 'context', 'Phone'),
      }),
    );
    expect((await readTask(t, id)).context).toEqual([optionId(s, 'context', 'Phone')]);
  });

  it('[DATA-12] adding an option in the row editor replaces the unknown one too', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const id = await holding(t, 'context', [GONE]);
    await inTx(t.ctx, (tx) =>
      editTaskInRow(tx, t.ctx, s, {
        id,
        edit: asChanged({
          title: 'Plan trip',
          values: { tags: [], props: { context: [optionId(s, 'context', 'Laptop')] } },
        }),
      }),
    );
    expect((await readTask(t, id)).context).toEqual([optionId(s, 'context', 'Laptop')]);
  });

  it('[DATA-12] [CMD-44] the row editor shows what Enter saves: the added option without the unknown one (ADR 075)', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const [laptop, phone] = [optionId(s, 'context', 'Laptop'), optionId(s, 'context', 'Phone')];
    const id = await holding(t, 'context', [GONE, laptop]);
    const edit = { values: { tags: [], props: { context: [phone] } } };
    const shown = previewRowEdit({ own: ownValues(await readTask(t, id), s), inherited: {} }, edit, s.properties).values
      .props.context;
    await inTx(t.ctx, (tx) => editTaskInRow(tx, t.ctx, s, { id, edit: asChanged({ title: 'Plan trip', ...edit }) }));
    expect(shown).toEqual([laptop, phone]);
    expect((await readTask(t, id)).context).toEqual(shown);
  });

  it('[DATA-12] [DROP-06] a drop rule that adds an option replaces the unknown one', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const id = await holding(t, 'context', [GONE]);
    const phone = optionId(s, 'context', 'Phone');
    let view = '';
    const filter = parseFilter('context has_any [Phone]', s.filter);
    if (!filter.ok) throw new Error(filter.error.message);
    await inTx(
      t.ctx,
      async (tx) =>
        void (view = await createView(tx, t.ctx, s, {
          pinned: true,
          name: 'Calls',
          filter: filter.filter,
          drop_rules: [{ field: 'context', action: 'add', value: phone }],
        })),
    );
    await inTx(t.ctx, async (tx) => void (await moveToView(tx, t.ctx, s, { ids: [id], viewId: view })));
    expect((await readTask(t, id)).context).toEqual([phone]);
  });

  it('[DATA-12] [PROP-09] a type change that can’t read the value keeps it aside (orphaned), never as the words “Unknown option”', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    await holding(t, 'priority', GONE);
    let result = {};
    await inTx(
      t.ctx,
      async (tx) =>
        void (result = await changePropertyType(tx, t.ctx, s, {
          id: prop(s, 'priority').id,
          type: 'text',
          convert: true,
        })),
    );
    expect(result).toEqual({ converted: 0, orphaned: 1 });
  });
});
