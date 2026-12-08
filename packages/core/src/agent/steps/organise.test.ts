// [AGENT-14] [AGENT-41] `rename_tag`, `delete_tag` and `update_property`, through the agent's runner as the tools run
// them: a merge and a deletion choices made by calling again; a select's options changed, never given whole.
import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { createView } from '../../operations/views';
import { propertyByKey } from '../../query';
import { tagUsage, tasksWithTag } from '../../tags';
import { addMockProperties, agentAccount, readTask, runOp, storedRows, trashed, writtenElsewhere } from '../../testing';
import type { AgentToken } from '../runner';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'organiser', ceiling: 100 };

async function setUp() {
  const { t, runner } = await agentAccount();
  const run = <T extends 'rename_tag' | 'delete_tag' | 'update_property'>(
    tool: T,
    input: Parameters<typeof runner.step<T>>[2],
  ) => runner.step(hermes, { tool }, input);
  return { t, run };
}

describe('[AGENT-14] rename_tag', () => {
  it('[AGENT-14] renames on every task; into a tag some task has, a choice until merge: true, nothing written', async () => {
    const { t, run } = await setUp();
    const a = await t.task({ title: 'A', tags: ['wrk'] });
    await t.task({ title: 'B', tags: ['work'] });
    expect(await run('rename_tag', { from: 'wrk', to: 'work' })).toMatchObject({
      kind: 'refused',
      reason: 'choice',
      text: '#work is already on 1 task. Call rename_tag again with merge: true to merge #wrk into it.',
    });
    expect((await readTask(t, a)).tags).toEqual(['wrk']);
    expect(await run('rename_tag', { from: 'wrk', to: 'work', merge: true })).toMatchObject({ kind: 'done' });
    expect((await readTask(t, a)).tags).toEqual(['work']);
    expect(await storedRows(t, '_agent_step')).toHaveLength(1);
  });

  it('[AGENT-14] takes a tag only tasks in the Trash have, renaming it there; into one only the Trash has, no choice', async () => {
    const { t, run } = await setUp();
    const a = await t.task({ title: 'A', tags: ['old'] });
    const b = await t.task({ title: 'B', tags: ['work'] });
    await trashed(t, a, b);
    expect(await run('rename_tag', { from: 'old', to: 'work' })).toMatchObject({ kind: 'done' });
    expect((await tasksWithTag(t.ctx, 'work')).sort()).toEqual([a, b].sort());
    expect(await tasksWithTag(t.ctx, 'old')).toEqual([]);
    expect(await storedRows(t, '_agent_step')).toHaveLength(1);
  });
});

describe('[AGENT-41] delete_tag', () => {
  it('[AGENT-41] without confirm, a choice saying how many tasks and views use it, nothing written; with it, off every task', async () => {
    const { t, run } = await setUp();
    const a = await t.task({ title: 'A', tags: ['home'] });
    const parsed = parseFilter('#home', { properties: [] });
    if (!parsed.ok) throw new Error(parsed.error.message);
    await runOp(t, createView, { name: 'Home', filter: parsed.filter, pinned: false });
    expect(await run('delete_tag', { tag: 'home' })).toMatchObject({
      reason: 'choice',
      text: '#home is on 1 task and named by 1 view, which keep naming it. Call delete_tag again with confirm: true to take it off those tasks.',
    });
    expect((await readTask(t, a)).tags).toEqual(['home']);
    expect(await run('delete_tag', { tag: 'home', confirm: true })).toMatchObject({ kind: 'done' });
    expect((await tagUsage(t.ctx)).some((u) => u.tag === 'home')).toBe(false);
  });
});

describe('[AGENT-14] [AGENT-41] a tag no task has', () => {
  it('[AGENT-14] [AGENT-41] is refused for a rename or a deletion, its case as stored, nothing kept', async () => {
    const { t, run } = await setUp();
    await t.task({ title: 'A', tags: ['home'] });
    for (const r of [
      await run('rename_tag', { from: 'Home', to: 'house' }),
      await run('delete_tag', { tag: 'nope', confirm: true }),
    ])
      expect(r).toMatchObject({
        reason: 'input',
        text: expect.stringMatching(/^No task has #\w+: list_tags lists the tags\.$/),
      });
    expect(await storedRows(t, '_agent_step')).toEqual([]);
  });
});

describe('[AGENT-41] update_property', () => {
  it('[AGENT-41] adds, relabels and reorders a select’s options from those stored in its turn: one added elsewhere stays', async () => {
    const { t, run } = await setUp();
    await addMockProperties(t);
    const p = propertyByKey(await t.schema(), 'priority', { flagged: false });
    const ids = p.options.map((o) => o.id);
    const phone = { id: 'opt-phone', label: 'P9' }; // another device's option, not yet read by the agent
    await writtenElsewhere(t, 'property_def', p.id, { options: JSON.stringify([...p.options, phone]) });
    expect(
      await run('update_property', { id: p.id, add: ['P0'], relabel: [{ id: ids[0]!, label: 'Urgent' }] }),
    ).toMatchObject({ kind: 'done' });
    const after = propertyByKey(await t.schema(), 'priority', { flagged: false }).options.map((o) => o.label);
    expect(after[0]).toBe('Urgent');
    expect(after).toContain('P9');
    expect(after.at(-1)).toBe('P0');
    expect(await run('update_property', { id: p.id, order: ids })).toMatchObject({
      reason: 'input',
      text: 'Give order as every option’s id, each once, as list_properties lists them.',
    }); // the phone's option is missing from it
  });

  it('[AGENT-41] another kind of property, an unknown option, or nothing to change is refused', async () => {
    const { t, run } = await setUp();
    await addMockProperties(t);
    const s = await t.schema();
    const text = s.properties.find((q) => q.type !== 'select' && q.type !== 'multi_select')!;
    expect(await run('update_property', { id: text.id, add: ['x'] })).toMatchObject({ reason: 'input' });
    const p = propertyByKey(s, 'priority', { flagged: false });
    expect(await run('update_property', { id: p.id, relabel: [{ id: 'nope', label: 'x' }] })).toMatchObject({
      reason: 'input',
      text: 'There is no option nope: list_properties lists each one’s id.',
    });
    expect(await run('update_property', { id: p.id })).toMatchObject({ reason: 'input' });
  });
});
