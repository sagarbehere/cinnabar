import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { builtinViewId } from './ids';
import { blankTaskRow } from './drop-rules';
import { pinTaskAsView } from './operations/views';
import { loadSchema, queryTasks } from './query';
import { dropRuleProblems, dropRuleSamples, viewRuleCheck } from './rule-check';
import { inTx } from './tx';
import { createTestCore, type TestCore } from './testing';
import { getView, loadViews, seedNewAccount, type View } from './views';

const parse = async (core: TestCore, text: string) => {
  const r = parseFilter(text, (await core.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};

describe('[DROP-08] the editor’s sample tasks', () => {
  it('[DROP-08] are open tasks, at most 20', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    for (let i = 0; i < 22; i++) await t.task({ title: `Open ${i}` });
    await t.task({ title: 'Done', status: 'done' });
    const samples = await dropRuleSamples(t.ctx, await t.schema());
    expect(samples).toHaveLength(20);
    expect(samples.every((r) => r.status === 'open')).toBe(true);
  });
});

describe('drop rule validation', () => {
  it('[DROP-08] the effective rules must make a blank task and the sample tasks match the filter', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const s = await loadSchema(t.ctx);
    const done = { ...blankTaskRow(t.ctx), id: 'd', title: 'Finished thing', status: 'done' as const };
    const tagged = { ...blankTaskRow(t.ctx), id: 't', title: 'Tagged', tags: ['x'] };
    // Built-in views pass.
    for (const v of await loadViews(t.ctx)) expect(dropRuleProblems(t.ctx, s, v, [done, tagged]), v.name).toEqual([]);
    // A filter the rules can't satisfy is reported.
    const base = await getView(t.ctx, builtinViewId(t.ctx, 'inbox'));
    const broken: View = { ...base, filter: await parse(t, 'open & (#a | #b)'), drop_rules: [] };
    expect(dropRuleProblems(t.ctx, s, broken, [done])).toEqual([
      expect.stringMatching(/A new task: Several ways to match/),
    ]);
    const fixed: View = { ...broken, drop_rules: [{ field: 'tags', action: 'add', value: 'a' }] };
    expect(dropRuleProblems(t.ctx, s, fixed, [done, tagged])).toEqual([]);
    const wrong: View = { ...broken, drop_rules: [{ field: 'tags', action: 'add', value: 'c' }] };
    expect(dropRuleProblems(t.ctx, s, wrong, [done])[0]).toMatch(/don’t make the task match/);
  });

  it('[DROP-08] a pinned task and the tasks above it are left out of the check: the tree keeps them out, not the rules', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const top = await t.task({ title: 'Home' });
    const pinned = await t.task({ title: 'Garden', parentId: top });
    const kid = await t.task({ title: 'Plant roses', parentId: pinned });
    const other = await t.task({ title: 'Elsewhere' });
    const s = await loadSchema(t.ctx);
    let id = '';
    await inTx(t.ctx, async (tx) => {
      id = await pinTaskAsView(tx, t.ctx, s, { taskId: pinned, groupId: null });
    });
    const v = await getView(t.ctx, id);
    const samples = await queryTasks(t.ctx, s, { ids: [top, pinned, kid, other] });
    expect(dropRuleProblems(t.ctx, s, v, samples)).toEqual([]);
    expect(
      dropRuleProblems(t.ctx, s, { ...v, filter: { all: [await parse(t, 'open'), { under: pinned }] } }, samples),
    ).toEqual([]);
  });
});

describe('[DROP-08] the editor’s check of a view’s rules', () => {
  const inboxLike = async (t: TestCore, filter: string, drop_rules: View['drop_rules'] = []): Promise<View> => ({
    ...(await getView(t.ctx, builtinViewId(t.ctx, 'inbox'))),
    filter: await parse(t, filter),
    drop_rules,
  });

  it('[DROP-08] a view a new task already matches, with no rules, has nothing to check', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const s = await loadSchema(t.ctx);
    const sqlish = { ...blankTaskRow(t.ctx), id: 'q', title: 'sql notes' };
    const v = await inboxLike(t, '!title contains "sql"');
    expect(dropRuleProblems(t.ctx, s, v, [sqlish])).not.toEqual([]); // a title can't be changed by a rule
    expect(viewRuleCheck(t.ctx, s, v, [sqlish])).toMatchObject({
      alreadyMatches: true,
      problems: [],
      blocking: false,
      status: { tone: 'ok', text: 'A new task already matches this view.' },
    });
    // A rule you wrote is checked, and its problems block Save.
    const ruled = await inboxLike(t, '!title contains "sql"', [{ field: 'tags', action: 'add', value: 'x' }]);
    expect(viewRuleCheck(t.ctx, s, ruled, [sqlish])).toMatchObject({
      problems: [expect.stringContaining('“sql notes”')],
      blocking: true,
      status: { tone: 'blocking', text: expect.stringContaining('“sql notes”') },
    });
  });

  it('[DROP-08] a view without rules that can’t place tasks shows why, without blocking Save', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const s = await loadSchema(t.ctx);
    const broken = await inboxLike(t, 'open & (#a | #b)');
    expect(viewRuleCheck(t.ctx, s, broken, [])).toMatchObject({
      inferred: null,
      problems: [expect.stringMatching(/Several ways to match/)],
      blocking: false,
      status: {
        tone: 'note',
        text: 'Tasks can’t be added or dropped here (nothing can be inferred). Add a rule to make it a drop target.',
      },
    });
    const fixed = await inboxLike(t, 'open & (#a | #b)', [{ field: 'tags', action: 'add', value: 'a' }]);
    expect(viewRuleCheck(t.ctx, s, fixed, [])).toMatchObject({
      problems: [],
      blocking: false,
      status: { tone: 'ok', text: 'A task changed by these rules will match this view.' },
    });
  });
});
