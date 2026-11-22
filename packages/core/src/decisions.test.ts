// ADR 216 as amended: the one rule of what a decision about a task writes, case by case.
import { parseFilter, type Change } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { decisionChanges, typedAsks, viewDecisions, writtenChanges, type Held } from './decisions';
import { blankTaskRow, dropPreview, type DropRule } from './drop-rules';
import type { Schema } from './query';
import { builtinViewId } from './ids';
import { createTestCore, readTask } from './testing';
import { getView, seedNewAccount } from './views';

const held = (o: Partial<Held> = {}): Held => ({ inbox: false, someday: false, dated: false, ...o });
const DATE: Change = { field: 'do_date', action: 'set', value: FIXTURE_TODAY };
const TAG: Change = { field: 'tags', action: 'add', value: 'home' };
const SOMEDAY: Change = { field: 'someday', action: 'set', value: true };
const OUT_OF_INBOX: Change = { field: 'inbox', action: 'set', value: false };
const OUT_OF_SOMEDAY: Change = { field: 'someday', action: 'set', value: false };
const NO_DATE: Change = { field: 'do_date', action: 'clear' };

describe('what a decision writes (ADR 216)', () => {
  it.each([
    ['a do date', DATE],
    ['a tag', TAG],
    ['Someday', SOMEDAY],
  ] as const)('[DATA-63] %s takes a task in the Inbox out of it', (_, change) => {
    expect(decisionChanges(held({ inbox: true }), [change])).toEqual([OUT_OF_INBOX]);
    expect(decisionChanges(held(), [change])).toEqual([]); // not in the Inbox: nothing
  });

  it('[DATA-63] what decides nothing: a date or a tag removed, a due date, Someday off, the Inbox set', () => {
    const none: Change[] = [
      { field: 'do_date', action: 'clear' },
      { field: 'tags', action: 'remove', value: 'home' },
      { field: 'due_date', action: 'set', value: FIXTURE_TODAY },
      OUT_OF_SOMEDAY,
      OUT_OF_INBOX,
    ];
    for (const c of none)
      expect(decisionChanges(held({ inbox: true, someday: true, dated: true }), [c]), c.field).toEqual([]);
  });

  it('[DROP-05] [DATA-63] a move onto a view decides, though it changes nothing else', () => {
    expect(decisionChanges(held({ inbox: true }), [], { moved: true })).toEqual([OUT_OF_INBOX]);
  });

  it('[DATA-63] an Inbox asked for in the same action stays (ADR 216’s amendment, point 1)', () => {
    expect(decisionChanges(held({ inbox: true }), [DATE, TAG], { moved: true, asked: ['inbox'] })).toEqual([]);
  });

  it('[DATA-64] a do date alone takes Someday away; Someday alone the do date', () => {
    expect(decisionChanges(held({ someday: true }), [DATE])).toEqual([OUT_OF_SOMEDAY]);
    expect(decisionChanges(held({ dated: true }), [SOMEDAY])).toEqual([NO_DATE]);
    expect(decisionChanges(held({ someday: true, dated: true }), [DATE, SOMEDAY])).toEqual([]); // both asked for: both kept
    expect(decisionChanges(held({ someday: true }), [DATE], { asked: ['someday'] })).toEqual([]); // a view requiring Someday
    expect(decisionChanges(held({ dated: true }), [SOMEDAY], { asked: ['do_date'] })).toEqual([]);
  });

  it('[DATA-64] a value a task already holds as its own, written again, is no change', () => {
    const row = { someday: 1, inbox: null, do_date: '2026-10-01' };
    expect(writtenChanges(row, { someday: 1, inbox: null, do_date: '2026-10-01' })).toEqual({
      changes: [],
      asked: ['someday', 'do_date'], // held, but named: still asked for
    });
    expect(writtenChanges(row, { someday: 0, inbox: 1, do_date: null }).changes).toEqual([
      { field: 'inbox', action: 'set', value: true },
      OUT_OF_SOMEDAY,
      NO_DATE,
    ]);
    expect(writtenChanges({ do_date: null }, { do_date: FIXTURE_TODAY })).toEqual({ changes: [DATE], asked: [] });
  });

  it('[DATA-63] /inbox and /someday typed, and the agent’s inbox: true, are asked for', () => {
    expect(typedAsks({ inbox: true, someday: true })).toEqual(['inbox', 'someday']);
    expect(typedAsks(undefined)).toEqual([]);
  });
});

describe('what a view asks for: what its effective rules need to hold the task (ADR 216 decision 1)', () => {
  const setup = async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    return { t, schema: await t.schema() };
  };
  const filterOf = (text: string, schema: Schema) => {
    const r = parseFilter(text, schema.filter);
    if (!r.ok) throw new Error(r.error.message);
    return r.filter;
  };
  const view = (schema: Schema, filter: string, drop_rules: DropRule[] = []) => ({
    name: 'Mine',
    filter: filterOf(filter, schema),
    drop_rules,
  });

  it('[DATA-64] a drop whose rules ask for both keeps both, though the task already held one of them', async () => {
    const { t, schema } = await setup();
    const v = view(schema, '#work', [
      { field: 'someday', action: 'set', value: true },
      { field: 'do_date', action: 'set', value: { rel: 'today' } },
    ]);
    for (const held of [{ do_date: FIXTURE_TODAY }, { someday: true, do_date: '2026-10-01' }]) {
      const id = await t.task({ title: 'a', inbox: false, ...held });
      const plan = dropPreview(schema, v, await readTask(t, id));
      expect(plan.ok && plan.changes.filter((c) => c.field !== 'tags'), JSON.stringify(held)).toEqual([
        { field: 'someday', action: 'set', value: true },
        { field: 'do_date', action: 'set', value: FIXTURE_TODAY },
      ]);
    }
  });

  it('[DATA-64] a drop whose rule gives the do date the task already holds as its own keeps its Someday', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', someday: true, do_date: FIXTURE_TODAY, inbox: false });
    const v = view(schema, '#work & do <= today', [{ field: 'do_date', action: 'set', value: { rel: 'today' } }]);
    const plan = dropPreview(schema, v, await readTask(t, id));
    expect(plan.ok && plan.changes.some((c) => c.field === 'someday')).toBe(false);
  });

  it('[DATA-64] a drop whose rule sets a Someday the task already holds as its own keeps its do date', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', someday: true, do_date: '2026-10-01', inbox: false });
    const v = view(schema, 'someday & #work', [{ field: 'someday', action: 'set', value: true }]);
    expect(dropPreview(schema, v, await readTask(t, id))).toMatchObject({
      ok: true,
      changes: [
        { field: 'tags', action: 'add', value: 'work' },
        { field: 'someday', action: 'set', value: true },
      ],
    });
  });

  it('[DATA-64] [DROP-03] a Someday task dropped on a view of Someday tasks due or done today keeps Someday beside the rule’s do date', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', someday: true, inbox: false });
    const v = view(schema, 'open & someday & (do <= today | due <= today)', [
      { field: 'do_date', action: 'set', value: { rel: 'today' } },
    ]);
    const plan = dropPreview(schema, v, await readTask(t, id));
    expect(plan).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }],
    });
  });

  it('[DATA-63] [DROP-05] a rule’s inbox → yes that an `any` needs is asked for: a task not in the Inbox goes in, and isn’t said to leave it', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', inbox: false });
    const v = view(schema, 'open & (inbox | #urgent)', [{ field: 'inbox', action: 'set', value: true }]);
    expect(dropPreview(schema, v, await readTask(t, id))).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [{ field: 'inbox', action: 'set', value: true }],
    });
  });

  it('[DATA-63] a raw SQL filter can’t be read on a task: each field its rules turn on is asked for', async () => {
    const { t, schema } = await setup();
    const row = await readTask(t, await t.task({ title: 'a', inbox: true }));
    const asking = view(schema, 'sql:"1 = 1"', [{ field: 'inbox', action: 'set', value: true }]);
    expect(dropPreview(schema, asking, row)).toMatchObject({
      ok: true,
      changes: [{ field: 'inbox', action: 'set', value: true }],
    });
    const other = view(schema, 'sql:"1 = 1"', [{ field: 'tags', action: 'add', value: 'home' }]);
    expect(dropPreview(schema, other, row)).toMatchObject({
      ok: true,
      changes: [{ field: 'tags', action: 'add', value: 'home' }, OUT_OF_INBOX],
    });
  });

  it('[DATA-63] [DROP-12] All tasks’ inbox → yes is a default: its filter holds every task without it, so the decision overrides it', async () => {
    const { t, schema } = await setup();
    const filterOfView = async (key: string) => (await getView(t.ctx, builtinViewId(t.ctx, key))).filter;
    const planned = { ...blankTaskRow(t.ctx), inbox: true }; // a new task as All tasks' rule leaves it
    expect(
      viewDecisions(schema, await filterOfView('all'), { row: planned, extra: [OUT_OF_INBOX], rules: [] }),
    ).toEqual([OUT_OF_INBOX]);
    expect(
      viewDecisions(schema, await filterOfView('inbox'), { row: planned, extra: [OUT_OF_INBOX], rules: [] }),
    ).toEqual([]); // the Inbox needs it
  });

  it('[DATA-63] a default inbox → yes on a task that wasn’t in the Inbox yields: nothing about the Inbox is written', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', inbox: false });
    const v = view(schema, 'open & #work', [{ field: 'inbox', action: 'set', value: true }]);
    expect(dropPreview(schema, v, await readTask(t, id))).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [{ field: 'tags', action: 'add', value: 'work' }],
    });
  });

  it('[DATA-63] [DROP-05] a default inbox → yes on a task already in the Inbox yields: the move takes it out', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', inbox: true });
    const v = view(schema, 'open & #work', [{ field: 'inbox', action: 'set', value: true }]);
    expect(dropPreview(schema, v, await readTask(t, id))).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [{ field: 'tags', action: 'add', value: 'work' }, OUT_OF_INBOX],
    });
  });

  it('[DATA-63] [DATA-64] each decision is kept only while the task stays in the view: of two that together take it out, the first', async () => {
    const { t, schema } = await setup();
    const id = await t.task({ title: 'a', inbox: true, someday: true });
    const v = view(schema, 'open & (inbox | someday) & do <= today', [
      { field: 'do_date', action: 'set', value: { rel: 'today' } },
    ]);
    expect(dropPreview(schema, v, await readTask(t, id))).toEqual({
      ok: true,
      alreadyMatches: false,
      changes: [DATE, OUT_OF_INBOX],
    });
  });
});
