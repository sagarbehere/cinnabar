import { applyChanges, type Change } from '@cinnabar/filter';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { inTx } from './tx';
import { createProperty, updateProperty } from './operations/properties';
import { propertyByKey } from './query';
import { addMockProperties, createTestCore, optionId, readTask, runOp, writtenElsewhere } from './testing';
import { applyChangesTx } from './into-view';
import { ruleDecisions, withDecisions } from './decisions';

// [DROP-01] The rules' one interpreter in core (R-56): what a drop writes is what filter's prediction says.

/** The fields compared: a task's own, at the top level, so nothing is inherited. Lists compare as sets. */
const FIELDS = ['tags', 'do_date', 'due_date', 'someday', 'context', 'estimate'] as const;
const comparable = (row: Record<string, unknown>) =>
  Object.fromEntries(FIELDS.map((f) => [f, Array.isArray(row[f]) ? [...(row[f] as string[])].sort() : (row[f] ?? null)]));

describe('a drop writes what the rules predict (R-56)', () => {
  it('[DROP-01] random changes on a random task, written and read back, are what applyChanges gives', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const [laptop, phone, errand] = ['Laptop', 'Phone', 'Errand'].map((l) => optionId(s, 'context', l)) as [string, string, string];
    const tag = fc.constantFrom('home', 'work', 'calls');
    const option = fc.constantFrom(laptop, phone, errand);
    const date = fc.constantFrom('2026-10-01', '2026-10-20');
    const change: fc.Arbitrary<Change> = fc.oneof(
      tag.map((value) => ({ field: 'tags', action: 'add' as const, value })),
      tag.map((value) => ({ field: 'tags', action: 'remove' as const, value })),
      fc.constant({ field: 'tags', action: 'clear' as const }),
      option.map((value) => ({ field: 'context', action: 'add' as const, value })),
      option.map((value) => ({ field: 'context', action: 'remove' as const, value })),
      fc.constantFrom('do_date', 'due_date').chain((field) => fc.oneof(date.map((value) => ({ field, action: 'set' as const, value })), fc.constant({ field, action: 'clear' as const }))),
      fc.boolean().map((value) => ({ field: 'someday', action: 'set' as const, value })),
      fc.constantFrom(15, 90).map((value) => ({ field: 'estimate', action: 'set' as const, value })),
      fc.constant({ field: 'estimate', action: 'clear' as const }),
    );
    const start = fc.record({
      tags: fc.uniqueArray(tag, { maxLength: 2 }),
      context: fc.uniqueArray(option, { maxLength: 2 }),
      do_date: fc.option(date, { nil: undefined }),
    });
    await fc.assert(fc.asyncProperty(start, fc.array(change, { maxLength: 6 }), async (init, changes) => {
      const id = await t.task({ title: 'Task', tags: init.tags, ...(init.do_date ? { do_date: init.do_date } : {}), props: init.context.length ? { context: init.context } : {} });
      const before = await readTask(t, id);
      const predicted = applyChanges(before, withDecisions(changes, ruleDecisions(s, before, changes)), s.invert); // [DATA-63] [DATA-64] with what the decision writes
      await inTx(t.ctx, (tx) => applyChangesTx(tx, t.ctx, s, { taskId: id, changes: changes }));
      const after = await readTask(t, id);
      // A cleared multi-select reads as none; the prediction's empty list says the same.
      const norm = (r: Record<string, unknown>) => ({ ...comparable(r), context: (r.context as string[] | null)?.length ? comparable(r).context : null, tags: comparable(r).tags ?? [] });
      expect(norm(after)).toEqual(norm(predicted));
    }), { numRuns: 60 });
  });

  it('[DATA-08] a rule’s tag is compared as stored: `Home` removes `home` (review F3 of 8100651)', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Task', tags: ['home', 'work'] });
    const s = await t.schema();
    await inTx(t.ctx, (tx) => applyChangesTx(tx, t.ctx, s, { taskId: id, changes: [{ field: 'tags', action: 'remove', value: 'Home' }] }));
    expect((await readTask(t, id)).tags).toEqual(['work']);
  });
});

describe('a drop that moves the task writes what the rules predict (R-171, ADR 158)', () => {
  /** What the task shows, inherited values included, and where it is. */
  const MOVED = ['parent_id', 'inbox', 'someday', 'due_date', 'deadline', 'context', 'blocked', 'tags'] as const;
  const FLAGS: readonly string[] = ['inbox', 'someday', 'blocked'];
  const shown = (row: Record<string, unknown>) => Object.fromEntries(MOVED.map((f) => {
    const v = row[f];
    if (Array.isArray(v)) return [f, v.length ? [...(v as string[])].sort() : null];
    return [f, FLAGS.includes(f) ? v === true : (v ?? null)]; // [FILT-16] a yes/no not set reads as no
  }));

  it('[DROP-01] [TREE-15] [DATA-40] random changes with a move, on a task under a random branch or a synced loop: what is written is what applyChanges gives', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const blocked = await runOp(t, createProperty, { key: 'blocked', name: 'Blocked', type: 'boolean' });
    await runOp(t, updateProperty, { id: blocked, edit: { inherited: true } });
    await runOp(t, updateProperty, { id: propertyByKey(await t.schema(), 'context', { flagged: false }).id, edit: { inherited: true } });
    const s0 = await t.schema();
    const [laptop, phone] = ['Laptop', 'Phone'].map((l) => optionId(s0, 'context', l)) as [string, string];
    const x = await t.task({ title: 'X', inbox: true, due_date: '2026-10-01', props: { context: [laptop], blocked: true } });
    const y = await t.task({ title: 'Y', inbox: false, someday: true, deadline: '2026-10-09', props: { blocked: false } });
    const l1 = await t.task({ title: 'L1', inbox: true, props: { context: [phone] } });
    const l2 = await t.task({ title: 'L2', parentId: l1 });
    await writtenElsewhere(t, 'task', l1, { parent_id: l2 }); // L1 ⇄ L2, as sync can leave them ([TREE-08])
    const flag = fc.option(fc.boolean(), { nil: undefined });
    const date = fc.constantFrom('2026-10-02', '2026-10-20');
    const yesNo = (field: string) => fc.oneof(fc.boolean().map((value) => ({ field, action: 'set' as const, value })), fc.constant({ field, action: 'clear' as const }));
    const change: fc.Arbitrary<Change> = fc.oneof(
      fc.constantFrom(x, y, l1).map((value) => ({ field: 'parent_id', action: 'set' as const, value })),
      fc.constant({ field: 'parent_id', action: 'clear' as const }),
      fc.constantFrom('inbox', 'someday', 'blocked').chain(yesNo),
      fc.constantFrom('due_date', 'deadline').chain((field) => fc.oneof(date.map((value) => ({ field, action: 'set' as const, value })), fc.constant({ field, action: 'clear' as const }))),
      fc.constantFrom(laptop, phone).map((value) => ({ field: 'context', action: 'add' as const, value })),
      fc.constantFrom(laptop, phone).map((value) => ({ field: 'context', action: 'remove' as const, value })),
      fc.constant({ field: 'context', action: 'clear' as const }),
    );
    type Start = { parent: string | null; inbox?: boolean | undefined; someday?: boolean | undefined; due?: string | undefined; context?: string | undefined; blocked?: boolean | undefined };
    const start: fc.Arbitrary<Start> = fc.record({
      parent: fc.constantFrom(null, x, y, l1), inbox: flag, someday: flag, due: fc.option(date, { nil: undefined }),
      context: fc.option(fc.constantFrom(laptop, phone), { nil: undefined }), blocked: flag,
    });
    const remove = (value: string): Change => ({ field: 'context', action: 'remove', value });
    const add = (value: string): Change => ({ field: 'context', action: 'add', value });
    const examples: [Start, Change[]][] = [ // the review's counterexamples (F1 of d829d9b): an emptied list, then an add
      [{ parent: x }, [remove(laptop), add(phone)]],
      [{ parent: null }, [remove(laptop), { field: 'parent_id', action: 'set', value: x }, add(phone)]],
      [{ parent: x }, [{ field: 'context', action: 'clear' }, add(phone)]],
      [{ parent: null }, [{ field: 'parent_id', action: 'set', value: l1 }, add(laptop)]],
      [{ parent: x }, [{ field: 'parent_id', action: 'set', value: y }, { field: 'blocked', action: 'set', value: true }]],
    ];
    await fc.assert(fc.asyncProperty(start, fc.array(change, { minLength: 1, maxLength: 5 }), async (init, changes) => {
      const id = await t.task({
        title: 'Task', parentId: init.parent, ...(init.inbox === undefined ? {} : { inbox: init.inbox }),
        ...(init.someday === undefined ? {} : { someday: init.someday }), ...(init.due ? { due_date: init.due } : {}),
        props: { ...(init.context ? { context: [init.context] } : {}), ...(init.blocked === undefined ? {} : { blocked: init.blocked }) },
      });
      const s = await t.schema();
      const before = await readTask(t, id);
      const predicted = applyChanges(before, withDecisions(changes, ruleDecisions(s, before, changes)), s.invert); // [DATA-63] with what the decision writes
      await inTx(t.ctx, (tx) => applyChangesTx(tx, t.ctx, s, { taskId: id, changes }));
      expect(shown(await readTask(t, id))).toEqual(shown(predicted));
    }), { numRuns: 150, examples });
  });
});
