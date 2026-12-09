// [AGENT-26] A write call's answer kept for its retry (ADR 250 decision 10).
import type { LocalMutation, SqlValue } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { coreOn, createTestCore, movableClock, committedLocally } from '../testing';
import { ceilingUsed, doneRow } from './ceiling';
import { BYTES_KEPT, STEPS_KEPT } from './kept';
import {
  ALREADY_DONE,
  ANSWER_FORM,
  answersPastLimits,
  answerText,
  storedAnswer,
  readKeptStep,
  readKeptUndo,
} from './retry';
import { dropStep, stepRow } from './undo-list';

const NOON = '2026-09-27T12:00:00.000Z';

/** A `_agent_done` row as another version, damage or the runner left it. */
const doneAs = (id: string, values: Record<string, SqlValue>): LocalMutation => ({
  type: 'upsert',
  table: '_agent_done',
  id,
  values: { token: 'tok', at: NOON, tasks: 1, request_id: 'r1', answer: answerText('create_task', 'ok'), ...values },
});

describe('[AGENT-26] an answer found by its request', () => {
  it('[AGENT-26] found within the day by the token and its id; none after a day, more than a day ahead, for another id or token', async () => {
    const clock = movableClock(NOON);
    const t = coreOn(createTestCore().storage, {}, clock);
    await committedLocally(
      t,
      doneRow(
        t.ctx,
        'tok',
        { tasks: 2, bytes: 0 },
        { requestId: 'r1', text: answerText('create_task', { said: 'Completed “A”' }) },
      ),
    );
    await committedLocally(t, doneAs('ahead', { request_id: 'r2', at: '2026-09-28T12:00:01.000Z' }));
    expect(await storedAnswer(t.ctx, 'tok', 'r1')).toEqual({
      kind: 'answer',
      tool: 'create_task',
      value: { said: 'Completed “A”' },
    });
    expect(await storedAnswer(t.ctx, 'tok', 'r2')).toBeNull();
    expect(await storedAnswer(t.ctx, 'tok', 'never')).toBeNull();
    expect(await storedAnswer(t.ctx, 'other', 'r1')).toBeNull();
    clock.set('2026-09-28T12:00:00.000Z');
    expect(await storedAnswer(t.ctx, 'tok', 'r1')).toMatchObject({ kind: 'answer' }); // a day: still kept
    clock.set('2026-09-28T12:00:01.000Z');
    expect(await storedAnswer(t.ctx, 'tok', 'r1')).toBeNull();
  });

  it('[AGENT-26] one cleared, newer or damaged is found as made but unreadable; a call with no request keeps no answer', async () => {
    const t = createTestCore();
    const cases: [string, SqlValue][] = [
      ['cleared', null],
      [
        'newer',
        JSON.stringify({ form: ANSWER_FORM + 1, tool: 'create_task', value: 'a shape this version can’t know' }),
      ],
      ['json', '{not json'],
      ['shape', JSON.stringify({ form: ANSWER_FORM, tool: 'create_task' })],
      ['form', JSON.stringify({ form: 'one', tool: 'create_task', value: 'ok' })],
      ['tool', JSON.stringify({ form: ANSWER_FORM, value: 'ok' })],
    ];
    for (const [id, answer] of cases) await committedLocally(t, doneAs(id, { request_id: id, answer }));
    for (const [id] of cases) expect(await storedAnswer(t.ctx, 'tok', id), id).toEqual({ kind: 'unreadable' });
    expect(ALREADY_DONE).toBe('Already done; its answer can’t be read.');
    expect(doneRow(t.ctx, 'tok', { tasks: 0, bytes: 0 }).values).toMatchObject({ request_id: null, answer: null });
  });

  it('[AGENT-26] taking the step back leaves its answer', async () => {
    const t = createTestCore();
    const step = await stepRow(t.ctx, 'tok', 'body');
    await committedLocally(
      t,
      step,
      doneRow(t.ctx, 'tok', { tasks: 1, bytes: 0 }, { requestId: 'r1', text: answerText('create_task', 'ok') }),
    );
    await committedLocally(t, dropStep(step.id));
    expect(await storedAnswer(t.ctx, 'tok', 'r1')).toEqual({ kind: 'answer', tool: 'create_task', value: 'ok' });
  });
});

describe('[AGENT-26] the answers’ limits', () => {
  const cleared = (id: string): LocalMutation => ({
    type: 'upsert',
    table: '_agent_done',
    id,
    values: { answer: null },
  });

  it('[AGENT-26] 2,500 answers with the new one: at 2,499 all stay, at 2,500 the oldest is cleared, its call and count kept', async () => {
    const clock = movableClock(NOON);
    const t = coreOn(createTestCore().storage, {}, clock);
    // in order of time, and ids running against it, so the order is by time
    const at = (n: number) => new Date(Date.parse(NOON) - (STEPS_KEPT - n) * 1000).toISOString();
    for (let n = 1; n < STEPS_KEPT; n++)
      await committedLocally(t, doneAs(`z${STEPS_KEPT - n}`, { at: at(n), request_id: `r${n}` }));
    await committedLocally(t, doneAs('quiet', { answer: null, request_id: null }), doneAs('else', { token: 'other' }));
    expect(await answersPastLimits(t.ctx, 'tok', 'x')).toEqual([]);
    await committedLocally(t, doneAs('newest', { at: at(STEPS_KEPT), request_id: `r${STEPS_KEPT}` }));
    const past = await answersPastLimits(t.ctx, 'tok', 'x');
    expect(past).toEqual([cleared(`z${STEPS_KEPT - 1}`)]);
    const used = await ceilingUsed(t.ctx, 'tok');
    await committedLocally(t, ...past);
    expect(await storedAnswer(t.ctx, 'tok', 'r1')).toEqual({ kind: 'unreadable' });
    expect(await ceilingUsed(t.ctx, 'tok')).toEqual(used);
    expect(await answersPastLimits(t.ctx, 'tok', 'x')).toEqual([]); // a cleared answer counts no more
  });

  it('[AGENT-26] 100 MB of answers in UTF-8 bytes with the new one: at the limit all stay, a byte past it the oldest is cleared', async () => {
    const t = createTestCore();
    const quarter = BYTES_KEPT / 4; // each 'é' is two bytes, one character
    await committedLocally(t, doneAs('oldest', { at: '2026-09-27T11:00:00.000Z', answer: 'é'.repeat(quarter / 2) }));
    await committedLocally(t, doneAs('older', { at: '2026-09-27T11:30:00.000Z', answer: 'é'.repeat(quarter) }));
    const adding = 'é'.repeat(quarter / 2);
    expect(await answersPastLimits(t.ctx, 'tok', adding)).toEqual([]);
    expect(await answersPastLimits(t.ctx, 'tok', `${adding}a`)).toEqual([cleared('oldest')]);
  });
});

describe('[AGENT-26] a kept answer read back', () => {
  const answer = (value: unknown) => ({ kind: 'answer' as const, tool: 'update_task', value });
  const changed = { tasks: ['t1'], views: [] };

  it('[AGENT-26] is its tool’s own, typed; any part it can’t read makes it none (“already done”)', () => {
    const step = { stepId: 's1', label: 'Rename', toast: { message: 'Rename', undo: true }, changed };
    expect(readKeptStep(answer(step))).toEqual(step);
    expect(readKeptStep(answer({ ...step, stepId: null, toast: null }))).toMatchObject({ stepId: null, toast: null });
    for (const broken of [
      { ...step, label: 3 },
      { ...step, toast: { message: 'x' } },
      { ...step, changed: { tasks: [1] } },
      null,
    ])
      expect(readKeptStep(answer(broken))).toBeNull();
    expect(readKeptStep({ kind: 'unreadable' })).toBeNull();
    expect(readKeptUndo(answer({ lines: ['Rename: undone.'], changed }))).toEqual({
      lines: ['Rename: undone.'],
      changed,
    });
    expect(readKeptUndo(answer({ lines: ['Rename: undone.'] }))).toBeNull();
    expect(readKeptUndo(answer(step))).toBeNull();
  });
});
