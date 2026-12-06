import { INHERITABLE_FIELDS } from '@cinnabar/filter';
import { taskPropId } from './ids';
import { describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { queryTasks } from './query';
import { inheritingCore, MANY_WRITES_MS, optionId, runOp, writtenElsewhere } from './testing';
import { createProperty, updateProperty } from './operations/properties';
import { MAX_DEPTH } from './tree';

// [DATA-31] The schema's `inheritedUnder` is `tasks_v`'s inheritance worked out in code (ADR 158), as
// `ancestorsOf` is its ancestors: held equal here on the cases where the walk is cut off ([TREE-08]).

describe('what a child of a task inherits (ADR 158)', () => {
  it(
    '[DATA-31] [TREE-08] is what tasks_v shows a new child: nearest own values, none in or below a synced loop or past MAX_DEPTH',
    async () => {
      const t = await inheritingCore();
      const laptop = optionId(await t.schema(), 'context', 'Laptop');
      const x = await t.task({
        title: 'X',
        inbox: true,
        due_date: '2026-10-01',
        props: { blocked: true, context: [laptop] },
      });
      const y = await t.task({ title: 'Y', parentId: x, inbox: false, someday: true, props: { blocked: false } });
      const z = await t.task({ title: 'Z', parentId: y });
      // [DATA-41] ADR 251: Y's own yes/no of a shape no reader here takes is no value of its own: X's shows below Y
      const blocked = (await t.schema()).properties.find((p) => p.key === 'blocked')!.id;
      await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, y, blocked), {
        task_id: y,
        property_id: blocked,
        value: '{"rich":false}',
        isDeleted: 0,
      });
      await writtenElsewhere(t, 'task', y, { deadline: 'soon', due_date: '2026-11-31' }); // R-380: dates that aren't (sync can leave them): read as none, so X's show
      // [DATA-48] A fixed time passes down with its date; an instant that doesn't fit its date and time ([DATA-50]) passes none.
      await writtenElsewhere(t, 'task', x, {
        due_time: '17:00',
        due_zone: 'Europe/Stockholm',
        due_at: zonedInstant('2026-10-01', '17:00', 'Europe/Stockholm'),
      });
      await writtenElsewhere(t, 'task', z, {
        deadline: '2026-10-12',
        deadline_time: '09:00',
        deadline_zone: 'Asia/Kolkata',
        deadline_at: '2026-01-01T03:30:00.000Z',
      });
      const w = await t.task({ title: 'W', parentId: x, due_date: '2026-10-05' }); // its own untimed date stops X's time
      const a = await t.task({ title: 'A', parentId: x, deadline: '2026-10-09' });
      const b = await t.task({ title: 'B', parentId: a });
      const c = await t.task({ title: 'C', parentId: b });
      await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with C below the loop
      let deep = await t.task({ title: 'Level 0', inbox: true });
      const levels = [deep];
      for (let i = 1; i <= MAX_DEPTH; i++) levels.push((deep = await t.task({ title: `Level ${i}`, parentId: deep })));
      const parents = [x, y, z, w, a, b, c, levels[MAX_DEPTH - 1] as string, levels[MAX_DEPTH] as string];
      const children = new Map<string, string>();
      for (const [i, p] of parents.entries()) {
        const child = t.storage.idFromString(`child ${i}`);
        await writtenElsewhere(t, 'task', child, {
          title: `Child ${i}`,
          status: 'open',
          parent_id: p,
          order_key: 'a0',
          isDeleted: 0,
        });
        children.set(p, child);
      }
      const schema = await t.schema();
      const rows = new Map((await queryTasks(t.ctx, schema)).map((r) => [r.id, r]));
      const FIELDS = [
        ...INHERITABLE_FIELDS.filter((f) => schema.inherited.includes(f)),
        'blocked',
        'context',
        'due_at',
        'deadline_at',
      ];
      for (const p of parents) {
        const shown = rows.get(children.get(p) as string) as Record<string, unknown>;
        const passed = schema.invert.inheritedUnder(p);
        expect(Object.fromEntries(FIELDS.map((f) => [f, passed[f]])), `under ${String(rows.get(p)?.title)}`).toEqual(
          Object.fromEntries(FIELDS.map((f) => [f, shown[f] ?? null])),
        );
      }
      // Each case is really there: X passes its values down; the loop and the deepest level pass nothing.
      expect(schema.invert.inheritedUnder(x)).toMatchObject({
        inbox: true,
        due_date: '2026-10-01',
        due_at: '2026-10-01T15:00:00.000Z',
        blocked: true,
        context: [laptop],
      });
      expect(schema.invert.inheritedUnder(z)).toMatchObject({ deadline: '2026-10-12', deadline_at: null });
      expect(schema.invert.inheritedUnder(w)).toMatchObject({ due_date: '2026-10-05', due_at: null });
      expect(schema.invert.inheritedUnder(y)).toMatchObject({
        inbox: false,
        someday: true,
        due_date: '2026-10-01',
        deadline: null,
        blocked: true, // Y's own can't be read (ADR 251): X's shows through
      });
      expect(schema.invert.inheritedUnder(c)).toMatchObject({ inbox: false, due_date: null, deadline: null });
      expect(schema.invert.inheritedUnder(levels[MAX_DEPTH - 1] as string)).toMatchObject({ inbox: true });
      expect(schema.invert.inheritedUnder(levels[MAX_DEPTH] as string)).toMatchObject({ inbox: false });
    },
    MANY_WRITES_MS,
  ); // B-73: a chain past MAX_DEPTH written and read on storage: 5.5–6.8 s at a full run's load timed out at 5 s (2026-11-14, twice)

  it('[DATA-41] [PROP-27] a date property’s own value of a shape no reader here takes is no value: its parent’s shows through, in tasks_v and below it (ADR 251)', async () => {
    const t = await inheritingCore();
    const review = await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
    await runOp(t, updateProperty, { id: review, edit: { inherited: true } });
    const x = await t.task({ title: 'X', props: { review: '2026-10-01' } });
    const y = await t.task({ title: 'Y', parentId: x });
    await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, y, review), {
      task_id: y,
      property_id: review,
      value: '{"rich":1}',
      isDeleted: 0,
    });
    const schema = await t.schema();
    const [row] = await queryTasks(t.ctx, schema, { ids: [y] });
    expect([row?.review, row?.review__own ?? null, row?.review__from]).toEqual(['2026-10-01', null, x]);
    expect(schema.invert.inheritedUnder(y)).toMatchObject({ review: '2026-10-01' });
  });
});
