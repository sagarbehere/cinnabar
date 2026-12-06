// [AGENT-25] A token's undo list (ADR 250 decisions 9 and 15, Amendment 2 points 1 and 5).
import { createHash } from 'node:crypto';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { SCHEMA } from '@cinnabar/storage';
import type { LocalMutation, SqlValue } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../app-info';
import { completeTasks, updateTasks } from '../operations/tasks';
import { coreOn, createTestCore, movableClock, repeatStored, committedLocally, type TestCore } from '../testing';
import { inTx, type ChangeSet } from '../tx';
import { doneRow } from './ceiling';
import { BYTES_KEPT, STEPS_KEPT } from './kept';
import { storedAnswer, answerText } from './retry';
import { dropStep, forgetToken, listSteps, pruneSteps, STEP_FORM, stepBody, stepRow } from './undo-list';

const NOON = '2026-09-27T12:00:00.000Z';

/** A step's row as another version, damage or the runner left it. */
const stepAs = (id: string, values: Record<string, SqlValue>): LocalMutation => ({
  type: 'upsert',
  table: '_agent_step',
  id,
  values: {
    token: 'tok',
    at: NOON,
    seq: 1,
    body: stepBody('Edited', { forward: [], rows: [], completions: [] }),
    ...values,
  },
});

const ids = async (t: TestCore, token = 'tok') => (await listSteps(t.ctx, token)).map((s) => s.id);

describe('[AGENT-25] a step kept and read back', () => {
  it('[AGENT-25] a real step reads back whole: an update of an existing task and a completion with its done copies, its label and version', async () => {
    const t = createTestCore();
    const plain = await t.task({ title: 'Call bank', tags: ['home'] });
    const series = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await t.task({ title: 'Fill can', parentId: series });
    await repeatStored(t, series, 'FREQ=DAILY');
    const s = await t.schema();
    let row: LocalMutation | undefined;
    const set = await inTx(
      t.ctx,
      async (tx) => {
        await updateTasks(tx, t.ctx, s, { ids: [plain], patch: { title: 'Call the bank' } });
        await completeTasks(tx, t.ctx, s, { ids: [series], subtasks: 'all' });
      },
      { commitWith: async (seen) => [(row = await stepRow(t.ctx, 'tok', stepBody('Completed “Water plants”', seen)))] },
    );
    expect(set.completions.length).toBeGreaterThan(0);
    expect(set.rows.some((r) => !r.created && r.id === plain)).toBe(true);
    const [step] = await listSteps(t.ctx, 'tok');
    expect(step).toMatchObject({
      id: row!.id,
      seq: 1,
      kind: 'step',
      version: APP_VERSION,
      label: 'Completed “Water plants”',
    });
    expect(step!.kind === 'step' && step!.set).toEqual(JSON.parse(JSON.stringify(set)) as ChangeSet);
    const shape = { set: Object.keys(set).sort(), row: Object.keys(set.rows[0]!).sort() };
    expect(shape, 'the stored set’s shape changed: raise STEP_FORM in undo-list.ts and read the old form too').toEqual({
      set: ['completions', 'forward', 'rows'],
      row: ['after', 'created', 'id', 'original', 'table'],
    });
  });

  it('[AGENT-25] newest first by place, never by id or time; the next step goes above the highest; tokens apart', async () => {
    const t = createTestCore();
    // ids whose order runs against the places either way: by id up b, d, a, c; down d, c, b, a
    for (const [id, seq] of [
      ['b', 1],
      ['d', 2],
      ['a', 3],
      ['c', 4],
    ] as const)
      await committedLocally(t, stepAs(id, { seq }));
    await committedLocally(t, stepAs('e', { token: 'other', seq: 9 }));
    expect(await ids(t)).toEqual(['c', 'a', 'd', 'b']);
    expect((await listSteps(t.ctx, 'tok', 2)).map((s) => s.id)).toEqual(['c', 'a']);
    expect((await stepRow(t.ctx, 'tok', 'x')).values).toMatchObject({ seq: 5, token: 'tok' });
    expect((await stepRow(t.ctx, 'new', 'x')).values).toMatchObject({ seq: 1 });
  });

  it('[AGENT-25] the last day by the clock: a step older than a day, or more than a day ahead, is gone; a restart reads the same', async () => {
    const clock = movableClock(NOON);
    const t = coreOn(createTestCore().storage, {}, clock);
    await committedLocally(
      t,
      stepAs('old', { at: '2026-09-26T11:59:59.000Z', seq: 1 }),
      stepAs('day', { at: '2026-09-26T12:00:00.000Z', seq: 2 }),
      stepAs('ahead', { at: '2026-09-28T12:00:01.000Z', seq: 3 }),
      stepAs('soon', { at: '2026-09-28T12:00:00.000Z', seq: 4 }),
    );
    expect(await ids(t)).toEqual(['soon', 'day']);
    expect(await ids(coreOn(t.storage, {}, clock))).toEqual(['soon', 'day']); // a second context over the same storage
    expect((await pruneSteps(t.ctx, 'other', 'x')).map((m) => m.id).sort()).toEqual(['ahead', 'old']); // every token's
  });

  it('[AGENT-25] a row that can’t be placed (its place or time unreadable, a place with no room above) is left out and pruned', async () => {
    const t = createTestCore();
    await committedLocally(
      t,
      stepAs('fine', { seq: 1 }),
      stepAs('text', { seq: 'x' }),
      stepAs('huge', { seq: 1e300 }),
      stepAs('max', { seq: Number.MAX_SAFE_INTEGER }),
      stepAs('half', { seq: 1.5 }),
      stepAs('when', { at: 'yesterday' }),
    );
    expect(await ids(t)).toEqual(['fine']);
    expect((await stepRow(t.ctx, 'tok', 'x')).values).toMatchObject({ seq: 2 });
    expect((await pruneSteps(t.ctx, 'tok', 'x')).map((m) => m.id).sort()).toEqual([
      'half',
      'huge',
      'max',
      'text',
      'when',
    ]);
  });

  it('[AGENT-25] a step a newer version stored is marked newer; one that can’t be read is marked so, in its place', async () => {
    const t = createTestCore();
    const good = JSON.parse(stepBody('Edited', { forward: [], rows: [], completions: [] })) as Record<string, unknown>;
    const body = (o: Record<string, unknown>) => JSON.stringify({ ...good, ...o });
    const row = { table: 'task', id: 't', created: false, after: { title: 'A' }, original: { title: 'B' } };
    const cases: [string, SqlValue, string][] = [
      ['newer', body({ form: STEP_FORM + 1, set: 'a shape this version can’t know' }), 'newer'],
      ['ok', body({ set: { rows: [row], completions: [{ id: 't', outcome: 'done' }] } }), 'step'],
      ['forward', body({ set: { forward: 'odd', rows: [], completions: [] } }), 'unreadable'],
      ['write', body({ set: { forward: [null], rows: [], completions: [] } }), 'unreadable'],
      ['json', '{not json', 'unreadable'],
      ['null', null, 'unreadable'],
      ['form', body({ form: 0 }), 'unreadable'],
      ['label', body({ label: 3 }), 'unreadable'],
      ['version', body({ version: null }), 'unreadable'],
      ['table', body({ set: { rows: [{ ...row, table: 'gadget' }], completions: [] } }), 'unreadable'],
      ['value', body({ set: { rows: [{ ...row, after: { title: { a: 1 } } }], completions: [] } }), 'unreadable'],
      ['created', body({ set: { rows: [{ ...row, created: 'no' }], completions: [] } }), 'unreadable'],
      ['done', body({ set: { rows: [], completions: [{ outcome: 'done' }] } }), 'unreadable'],
      ['rows', body({ set: { completions: [] } }), 'unreadable'],
    ];
    for (const [id, b, _] of cases)
      await committedLocally(t, stepAs(id, { body: b, seq: cases.findIndex((c) => c[0] === id) + 1 }));
    const read = await listSteps(t.ctx, 'tok');
    expect(read.map((s) => [s.id, s.kind])).toEqual(cases.map(([id, , kind]) => [id, kind]).reverse());
    expect(read.find((s) => s.id === 'ok')).toMatchObject({ set: { forward: [], rows: [row] } }); // no forward: none
  });

  it('[AGENT-25] the synced schema has the step form it was recorded with: a schema change raises STEP_FORM', () => {
    const FORMS: Record<number, string> = { 1: 'ccf0798911ba95a0' }; // each form's schema hash, recorded when the form was raised
    const hash = createHash('sha256').update(JSON.stringify(SCHEMA)).digest('hex').slice(0, 16);
    expect(
      hash,
      'SCHEMA changed: raise STEP_FORM in undo-list.ts (an older build reads such steps as newer) and record its hash',
    ).toBe(FORMS[STEP_FORM]);
  });
});

describe('[AGENT-25] the list’s limits', () => {
  it('[AGENT-25] 2,500 steps with the new one: at 2,499 stored all stay, at 2,500 exactly the oldest goes', async () => {
    const t = createTestCore();
    for (let seq = 1; seq < STEPS_KEPT; seq++) await committedLocally(t, stepAs(`s${seq}`, { seq, body: 'x' }));
    await committedLocally(t, stepAs('other', { token: 'other', seq: 1, body: 'x' }));
    expect(await pruneSteps(t.ctx, 'tok', 'x')).toEqual([]);
    await committedLocally(t, stepAs(`s${STEPS_KEPT}`, { seq: STEPS_KEPT, body: 'x' }));
    expect(await pruneSteps(t.ctx, 'tok', 'x')).toEqual([dropStep('s1')]);
  });

  it('[AGENT-25] 100 MB of bodies in UTF-8 bytes with the new one: at the limit all stay, a byte past it the oldest goes', async () => {
    const t = createTestCore();
    const quarter = BYTES_KEPT / 4; // each 'é' is two bytes, one character
    await committedLocally(t, stepAs('oldest', { seq: 1, body: 'é'.repeat(quarter / 2) }));
    await committedLocally(t, stepAs('older', { seq: 2, body: 'é'.repeat(quarter) })); // half the limit
    const adding = 'é'.repeat(quarter / 2);
    expect(await pruneSteps(t.ctx, 'tok', adding)).toEqual([]);
    expect(await pruneSteps(t.ctx, 'tok', `${adding}a`)).toEqual([dropStep('oldest')]);
  });
});

describe('[AGENT-25] leaving the list', () => {
  it('[AGENT-25] a step dropped is gone; a token forgotten loses its steps, counts and answers, and no other token’s', async () => {
    const t = createTestCore();
    await committedLocally(t, stepAs('a', { seq: 1 }), stepAs('b', { seq: 2 }), stepAs('c', { token: 'other' }));
    await committedLocally(t, dropStep('b'));
    expect(await ids(t)).toEqual(['a']);
    await committedLocally(t, doneRow(t.ctx, 'tok', 2, { requestId: 'r1', text: answerText('create_task', 'ok') }));
    await committedLocally(t, doneRow(t.ctx, 'other', 2, { requestId: 'r1', text: answerText('create_task', 'ok') }));
    await forgetToken(t.ctx, 'tok');
    expect(await ids(t)).toEqual([]);
    expect(await storedAnswer(t.ctx, 'tok', 'r1')).toBeNull();
    expect(await ids(t, 'other')).toEqual(['c']);
    expect(await storedAnswer(t.ctx, 'other', 'r1')).toEqual({ kind: 'answer', tool: 'create_task', value: 'ok' });
  });
});
