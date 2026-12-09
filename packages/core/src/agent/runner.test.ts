// [AGENT-20] The agent's runner: one queue, and the repairs after each change it hears (ADR 250 decisions 11 and 16).
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import type { AgentStep } from '../commands/describe-step';
import type { CoreContext } from '../context';
import { maintenance, NO_REPAIRS } from '../maintenance';
import { parseFilter } from '@cinnabar/filter';
import { createTask, updateTasks } from '../operations/tasks';
import { createView } from '../operations/views';
import { getView, seedNewAccount } from '../views';
import { getTask, type Schema } from '../query';
import { localIsoDate } from '../clock';
import { HOME_TIME_ZONE_SETTING, HOME_ZONE_NEEDED_TEXT } from '../settings';
import { settingId } from '../ids';
import {
  committedLocally,
  runOp,
  createTestCore,
  receivedFromNewer,
  storedRows,
  startedAgentRunner,
  TEST_STEPS,
  writtenElsewhere,
  type TestCore,
} from '../testing';
import type { Tx } from '../tx';
import { ceilingUsed } from './ceiling';
import { NEWER_DATA_TEXT } from './gate';
import { ALREADY_DONE } from './retry';
import { refused } from './checks';
import { ANSWER_NOT_KEPT_LINE, createAgentRunner, JOB_FAILED_LINE, type AgentToken, type StepResult } from './runner';
import { dropStep, listSteps } from './undo-list';

/** A runner over `t`'s storage, its warnings kept. */
function runnerOn(t: TestCore) {
  const warnings: string[] = [];
  const runner = createAgentRunner({
    storage: t.storage,
    clock: t.ctx.clock,
    logger: { warn: (m, data) => void warnings.push(`${m} ${JSON.stringify(data)}`) },
    report: (line) => void warnings.push(JSON.stringify(line)),
    steps: TEST_STEPS,
  });
  return { runner, warnings };
}

/** [AGENT-15] A runner over `t` whose account has a home time zone, started, so its steps may write. */
async function steppingOn(t: TestCore) {
  const warnings: string[] = [];
  const runner = await startedAgentRunner(t, {
    steps: TEST_STEPS,
    warn: (m, data) => void warnings.push(`${m} ${JSON.stringify(data)}`),
  });
  return { runner, warnings };
}

/** A cycle between two tasks, as sync can bring one ([TREE-09]): what a repair undoes. */
async function cycleArrives(t: TestCore): Promise<void> {
  const a = await t.task({ title: 'a' });
  const b = await t.task({ title: 'b', parentId: a });
  await writtenElsewhere(t, 'task', a, { parent_id: b });
}

/** `t`'s storage, but the repairs' reads fail (with task text in their message) until `mend`. */
function failingRepairs(t: TestCore): { storage: TestCore['storage']; mend: () => void } {
  let failing = true;
  const storage = {
    ...t.storage,
    query: (q: Parameters<TestCore['storage']['query']>[0]) =>
      // arch-exception(test-storage): a repair's read made to fail, which only a storage that stands in the way can do
      failing && /parent_id/.test(q.sql)
        ? Promise.reject(new Error('“Plan trip” couldn’t be read'))
        : // arch-exception(test-storage): as above: every other read passes through
          t.storage.query(q),
  } as TestCore['storage'];
  return { storage, mend: () => void (failing = false) };
}

describe('[AGENT-20] the repairs after a change heard', () => {
  it('[AGENT-20] [SYNC-03] a change from elsewhere is repaired by the runner, in a job of its own', async () => {
    const t = createTestCore();
    const { runner, warnings } = runnerOn(t);
    runner.start();
    await cycleArrives(t);
    await runner.settled();
    expect(await maintenance(t.ctx)).toEqual(NO_REPAIRS); // nothing left: the runner repaired it
    expect(warnings.filter((w) => w.includes('failed'))).toEqual([]);
  });

  it('[AGENT-20] while the account holds newer data, nothing is repaired', async () => {
    const t = createTestCore();
    const { runner } = runnerOn(t);
    runner.start();
    receivedFromNewer(t, { table: 'task', id: await t.task({ title: 'Plan trip' }), column: 'flavour', value: 'mint' });
    await cycleArrives(t);
    await runner.settled();
    expect((await maintenance(t.ctx)).cycles).toHaveLength(1); // still there for this version's own repair to find
  });

  it('[AGENT-20] a repair that fails is reported by its job’s name, without its message, and the next change is repaired', async () => {
    const t = createTestCore();
    const { storage, mend } = failingRepairs(t);
    const reported: [unknown, unknown][] = [];
    const warnings: string[] = [];
    const runner = createAgentRunner({
      storage,
      clock: t.ctx.clock,
      logger: { warn: (m) => void warnings.push(m) },
      report: (line, error) => void reported.push([line, error]),
    });
    runner.start();
    await runner.settled();
    // its own line, in code words, with the error itself for the machine to name by its kind ([SYNC-09])
    expect(reported[0]).toEqual([{ line: JOB_FAILED_LINE, job: 'Repair the account' }, expect.any(Error)]);
    expect(warnings).toEqual([]); // core's logger, whose warnings may quote task text, hears none of it
    mend();
    await cycleArrives(t);
    await runner.settled();
    expect(await maintenance(t.ctx)).toEqual(NO_REPAIRS);
  });
});

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'assistant', ceiling: 100 };

/** `update_task` setting a do date on `ids`, as the tool will run it. */
const dated =
  (ids: readonly string[], titles: readonly string[] = ['T'], do_date: string | null = FIXTURE_TODAY) =>
  async (tx: Tx, ctx: CoreContext, schema: Schema): Promise<AgentStep> => {
    await updateTasks(tx, ctx, schema, { ids, patch: { do_date } });
    return { kind: 'changed', ids, fields: ['do_date'], titles };
  };

/** `n` characters of varied text, as a note holds (a run of one letter encodes smaller than its length). */
const prose = (n: number): string =>
  Array.from({ length: n }, (_, i) => 'abcdefghijklmnopqrstuvwxyz '[(i * 7919) % 27]).join('');

/** A step setting the notes of tasks `ids`. */
const noted =
  (ids: readonly string[], notes: string | null) =>
  async (tx: Tx, ctx: CoreContext, schema: Schema): Promise<AgentStep> => {
    await updateTasks(tx, ctx, schema, { ids, patch: { notes } });
    return { kind: 'changed', ids, fields: ['notes'], titles: ['A'] };
  };

const doDate = async (t: TestCore, id: string) => (await getTask(t.ctx, await t.schema(), id))?.do_date ?? null;
const localRows = async (t: TestCore) =>
  (await storedRows(t, '_agent_step')).length + (await storedRows(t, '_agent_done')).length;

describe('[AGENT-27] a step', () => {
  it('[AGENT-27] [AGENT-25] [AGENT-06] a write is one step, signed with its token, kept for undo with the label its toast shows, counted', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const ids = [await t.task({ title: 'A' }), await t.task({ title: 'B' })];
    const r = await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated(ids, ['A', 'B']));
    expect(r).toMatchObject({ kind: 'done', tasks: 2 });
    if (r.kind !== 'done') return;
    expect(await doDate(t, ids[0]!)).toBe(FIXTURE_TODAY);
    expect((await storedRows(t, 'task', { id: ids[0]! }))[0]?.updated_by).toBe('agent:Hermes');
    expect(r.toast).toEqual({ message: r.label, undo: true }); // the label the undo list keeps is the toast's
    const [step] = await listSteps(t.ctx, hermes.id);
    expect(step).toMatchObject({ id: r.stepId, kind: 'step', label: r.label });
    expect((await ceilingUsed(t.ctx, hermes.id)).tasks).toBe(2);
  });

  it('[AGENT-27] [AGENT-06] each request has a context of its own: two tokens’ steps, decisions included, signed each with its own name', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const [a, b] = [await t.task({ title: 'A' }), await t.task({ title: 'B' })];
    const tag =
      (id: string) =>
      async (tx: Tx, ctx: CoreContext, schema: Schema): Promise<AgentStep> => {
        await updateTasks(tx, ctx, schema, { ids: [id], patch: { tags: { add: ['home'] } } }); // a tag added is a decision ([DATA-63])
        return { kind: 'changed', ids: [id], fields: ['tags'], titles: ['A'] };
      };
    await runner.step(hermes, { tool: 'update_task' }, tag(a));
    await runner.step({ ...hermes, id: 'tok-claude', name: 'Claude' }, { tool: 'update_task' }, tag(b));
    expect((await storedRows(t, 'task', { id: a }))[0]?.updated_by).toBe('agent:Hermes');
    expect((await storedRows(t, 'task', { id: b }))[0]?.updated_by).toBe('agent:Claude');
  });

  it('[AGENT-27] a step that wrote nothing is no step to undo; its request is still kept for a retry', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A', do_date: FIXTURE_TODAY });
    const r = await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]));
    expect(r).toMatchObject({ kind: 'done', stepId: null, tasks: 0 });
    expect(await listSteps(t.ctx, hermes.id)).toEqual([]);
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]))).toMatchObject({
      kind: 'answered',
    });
    await runner.step(hermes, { tool: 'update_task' }, dated([id])); // no request, no task: nothing kept at all
    expect(await storedRows(t, '_agent_done')).toHaveLength(1);
  });

  it('[AGENT-27] [AGENT-24] its toast is made after the commit: a new task a view can’t hold names where it went', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx); // the Inbox, where it goes instead
    const { runner } = await steppingOn(t);
    const filter = parseFilter('open & title contains "bank"', { properties: [] });
    if (!filter.ok) throw new Error(filter.error.message);
    const bank = await runOp(t, createView, { pinned: true, name: 'Mentions the bank', filter: filter.filter });
    const r = await runner.step(hermes, { tool: 'create_task' }, async (tx, ctx, schema) => {
      const v = await getView(ctx, bank);
      const made = await createTask(tx, ctx, schema, { title: 'Call the plumber', viewId: v.id });
      return { kind: 'created', id: made.id, title: 'Call the plumber', inboxInstead: made.inboxInstead, view: v };
    });
    expect(r).toMatchObject({
      kind: 'done',
      toast: { message: 'Added to Inbox: Mentions the bank can’t hold new tasks' },
    });
  });

  it('[AGENT-20] steps run one at a time in the order asked; an operation’s error is its caller’s, and the next runs', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    const order: string[] = [];
    const slow = runner.step(hermes, { tool: 'update_task' }, async (tx, ctx, schema) => {
      await new Promise((r) => setTimeout(r, 20));
      order.push('first');
      return dated([id])(tx, ctx, schema);
    });
    const failing = runner.step(hermes, { tool: 'update_task' }, async () => {
      order.push('second');
      throw new Error('no such task');
    });
    const third = runner.step(hermes, { tool: 'update_task' }, async (tx, ctx, schema) => {
      order.push('third');
      return dated([id], ['A'], null)(tx, ctx, schema);
    });
    await expect(failing).rejects.toThrow('no such task');
    expect([(await slow)?.kind, (await third)?.kind]).toEqual(['done', 'done']);
    expect(order).toEqual(['first', 'second', 'third']);
    expect(await doDate(t, id)).toBeNull();
    expect(await localRows(t)).toBe(4); // the two steps' rows and counts: the failed one kept nothing
  });
});

describe('[AGENT-27] each check refuses with nothing written', () => {
  const nothingWritten = async (t: TestCore, id: string, r: StepResult, reason: string) => {
    expect(r).toMatchObject({ kind: 'refused', reason });
    expect(await doDate(t, id)).toBeNull();
    expect(await localRows(t)).toBe(0);
  };

  it('[AGENT-29] [AGENT-27] a tool outside the token’s preset', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    const r = await runner.step({ ...hermes, preset: 'look' }, { tool: 'update_task', requestId: 'r1' }, dated([id]));
    await nothingWritten(t, id, r, 'preset');
    expect(r).toMatchObject({ text: 'This token’s preset, Look, doesn’t include update_task: it needs Assistant.' });
  });

  it('[AGENT-15] [AGENT-27] while the account has no home time zone, every write and undo, before a retry’s answer', async () => {
    const t = createTestCore();
    const { runner } = runnerOn(t);
    runner.start(); // the account has no home time zone: its clock is the machine's, its tools refuse
    await runner.settled();
    const id = await t.task({ title: 'A' });
    await nothingWritten(
      t,
      id,
      await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id])),
      'home-zone',
    );
    expect(await runner.undo(hermes, { requestId: 'r2' })).toEqual({
      kind: 'refused',
      reason: 'home-zone',
      text: HOME_ZONE_NEEDED_TEXT,
    });
    expect(await runner.undoForPerson(hermes)).toEqual({
      kind: 'refused',
      reason: 'home-zone',
      text: HOME_ZONE_NEEDED_TEXT,
    });
    // the preset is checked first: its refusal says what the token can never do, whatever the account's zone
    expect(await runner.step({ ...hermes, preset: 'look' }, { tool: 'update_task' }, dated([id]))).toMatchObject({
      reason: 'preset',
    });
  });

  it('[AGENT-04] [AGENT-23] [AGENT-27] a step’s own refusal (a choice, a stale field): its writes rolled back, no answer kept, the same request_id free', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    const choice = async (tx: Tx, ctx: CoreContext, schema: Schema) => {
      await updateTasks(tx, ctx, schema, { ids: [id], patch: { do_date: FIXTURE_TODAY } }); // written, then taken back
      return refused('choice', 'Call again with subtasks.', { ids: [id] });
    };
    const r = await runner.step(hermes, { tool: 'complete_task', requestId: 'r1' }, choice);
    await nothingWritten(t, id, r, 'choice');
    expect(r).toMatchObject({ text: 'Call again with subtasks.', ids: [id] });
    const stale = async () =>
      refused('stale', 'Changed since you read it.', { stale: [{ id, field: 'title', current: 'A' }] });
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, stale)).toMatchObject({
      reason: 'stale',
    });
    expect(await localRows(t)).toBe(0);
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]))).toMatchObject({
      kind: 'done',
    });
    expect(await doDate(t, id)).toBe(FIXTURE_TODAY);
  });

  it('[AGENT-27] a tool with no step is no write: the caller’s error, nothing written', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    await expect(runner.step(hermes, { tool: 'get_task' }, dated([]))).rejects.toThrow('get_task is no write tool.');
    expect(await localRows(t)).toBe(0);
  });

  it('[AGENT-21] [AGENT-27] while the account holds newer data, every write', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    receivedFromNewer(t, { table: 'task', id, column: 'flavour', value: 'mint' });
    const r = await runner.step(hermes, { tool: 'update_task' }, dated([id]));
    await nothingWritten(t, id, r, 'newer');
    expect(r).toMatchObject({ text: NEWER_DATA_TEXT });
    expect(NEWER_DATA_TEXT).toBe('Update me: this account has data from a newer Cinnabar.');
  });

  it('[AGENT-21] [AGENT-27] a write touching a value this version can’t read; another task’s write goes through', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const [id, other] = [await t.task({ title: 'A' }), await t.task({ title: 'B' })];
    await writtenElsewhere(t, 'task', id, { status: 'blocked' }); // a status a newer version knows
    await nothingWritten(t, id, await runner.step(hermes, { tool: 'update_task' }, dated([id])), 'newer');
    expect(await runner.step(hermes, { tool: 'update_task' }, dated([other]))).toMatchObject({ kind: 'done' });
  });

  it('[AGENT-21] [AGENT-27] newer data that arrives while the operation runs: refused at the commit', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    const r = await runner.step(hermes, { tool: 'update_task' }, async (tx, ctx, schema) => {
      const step = await dated([id])(tx, ctx, schema);
      receivedFromNewer(t, { table: 'task', id, column: 'flavour', value: 'mint' }); // sync, during the step
      return step;
    });
    await nothingWritten(t, id, r, 'newer');
  });

  it('[AGENT-30] [AGENT-27] past the ceiling, with its numbers; allowed once it runs and counts; a call refused keeps no answer', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const ids = [await t.task({ title: 'A' }), await t.task({ title: 'B' }), await t.task({ title: 'C' })];
    const small = { ...hermes, ceiling: 2 };
    const r = await runner.step(small, { tool: 'update_task', requestId: 'r1' }, dated(ids));
    await nothingWritten(t, ids[0]!, r, 'ceiling');
    expect(r).toMatchObject({
      text: 'This would change 3 tasks; this token can change 2 more this hour (its ceiling is 2).',
      ceiling: { step: { tasks: 3 }, tasks: { remaining: 2 } },
    });
    const allowed = await runner.step(
      small,
      { tool: 'update_task', requestId: 'r1', allowed: { tasks: 1000, bytes: 1_000_000 } },
      dated(ids),
    );
    expect(allowed).toMatchObject({ kind: 'done', tasks: 3 }); // the same request, refused before, runs now
    expect((await ceilingUsed(t.ctx, small.id)).tasks).toBe(3);
    expect(await runner.step(small, { tool: 'update_task' }, dated(ids))).toMatchObject({ kind: 'done', tasks: 0 }); // past it, changing nothing
  });

  it('[AGENT-45] a token’s steps are bounded in the bytes they add: refused past its byte limit, nothing written; allowed once for those bytes, it runs and counts them', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    const small = { ...hermes, ceiling: 1 }; // 10,000 bytes an hour
    const r = await runner.step(small, { tool: 'update_task' }, noted([id], prose(12_000)));
    await nothingWritten(t, id, r, 'ceiling');
    if (r.kind !== 'refused' || !('ceiling' in r) || !r.ceiling) throw new Error(JSON.stringify(r));
    expect(r.ceiling).toMatchObject({ step: { tasks: 1 }, tasks: undefined, bytes: { remaining: 10_000 } });
    expect(r.ceiling.step.bytes).toBeGreaterThan(12_000);
    expect(r.text).toMatch(
      /^This would add [\d,]+ bytes; this token can add 10,000 more this hour \(its byte limit is 10,000\)\.$/,
    );
    const allowed = await runner.step(
      small,
      { tool: 'update_task', allowed: r.ceiling.step },
      noted([id], prose(12_000)),
    );
    if (allowed.kind !== 'done') throw new Error(JSON.stringify(allowed));
    // what it counted: its changes as storage measures them, and the undo that would write the notes back
    const undoing = allowed.set.rows.map((row) => ({
      type: 'update' as const,
      table: row.table,
      id: row.id,
      values: Object.fromEntries(Object.keys(row.after).map((c) => [c, row.original[c] ?? null])),
    }));
    expect(allowed.bytes).toBe(t.storage.syncBytes(allowed.set.forward) + t.storage.syncBytes(undoing));
    expect(await ceilingUsed(t.ctx, small.id)).toEqual({ tasks: 1, bytes: allowed.bytes });
    await runner.undo(small, {}); // undo gives no count back
    expect(await ceilingUsed(t.ctx, small.id)).toEqual({ tasks: 1, bytes: allowed.bytes });
  });

  it('[AGENT-45] clearing a long note counts the bytes its undo writes back, so clearing and undoing again and again is bounded', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    await runOp(t, updateTasks, { ids: [id], patch: { notes: prose(6_000) } }); // the person's long note
    const token = { ...hermes, ceiling: 1 };
    const cleared = await runner.step(token, { tool: 'update_task' }, noted([id], null));
    expect(cleared).toMatchObject({ kind: 'done' });
    if (cleared.kind !== 'done') return;
    expect(cleared.bytes).toBeGreaterThan(6_000);
    await runner.undo(token, {});
    expect(await runner.step(token, { tool: 'update_task' }, noted([id], null))).toMatchObject({
      kind: 'refused',
      reason: 'ceiling',
    }); // the second clearing would pass 10,000 bytes: asked, not done
  });

  it('[AGENT-27] the order of the checks: a preset over a stored answer, a stored answer over newer data, newer values over the ceiling', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const [id, other] = [await t.task({ title: 'A' }), await t.task({ title: 'B' })];
    await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]));
    expect(
      await runner.step({ ...hermes, preset: 'look' }, { tool: 'update_task', requestId: 'r1' }, dated([id])),
    ).toMatchObject({ reason: 'preset' });
    await writtenElsewhere(t, 'task', other, { status: 'blocked' });
    expect(await runner.step({ ...hermes, ceiling: 0 }, { tool: 'update_task' }, dated([other]))).toMatchObject({
      reason: 'newer',
    });
    receivedFromNewer(t, { table: 'task', id, column: 'flavour', value: 'mint' });
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]))).toMatchObject({
      kind: 'answered',
    });
  });
});

describe('[AGENT-26] [AGENT-27] a retry', () => {
  it('[AGENT-26] [AGENT-27] the same request_id answers again and writes nothing, after an undo too; another tool’s is refused', async () => {
    const t = createTestCore();
    const { runner } = await steppingOn(t);
    const id = await t.task({ title: 'A' });
    const first = await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]));
    await writtenElsewhere(t, 'task', id, { do_date: null }); // changed since, as the person might
    const again = await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]));
    if (first.kind !== 'done') throw new Error('the first call wrote');
    expect(again).toEqual({
      kind: 'answered',
      kept: { stepId: first.stepId, label: first.label, toast: first.toast, changed: { tasks: [id], views: [] } },
    });
    expect(await doDate(t, id)).toBeNull(); // not written again
    if (first.kind === 'done') await committedLocally(t, dropStep(first.stepId!)); // taken back
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]))).toMatchObject({
      kind: 'answered',
    });
    expect(await runner.step(hermes, { tool: 'complete_task', requestId: 'r1' }, dated([id]))).toMatchObject({
      reason: 'request',
      text: 'This request_id was used for update_task.',
    });
  });

  it('[AGENT-27] an answer that couldn’t be kept: the step stands, is logged, and its retry says it was done', async () => {
    const t = createTestCore();
    const storage = {
      ...t.storage,
      // arch-exception(test-storage): the answer's write made to fail after the step's commit, as only storage can
      mutate: (ops: Parameters<TestCore['storage']['mutate']>[0]) =>
        ops.some(
          (op) =>
            op.type === 'upsert' && op.table === '_agent_done' && 'answer' in op.values && op.values.answer !== null,
        )
          ? Promise.reject(new Error('disk full'))
          : t.storage.mutate(ops), // arch-exception(test-storage): as above: every other write passes through
    } as TestCore['storage'];
    const warnings: string[] = [];
    const reported: [unknown, unknown][] = [];
    const runner = await startedAgentRunner(t, {
      steps: TEST_STEPS,
      storage,
      warn: (m) => void warnings.push(m),
      report: (line, error) => void reported.push([line, error]),
    });
    const id = await t.task({ title: 'A' });
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]))).toMatchObject({
      kind: 'done',
    });
    // reported as the runner's own line, with its tool and the error itself; core's logger, which the agent strips of
    // its words, hears nothing
    expect(reported).toEqual([[{ line: ANSWER_NOT_KEPT_LINE, tool: 'update_task' }, new Error('disk full')]]);
    expect(warnings).toEqual([]);
    // an undo's answer, lost the same way, is reported the same way
    await runner.undo(hermes, { requestId: 'r2' });
    expect(reported.at(-1)).toEqual([{ line: ANSWER_NOT_KEPT_LINE, tool: 'undo' }, new Error('disk full')]);
    expect(warnings).toEqual([]);
    expect(await runner.step(hermes, { tool: 'update_task', requestId: 'r1' }, dated([id]))).toEqual({
      kind: 'answered',
      kept: null,
    });
    expect(ALREADY_DONE).toBe('Already done; its answer can’t be read.');
  });
});

describe('[AGENT-15] the agent’s clock', () => {
  /** The home time zone as another device sets it: a synced setting row, its value JSON. */
  const zoneArrives = (t: TestCore, zone: string) =>
    writtenElsewhere(t, 'setting', settingId(t.ctx, HOME_TIME_ZONE_SETTING), {
      key: HOME_TIME_ZONE_SETTING,
      value: JSON.stringify(zone),
      isDeleted: 0,
    });

  it('[AGENT-15] is in the machine’s zone while the account has no home time zone', async () => {
    const t = createTestCore();
    const { runner } = runnerOn(t);
    runner.start();
    await runner.settled();
    expect(runner.zone()).toBeNull();
    expect(await runner.read(async (ctx) => ctx.clock.timeZone, 'Read the zone')).toBe(t.ctx.clock.timeZone);
  });

  it('[AGENT-15] is in the home time zone from the start, read before the start’s repairs', async () => {
    const t = createTestCore();
    await zoneArrives(t, 'Asia/Kolkata');
    const zones: string[] = [];
    const { runner } = runnerOn({
      ...t,
      storage: {
        ...t.storage,
        // arch-exception(test-storage): which zone the start's repairs read the account in, seen at their first read
        query: (q) => (/FROM task\b/.test(q.sql) && zones.push(clockZone()), t.storage.query(q)),
      } as TestCore['storage'],
    });
    const clockZone = () => runner.zone() ?? 'none';
    runner.start();
    await runner.settled();
    expect(runner.zone()).toBe('Asia/Kolkata');
    expect(zones[0]).toBe('Asia/Kolkata');
  });

  it('[AGENT-15] moves to a home time zone set on another device, before that change’s repairs', async () => {
    const t = createTestCore();
    const zones: string[] = [];
    const { runner } = runnerOn({
      ...t,
      storage: {
        ...t.storage,
        // arch-exception(test-storage): which zone each repair reads the account in, seen at its first read of the tasks
        query: (q) => (/FROM task\b/.test(q.sql) && zones.push(runner.zone() ?? 'none'), t.storage.query(q)),
      } as TestCore['storage'],
    });
    runner.start();
    await runner.settled();
    zones.length = 0;
    await zoneArrives(t, 'America/Los_Angeles');
    await runner.settled();
    expect(zones[0]).toBe('America/Los_Angeles'); // the change's repairs already in it
    expect(await runner.read(async (ctx) => [ctx.clock.timeZone, ctx.clock.today()], 'Read the zone')).toEqual([
      'America/Los_Angeles',
      localIsoDate(t.ctx.clock.now(), 'America/Los_Angeles'),
    ]);
  });
});

describe('[AGENT-20] a read in the agent’s queue', () => {
  it('[AGENT-20] runs after the repair a change queued before it, so it never sees one half done', async () => {
    const t = createTestCore();
    const { runner } = runnerOn(t);
    runner.start();
    await runner.settled();
    await cycleArrives(t); // its repair is queued now
    const left = await runner.read(async (ctx) => (await maintenance(ctx)).cycles.length, 'Read the cycles');
    expect(left).toBe(0);
  });

  it('[AGENT-20] passes its error to its caller, and the queue goes on', async () => {
    const t = createTestCore();
    const { runner, warnings } = runnerOn(t);
    runner.start();
    await expect(runner.read(() => Promise.reject(new Error('no')), 'Read nothing')).rejects.toThrow('no');
    expect(await runner.read(async () => 1, 'Read one')).toBe(1);
    expect(warnings.filter((w) => w.includes('Read nothing'))).toEqual([]);
  });
});
