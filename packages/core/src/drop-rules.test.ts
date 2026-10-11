import { parseFilter } from '@cinnabar/filter';
import { beforeEach, describe, expect, it } from 'vitest';
import { blankTaskRow, dropPreview, dropRuleSamples, newTaskPlan, newTaskRules, type DropRule } from './drop-rules';
import { inTx } from './tasks';
import { createTestCore, type TestCore } from './testing';
import { builtinViewId, createTaskInViewTx, ensureBuiltinViews, getView, isDropTarget, loadViews, type View } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await ensureBuiltinViews(t.ctx);
});

const viewOf = async (filter: string, drop_rules: DropRule[] = []): Promise<View> => {
  const r = parseFilter(filter, (await t.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return { ...(await getView(t.ctx, builtinViewId(t.ctx, 'inbox'))), name: 'Mine', filter: r.filter, drop_rules };
};
const created = async (view: View) => {
  const s = await t.schema();
  let changes: Awaited<ReturnType<typeof createTaskInViewTx>>['changes'] = [];
  await inTx(t.ctx, async (tx) => void ({ changes } = await createTaskInViewTx(tx, t.ctx, s, view, { title: 'New' })));
  return changes;
};

describe('[DROP-08] what the editor lists for a new task (Q10)', () => {
  it('[DROP-08] when the rules can’t make a new task match, nothing inferred is listed, and creating one gets nothing', async () => {
    const view = await viewOf('#work & !someday', [{ field: 'someday', action: 'set', value: true }]);
    const s = await t.schema();
    expect(newTaskPlan(s, view, blankTaskRow(t.ctx)).ok).toBe(false);
    expect(newTaskRules(s, view, blankTaskRow(t.ctx))).toEqual({ inferred: [], alreadyMatches: false });
    expect(isDropTarget(t.ctx, s, view)).toBe(false);
    expect(await created(view)).toEqual([]);
  });

  it('[DROP-08] "nothing can be inferred" only when no rule can be: a raw SQL filter, or no rules and a filter with several ways to match', async () => {
    const s = await t.schema();
    expect(newTaskRules(s, await viewOf('open & (#a | #b)'), blankTaskRow(t.ctx)).inferred).toBeNull();
    expect(newTaskRules(s, await viewOf('sql:"1 = 1"'), blankTaskRow(t.ctx)).inferred).toBeNull();
    expect(newTaskRules(s, await viewOf('open & (#a | #b)', [{ field: 'tags', action: 'add', value: 'a' }]), blankTaskRow(t.ctx)).inferred).toEqual([]);
  });

  it('[DROP-08] [DROP-12] for every built-in view, the list is what creating a task there gets, less the view’s own rules', async () => {
    const s = await t.schema();
    for (const view of await loadViews(t.ctx)) {
      const own = new Set(view.drop_rules.map((r) => r.field));
      const listed = newTaskRules(s, view, blankTaskRow(t.ctx));
      expect(listed.inferred, view.name).toEqual((await created(view)).filter((c) => !own.has(c.field)));
    }
  });
});

describe('[DROP-01] a drop’s preview', () => {
  it('[DROP-01] [DROP-05] a row that already matches changes nothing; one that doesn’t gets the view’s rules', async () => {
    const s = await t.schema();
    const view = await viewOf('#work');
    expect(dropPreview(s, view, { ...blankTaskRow(t.ctx), tags: ['work'] })).toEqual({ ok: true, alreadyMatches: true, changes: [] });
    expect(dropPreview(s, view, blankTaskRow(t.ctx))).toEqual({ ok: true, alreadyMatches: false, changes: [{ field: 'tags', action: 'add', value: 'work' }] });
  });
});

describe('[DROP-08] the editor’s sample tasks', () => {
  it('[DROP-08] are open tasks, at most 20', async () => {
    for (let i = 0; i < 22; i++) await t.task({ title: `Open ${i}` });
    await t.task({ title: 'Done', status: 'done' });
    const samples = await dropRuleSamples(t.ctx, await t.schema());
    expect(samples).toHaveLength(20);
    expect(samples.every((r) => r.status === 'open')).toBe(true);
  });
});
