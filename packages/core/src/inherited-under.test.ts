import { INHERITABLE_FIELDS } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { createProperty, updateProperty } from './operations/properties';
import { propertyByKey, queryTasks } from './query';
import { addMockProperties, createTestCore, optionId, runOp, writtenElsewhere } from './testing';
import { MAX_DEPTH } from './tree';

// [DATA-31] The schema's `inheritedUnder` is `tasks_v`'s inheritance worked out in code (ADR 158), as
// `ancestorsOf` is its ancestors: held equal here on the cases where the walk is cut off ([TREE-08]).

describe('what a child of a task inherits (ADR 158)', () => {
  it('[DATA-31] [TREE-08] is what tasks_v shows a new child: nearest own values, none in or below a synced loop or past MAX_DEPTH', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const blocked = await runOp(t, createProperty, { key: 'blocked', name: 'Blocked', type: 'boolean' });
    await runOp(t, updateProperty, { id: blocked, edit: { inherited: true } });
    await runOp(t, updateProperty, { id: propertyByKey(await t.schema(), 'context', { flagged: false }).id, edit: { inherited: true } });
    const laptop = optionId(await t.schema(), 'context', 'Laptop');
    const x = await t.task({ title: 'X', inbox: true, due_date: '2026-10-01', props: { blocked: true, context: [laptop] } });
    const y = await t.task({ title: 'Y', parentId: x, inbox: false, someday: true, props: { blocked: false } });
    const z = await t.task({ title: 'Z', parentId: y });
    await writtenElsewhere(t, 'task', y, { deadline: 'soon', due_date: '2026-11-31' }); // R-380: dates that aren't (sync can leave them): read as none, so X's show
    const a = await t.task({ title: 'A', parentId: x, deadline: '2026-10-09' });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with C below the loop
    let deep = await t.task({ title: 'Level 0', inbox: true });
    const levels = [deep];
    for (let i = 1; i <= MAX_DEPTH; i++) levels.push((deep = await t.task({ title: `Level ${i}`, parentId: deep })));
    const parents = [x, y, z, a, b, c, levels[MAX_DEPTH - 1] as string, levels[MAX_DEPTH] as string];
    const children = new Map<string, string>();
    for (const [i, p] of parents.entries()) {
      const child = t.storage.idFromString(`child ${i}`);
      await writtenElsewhere(t, 'task', child, { title: `Child ${i}`, status: 'open', parent_id: p, order_key: 'a0', isDeleted: 0 });
      children.set(p, child);
    }
    const schema = await t.schema();
    const rows = new Map((await queryTasks(t.ctx, schema)).map((r) => [r.id, r]));
    const FIELDS = [...INHERITABLE_FIELDS.filter((f) => schema.inherited.includes(f)), 'blocked', 'context'];
    for (const p of parents) {
      const shown = rows.get(children.get(p) as string) as Record<string, unknown>;
      const passed = schema.invert.inheritedUnder(p);
      expect(Object.fromEntries(FIELDS.map((f) => [f, passed[f]])), `under ${String(rows.get(p)?.title)}`).toEqual(Object.fromEntries(FIELDS.map((f) => [f, shown[f] ?? null])));
    }
    // Each case is really there: X passes its values down; the loop and the deepest level pass nothing.
    expect(schema.invert.inheritedUnder(x)).toMatchObject({ inbox: true, due_date: '2026-10-01', blocked: true, context: [laptop] });
    expect(schema.invert.inheritedUnder(y)).toMatchObject({ inbox: false, someday: true, due_date: '2026-10-01', deadline: null, blocked: false });
    expect(schema.invert.inheritedUnder(c)).toMatchObject({ inbox: false, due_date: null, deadline: null });
    expect(schema.invert.inheritedUnder(levels[MAX_DEPTH - 1] as string)).toMatchObject({ inbox: true });
    expect(schema.invert.inheritedUnder(levels[MAX_DEPTH] as string)).toMatchObject({ inbox: false });
  });
});
