import { parseFilter } from '@cinnabar/filter';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  blankTaskRow,
  dropPreview,
  newTaskPlan,
  newTaskRules,
  ruleActions,
  ruleProblem,
  type DropRule,
} from './drop-rules';
import { inTx } from './tx';
import { addMockProperties, createdInView, createTestCore, optionId, type TestCore, writtenElsewhere } from './testing';
import { isDropTarget } from './into-view';
import { seedNewAccount, getView, loadViews, viewNeedsRepair, viewProblems, type View } from './views';
import { builtinViewId } from './ids';
import { createView, updateView } from './operations/views';
import { asChanged } from './changed';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

const viewOf = async (filter: string, drop_rules: DropRule[] = []): Promise<View> => {
  const r = parseFilter(filter, (await t.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return { ...(await getView(t.ctx, builtinViewId(t.ctx, 'inbox'))), name: 'Mine', filter: r.filter, drop_rules };
};
const created = async (view: View) => (await createdInView(t, view, { title: 'New' })).changes;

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
    expect(
      newTaskRules(
        s,
        await viewOf('open & (#a | #b)', [{ field: 'tags', action: 'add', value: 'a' }]),
        blankTaskRow(t.ctx),
      ).inferred,
    ).toEqual([]);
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
    expect(dropPreview(s, view, { ...blankTaskRow(t.ctx), tags: ['work'] })).toEqual({
      ok: true,
      alreadyMatches: true,
      changes: [],
    });
    expect(dropPreview(s, view, blankTaskRow(t.ctx))).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [{ field: 'tags', action: 'add', value: 'work' }],
    });
  });
});

describe('[DROP-06] what a view’s rule may be (ADR 076)', () => {
  beforeEach(() => addMockProperties(t)); // priority (select), estimate (duration), …
  const BAD: [DropRule, string][] = [
    [{ field: 'tags', action: 'set', value: 'x' }, '“set to” doesn’t apply to Tags.'],
    [{ field: 'do_date', action: 'set', value: '2026-02-31' }, 'Do date needs a date (YYYY-MM-DD) or a relative date.'],
    [
      { field: 'do_date', action: 'set', value: { rel: { offsetDays: 1.5 } } },
      'Do date needs a date (YYYY-MM-DD) or a relative date.',
    ],
    [{ field: 'priority', action: 'set', value: 'o-nope' }, 'Priority needs one of its options.'],
    [{ field: 'status', action: 'set_if_empty', value: 'open' }, '“set if empty” doesn’t apply to Status.'],
    [{ field: 'estimate', action: 'set', value: { rel: 'today' } }, 'Estimate needs a duration such as 45m or 1h 30m.'],
    [{ field: 'deadline', action: 'set' }, 'Deadline needs a value.'],
    [{ field: 'title', action: 'set', value: 'x' }, 'A rule can’t change Title.'],
  ];

  it('[DROP-06] each action fits its field’s type; a yes/no takes no “set if empty” (ADR 071)', () => {
    expect(ruleActions('tags')).toEqual(['add', 'remove', 'clear']);
    expect(ruleActions('multi_select')).toEqual(['add', 'remove', 'clear']);
    expect(ruleActions('status')).toEqual(['set']);
    expect(ruleActions('boolean')).toEqual(['set', 'clear']);
    expect(ruleActions('date')).toEqual(['set', 'set_if_empty', 'clear']);
  });

  it('[DROP-06] a rule that doesn’t fit its field says why', async () => {
    const s = await t.schema();
    for (const [rule, problem] of BAD) expect(ruleProblem(s.filter, rule), JSON.stringify(rule)).toBe(problem);
  });

  it('[DROP-06] creating or saving a view with such a rule fails; every built-in view’s rules pass', async () => {
    const s = await t.schema();
    for (const [rule, problem] of BAD) {
      const input = { name: 'Odd', filter: { all: [] }, drop_rules: [rule] };
      await expect(
        inTx(t.ctx, async (tx) => void (await createView(tx, t.ctx, s, { ...input, pinned: true }))),
      ).rejects.toThrow(problem);
      const today = await getView(t.ctx, builtinViewId(t.ctx, 'today'));
      await expect(
        inTx(t.ctx, (tx) =>
          updateView(tx, t.ctx, s, {
            id: today.id,
            view: asChanged({ name: today.name, filter: today.filter, drop_rules: [rule] }),
          }),
        ),
      ).rejects.toThrow(problem);
    }
    for (const v of await loadViews(t.ctx)) expect(viewProblems(s, v), v.name).toEqual([]);
    const fine: DropRule[] = [
      { field: 'priority', action: 'set', value: optionId(s, 'priority', 'P1') },
      { field: 'do_date', action: 'set', value: { rel: { offsetDays: -2 } } },
      { field: 'deadline', action: 'set_if_empty', value: '2026-10-15' },
      { field: 'tags', action: 'add', value: 'work' },
      { field: 'someday', action: 'clear' },
    ];
    await inTx(
      t.ctx,
      async (tx) =>
        void (await createView(tx, t.ctx, s, { pinned: true, name: 'Fine', filter: { all: [] }, drop_rules: fine })),
    );
  });

  it('[DROP-06] [PROP-12] a stored view with such a rule needs repair, with the rule’s problem', async () => {
    const today = await getView(t.ctx, builtinViewId(t.ctx, 'today'));
    await writtenElsewhere(t, 'view', today.id, { drop_rules: JSON.stringify([BAD[1]?.[0]]) });
    const s = await t.schema();
    const stored = await getView(t.ctx, today.id);
    expect(viewProblems(s, stored)).toEqual(['Do date needs a date (YYYY-MM-DD) or a relative date.']);
    expect(viewNeedsRepair(s, stored)).toBe(true);
  });
});
