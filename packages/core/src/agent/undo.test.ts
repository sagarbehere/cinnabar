// [AGENT-28] The agent's `undo`, through its runner (ADR 250 decision 9, Amendment 2 point 5).
import { describe, expect, it } from 'vitest';
import type { AgentStep } from '../commands/describe-step';
import type { CoreContext } from '../context';
import { updateTasks } from '../operations/tasks';
import { getTask, type Schema } from '../query';
import {
  committedLocally,
  createTestCore,
  receivedFromNewer,
  storedRows,
  writtenElsewhere,
  type TestCore,
  startedAgentRunner,
  TEST_STEPS,
} from '../testing';
import type { Tx } from '../tx';
import { ceilingUsed } from './ceiling';
import type { AgentToken } from './runner';
import { NEWER_STEP, NOTHING_TO_UNDO, UNREADABLE_STEP, undoPreviewHeading, undoPreviewLines } from './undo';
import { UNDO_PREVIEW_TEXT } from './words';
import { listSteps } from './undo-list';

const ada: AgentToken = { id: 'tok-ada', name: 'Ada', preset: 'capture-and-more', ceiling: 100 };
const token = { ...ada, preset: 'assistant' };

/** A runner over `t`'s storage and `t` itself, its storage's writes counted. */
async function setUp(t = createTestCore()) {
  return { t, runner: await startedAgentRunner(t, { steps: TEST_STEPS }) };
}

/** `update_task` renaming `id`, as the tool will run it: one step whose label is "Edited “<title>”". */
const rename =
  (id: string, title: string) =>
  async (tx: Tx, ctx: CoreContext, schema: Schema): Promise<AgentStep> => {
    await updateTasks(tx, ctx, schema, { ids: [id], patch: { title } });
    return { kind: 'changed', ids: [id], fields: ['title'], titles: [title] };
  };

const titleOf = async (t: TestCore, id: string) => (await getTask(t.ctx, await t.schema(), id))?.title;
const undo = {};

/** Three steps renaming one task A → B → C → D. */
async function threeSteps(s: Awaited<ReturnType<typeof setUp>>) {
  const id = await s.t.task({ title: 'A' });
  for (const title of ['B', 'C', 'D']) await s.runner.step(token, { tool: 'update_task' }, rename(id, title));
  return id;
}

describe('[AGENT-28] undo', () => {
  it('[AGENT-28] takes back the last n steps, newest first, each in the app’s words; they leave the list; not counted', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    const used = await ceilingUsed(s.t.ctx, token.id);
    const labels = (await listSteps(s.t.ctx, token.id, 2)).map((x) => (x.kind === 'step' ? x.label : ''));
    expect(await s.runner.undo(token, undo, { n: 2 })).toEqual({
      kind: 'undone',
      lines: labels.map((label) => `${label}: undone.`),
      changed: { tasks: [id], views: [] }, // [AGENT-07] what its reverts wrote, once
    });
    expect(await titleOf(s.t, id)).toBe('B');
    expect((await listSteps(s.t.ctx, token.id)).length).toBe(1);
    expect(await ceilingUsed(s.t.ctx, token.id)).toEqual(used);
  });

  it('[AGENT-28] [CMD-46] a row changed since is kept and said; a step it can’t take back at all leaves the list and ends the call', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    await writtenElsewhere(s.t, 'task', id, { title: 'Mine' }); // the person's later edit
    const r = await s.runner.undo(token, undo, { n: 3 });
    expect(r).toMatchObject({
      kind: 'undone',
      lines: [expect.stringMatching(/: can’t be undone, it changed since\.$/)],
    });
    expect(await titleOf(s.t, id)).toBe('Mine');
    expect((await listSteps(s.t.ctx, token.id)).length).toBe(2); // the older two stay, for a later call
  });

  it('[AGENT-28] a step a newer version stored stays and ends the call; one that can’t be read is removed and ends it', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    const [newest, middle] = await listSteps(s.t.ctx, token.id);
    await committedLocally(s.t, {
      type: 'upsert',
      table: '_agent_step',
      id: newest!.id,
      values: { body: '{"form":99}' },
    });
    expect(await s.runner.undo(token, undo, { n: 3, dryRun: true })).toEqual({
      kind: 'preview',
      steps: [{ label: null, kind: 'newer' }], // where the call stops: the steps after it are never reached
    });
    expect(await s.runner.undo(token, { requestId: 'r1' }, { n: 3 })).toEqual({
      kind: 'undone',
      lines: [NEWER_STEP],
      changed: { tasks: [], views: [] },
    });
    expect(await titleOf(s.t, id)).toBe('D');
    expect(await storedRows(s.t, '_agent_done')).toHaveLength(3); // the three steps' own: the refused undo kept none
    await committedLocally(s.t, { type: 'upsert', table: '_agent_step', id: newest!.id, values: { body: 'damaged' } });
    expect(await s.runner.undo(token, undo, { n: 3 })).toEqual({
      kind: 'undone',
      lines: [UNREADABLE_STEP],
      changed: { tasks: [], views: [] },
    });
    expect((await listSteps(s.t.ctx, token.id)).map((x) => x.id)[0]).toBe(middle!.id);
  });

  it('[AGENT-28] a dry run lists what the call would take back and writes nothing; n must be 1 or more', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    const before = [(await storedRows(s.t, '_agent_step')).length, (await storedRows(s.t, '_agent_done')).length];
    const preview = await s.runner.undo(token, { requestId: 'r1' }, { n: 2, dryRun: true });
    expect(preview).toMatchObject({ kind: 'preview', steps: [{ kind: 'step' }, { kind: 'step' }] });
    expect([(await storedRows(s.t, '_agent_step')).length, (await storedRows(s.t, '_agent_done')).length]).toEqual(
      before,
    );
    expect(await titleOf(s.t, id)).toBe('D');
    for (const n of [0, -1, 1.5])
      expect(await s.runner.undo(token, undo, { n })).toMatchObject({ kind: 'refused', reason: 'input' });
    expect(await titleOf(s.t, id)).toBe('D');
  });

  it('[AGENT-28] a retry writes nothing more, after part of the call too; nothing to undo keeps no answer', async () => {
    const s = await setUp();
    expect(await s.runner.undo(token, { requestId: 'r0' })).toEqual({
      kind: 'undone',
      lines: [NOTHING_TO_UNDO],
      changed: { tasks: [], views: [] },
    });
    expect(await storedRows(s.t, '_agent_done')).toHaveLength(0);
    const id = await threeSteps(s);
    await s.runner.undo(token, { requestId: 'r1' });
    expect(await s.runner.undo(token, { requestId: 'r1' })).toMatchObject({ kind: 'answered' });
    expect(await titleOf(s.t, id)).toBe('C');
  });

  it('[AGENT-28] [AGENT-21] works while the account holds newer data, which refuses every other write', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    receivedFromNewer(s.t, { table: 'task', id, column: 'flavour', value: 'mint' });
    expect(await s.runner.step(token, { tool: 'update_task' }, rename(id, 'E'))).toMatchObject({
      reason: 'newer',
    });
    expect(await s.runner.undo(token, undo)).toMatchObject({ kind: 'undone' });
    expect(await titleOf(s.t, id)).toBe('C');
  });

  it('[AGENT-28] [AGENT-29] a token undoes only its own steps, and only with a preset that allows it', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    const other = { ...token, id: 'tok-bob', name: 'Bob' };
    expect(await s.runner.undo(other, undo)).toEqual({
      kind: 'undone',
      lines: [NOTHING_TO_UNDO],
      changed: { tasks: [], views: [] },
    });
    expect(await s.runner.undo({ ...token, preset: 'look' }, undo)).toMatchObject({ reason: 'preset' });
    expect(await s.runner.undo(ada, undo)).toMatchObject({ reason: 'preset' }); // a preset it can't read allows nothing
    expect(await titleOf(s.t, id)).toBe('D');
  });

  it('[AGENT-28] the person’s undo: any preset, even one it can’t read; a dry run; no answer kept; n must be 1 or more', async () => {
    const s = await setUp();
    const id = await threeSteps(s);
    const done = async () => (await storedRows(s.t, '_agent_done')).length;
    const before = await done();
    expect(await s.runner.undoForPerson({ ...token, preset: 'look' }, { n: 2, dryRun: true })).toMatchObject({
      kind: 'preview',
      steps: [{ kind: 'step' }, { kind: 'step' }],
    });
    expect(await titleOf(s.t, id)).toBe('D');
    expect(await s.runner.undoForPerson({ ...token, preset: 'look' })).toMatchObject({ kind: 'undone' });
    expect(await s.runner.undoForPerson(ada, { n: 2 })).toMatchObject({ kind: 'undone' }); // a preset it can't read
    expect(await titleOf(s.t, id)).toBe('A');
    expect(await done()).toBe(before); // no request_id: no answer kept
    for (const n of [0, -1, 1.5])
      expect(await s.runner.undoForPerson(token, { n })).toMatchObject({ kind: 'refused', reason: 'input' });
  });

  it('[AGENT-28] a call stopped between its commits: the steps undone stay undone, the rest stay listed, its retry says it was done', async () => {
    const t = createTestCore();
    let commits = 0;
    const storage = {
      ...t.storage,
      // arch-exception(test-storage): the second of an undo's commits made to fail, as only a storage in the way can
      mutate: (ops: Parameters<TestCore['storage']['mutate']>[0]) =>
        ops.some((op) => op.type === 'delete' && op.table === '_agent_step') && ++commits === 2
          ? Promise.reject(new Error('the agent stopped'))
          : t.storage.mutate(ops), // arch-exception(test-storage): as above: every other write passes through
    } as TestCore['storage'];
    const s = { t, runner: await startedAgentRunner(t, { steps: TEST_STEPS, storage }) };
    const id = await threeSteps(s);
    await expect(s.runner.undo(token, { requestId: 'r1' }, { n: 3 })).rejects.toThrow('the agent stopped');
    expect(await titleOf(t, id)).toBe('C');
    expect((await listSteps(t.ctx, token.id)).length).toBe(2);
    expect(await s.runner.undo(token, { requestId: 'r1' }, { n: 3 })).toEqual({
      kind: 'answered',
      kept: null,
    });
  });
});

describe('[AGENT-28] a dry run in words', () => {
  it('[AGENT-28] none: "Nothing to undo."; else its heading, each step by its label, a newer or unreadable one by why it stops', () => {
    expect([undoPreviewHeading([]), undoPreviewLines([])]).toEqual([NOTHING_TO_UNDO, [NOTHING_TO_UNDO]]);
    const steps = [
      { kind: 'step' as const, label: 'Edited “Plan trip”' },
      { kind: 'newer' as const, label: null },
    ];
    expect(undoPreviewHeading(steps)).toBe(UNDO_PREVIEW_TEXT);
    expect(undoPreviewLines(steps)).toEqual([UNDO_PREVIEW_TEXT, '- Edited “Plan trip”', NEWER_STEP]);
    expect(undoPreviewLines([{ kind: 'unreadable', label: null }])).toEqual([UNDO_PREVIEW_TEXT, UNREADABLE_STEP]);
  });
});
