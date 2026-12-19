import { describe, expect, it } from 'vitest';
import { hasRawSql, type Filter } from './ast';
import type { TaskRow } from './evaluate';
import { applyChanges, invertFilter } from './invert';
import { parseFilter } from './parse';
import { invertCtx, schema, FIXTURE_TODAY } from './testing';

// Today is FIXTURE_TODAY, Sunday 27 September; the week starts Monday (docs/spec/filters.md → Inversion).
const task = (over: Partial<TaskRow> = {}): TaskRow => ({
  id: 'tx',
  status: 'open',
  kind: 'task',
  parent_id: null,
  ancestor_ids: [],
  depth: 0,
  tags: [],
  do_date: null,
  deadline: null,
  created_by: 'mac-studio',
  title: 'A task',
  ...over,
});
const inv = (f: Filter, row = task()) => invertFilter(f, row, invertCtx);
const text = (t: string): Filter => {
  const r = parseFilter(t, schema);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};
const uninvertible = (reason: RegExp) => ({ ok: false, reason: expect.stringMatching(reason) });

describe('invert', () => {
  it('[INV-01] a task that already matches needs no change', () => {
    expect(inv(text('open & do <= today'), task({ do_date: '2026-09-20' }))).toEqual({ ok: true, changes: [] });
  });

  it('[INV-02] all: merges changes to different fields', () => {
    const r = inv(
      {
        all: [
          { field: 'status', op: 'eq', value: 'open' },
          { field: 'do_date', op: 'eq', value: '2026-09-30' },
        ],
      },
      task({ status: 'done' }),
    );
    expect(r).toEqual({
      ok: true,
      changes: [
        { field: 'status', action: 'set', value: 'open' },
        { field: 'do_date', action: 'set', value: '2026-09-30' },
      ],
    });
  });

  it('[INV-03] all: conflicting values for the same field are uninvertible', () => {
    const f: Filter = {
      all: [
        { field: 'do_date', op: 'eq', value: '2026-09-30' },
        { field: 'do_date', op: 'eq', value: '2026-10-01' },
      ],
    };
    expect(inv(f)).toEqual(uninvertible(/Conflicting changes to do_date/));
    expect(inv(text('no tags & #work'), task({ tags: ['x'] }))).toEqual(uninvertible(/Conflicting changes to tags/));
    // With no tags, "no tags" is already satisfied, so only #work changes; the re-check then fails ([INV-24]).
    expect(inv(text('no tags & #work'))).toEqual(uninvertible(/No single change/));
  });

  it('[INV-25] someday and !someday set the value, like inbox', () => {
    expect(inv(text('open & someday'))).toEqual({
      ok: true,
      changes: [{ field: 'someday', action: 'set', value: true }],
    });
    expect(inv(text('open & no do & !someday'), task({ someday: 1 }))).toEqual({
      ok: true,
      changes: [{ field: 'someday', action: 'set', value: false }],
    });
  });

  it('[INV-25] a custom yes/no inverts like inbox: urgent sets yes, !urgent sets no (ADR 071)', () => {
    expect(inv(text('billable'))).toEqual({ ok: true, changes: [{ field: 'billable', action: 'set', value: true }] });
    expect(inv(text('!billable'), task({ billable: 1 }))).toEqual({
      ok: true,
      changes: [{ field: 'billable', action: 'set', value: false }],
    });
  });

  it('[INV-25] inbox sets the flag; !inbox clears it', () => {
    expect(inv(text('open & inbox'))).toEqual({ ok: true, changes: [{ field: 'inbox', action: 'set', value: true }] });
    expect(inv(text('open & no do & !inbox'), task({ inbox: 1 }))).toEqual({
      ok: true,
      changes: [{ field: 'inbox', action: 'set', value: false }],
    });
    expect(inv(text('!inbox'), task({ inbox: null }))).toEqual({ ok: true, changes: [] }); // unset means no
    const r = inv(text('open & inbox'), task({ status: 'done' }));
    expect(r.ok && applyChanges(task({ status: 'done' }), r.changes, invertCtx)).toMatchObject({
      status: 'open',
      inbox: true,
    });
  });

  it('[INV-04] eq sets the value', () => {
    expect(inv({ field: 'status', op: 'eq', value: 'open' }, task({ status: 'done' }))).toEqual({
      ok: true,
      changes: [{ field: 'status', action: 'set', value: 'open' }],
    });
  });

  it('[INV-05] has_any with one tag adds it', () => {
    expect(inv({ field: 'tags', op: 'has_any', value: ['work'] })).toEqual({
      ok: true,
      changes: [{ field: 'tags', action: 'add', value: 'work' }],
    });
  });

  it('[INV-06] has_any with several tags is uninvertible', () => {
    expect(inv({ field: 'tags', op: 'has_any', value: ['work', 'vps'] })).toEqual(uninvertible(/Several tags/));
  });

  it('[INV-07] contains on tags adds the tag', () => {
    expect(inv({ field: 'tags', op: 'contains', value: 'work' })).toEqual({
      ok: true,
      changes: [{ field: 'tags', action: 'add', value: 'work' }],
    });
  });

  it('[INV-08] not has_any removes the tag', () => {
    const r = inv({ not: { field: 'tags', op: 'has_any', value: ['someday'] } }, task({ tags: ['someday'] }));
    expect(r).toEqual({ ok: true, changes: [{ field: 'tags', action: 'remove', value: 'someday' }] });
  });

  it('[INV-09] within this_week sets today when today is in range', () => {
    expect(inv({ field: 'do_date', op: 'within', value: { rel: 'this_week' } })).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }],
    });
  });

  it('[INV-10] within next_week sets the start of the range when today is outside it', () => {
    expect(inv({ field: 'do_date', op: 'within', value: { rel: 'next_week' } })).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: '2026-09-28' }],
    });
  });

  it('[INV-11] under reparents the task (appended last by the caller)', () => {
    expect(inv({ under: 't1' })).toEqual({ ok: true, changes: [{ field: 'parent_id', action: 'set', value: 't1' }] });
  });

  it('[INV-12] is_empty clears the field', () => {
    expect(inv({ field: 'do_date', op: 'is_empty' }, task({ do_date: '2026-09-30' }))).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'clear' }],
    });
    expect(inv({ field: 'parent_id', op: 'is_empty' }, task({ parent_id: 't1', ancestor_ids: ['t1'] }))).toEqual({
      ok: true,
      changes: [{ field: 'parent_id', action: 'clear' }],
    });
  });

  it('[INV-13] any with a satisfied branch needs no change', () => {
    expect(inv(text('#work | #vps'), task({ tags: ['vps'] }))).toEqual({ ok: true, changes: [] });
  });

  it('[INV-14] any with no satisfied branch is uninvertible', () => {
    expect(inv(text('#work | #vps'))).toEqual(uninvertible(/"any" group/));
  });

  it('[INV-28] a period that is over is uninvertible: no date in it is ahead (ADR 221); one ahead takes its first day', () => {
    expect(inv({ field: 'do_date', op: 'within', value: { rel: 'last_month' } })).toEqual(
      uninvertible(/period is over/),
    );
    expect(inv({ field: 'do_date', op: 'within', value: { rel: 'next_year' } })).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: '2027-01-01' }],
    });
  });

  it('[INV-29] an inclusive bound against a span is its edge; = a period or a range is in it', () => {
    expect(inv({ field: 'do_date', op: 'lte', value: { rel: 'this_week' } })).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }], // Sunday: this week's last day
    });
    expect(inv({ field: 'do_date', op: 'gte', value: { rel: 'next_month' } })).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: '2026-10-01' }],
    });
    expect(inv({ field: 'do_date', op: 'eq', value: { rel: { from: '2026-10-05', to: '2026-10-09' } } })).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: '2026-10-05' }],
    });
    expect(inv({ field: 'do_date', op: 'eq', value: { rel: 'last_week' } })).toEqual(uninvertible(/period is over/));
    expect(inv({ field: 'do_date', op: 'lt', value: { rel: 'this_week' } })).toEqual(uninvertible(/./));
  });

  it('[INV-15] a range without a natural point is uninvertible', () => {
    expect(inv({ field: 'deadline', op: 'within', value: { rel: { nextDays: 7 } } })).toEqual(
      uninvertible(/no natural date/),
    );
  });

  it('[INV-16] fields that cannot be set are uninvertible', () => {
    expect(inv({ field: 'created_by', op: 'eq', value: 'agent:Hermes' })).toEqual(
      uninvertible(/created_by can’t be changed/),
    );
  });

  it('[INV-17] raw SQL is uninvertible', () => {
    expect(inv({ sql: 'estimate < 60' })).toEqual(uninvertible(/raw SQL/));
    expect(inv({ all: [{ field: 'status', op: 'eq', value: 'open' }, { sql: '1' }] })).toEqual(uninvertible(/raw SQL/));
  });

  it('[INV-17] raw SQL is found by walking the tree, anywhere in it, and only as a raw SQL node', () => {
    expect(hasRawSql({ sql: '1' })).toBe(true);
    expect(hasRawSql(text('open & !(#a | sql:"estimate < 60")'))).toBe(true);
    // The word "sql" as a value, a tag or a property key is not raw SQL (R-05).
    expect(hasRawSql(text('title contains "sql"'))).toBe(false);
    expect(hasRawSql(text('#sql'))).toBe(false);
    expect(hasRawSql({ field: 'sql', op: 'eq', value: 'sql' })).toBe(false);
    expect(inv(text('#sql'))).toEqual({ ok: true, changes: [{ field: 'tags', action: 'add', value: 'sql' }] });
  });

  it('[INV-18] satisfied children of all contribute no change', () => {
    expect(inv(text('under:"Todo app" & !done'))).toEqual({
      ok: true,
      changes: [{ field: 'parent_id', action: 'set', value: 't1' }],
    });
  });

  it('[INV-19] inclusive date bounds set the bound; exclusive bounds and non-date ranges do not invert', () => {
    expect(inv(text('open & do <= today'), task({ do_date: '2026-10-05' }))).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }],
    });
    expect(inv(text('do >= tomorrow'))).toEqual({
      ok: true,
      changes: [{ field: 'do_date', action: 'set', value: '2026-09-28' }],
    });
    expect(inv(text('do > today'))).toEqual(uninvertible(/no single value/));
    expect(inv(text('priority >= P2'))).toEqual(uninvertible(/no natural value/));
    expect(inv(text('estimate <= 60m'))).toEqual(uninvertible(/no natural value/));
  });

  it('[INV-20] in with one value sets it; several values, neq, nin and not_empty are uninvertible', () => {
    expect(inv(text('status in [open]'), task({ status: 'done' }))).toEqual({
      ok: true,
      changes: [{ field: 'status', action: 'set', value: 'open' }],
    });
    expect(inv(text('done | #errand'))).toEqual(uninvertible(/"any" group/));
    expect(inv(text('priority in [P1, P2]'))).toEqual(uninvertible(/Several values/));
    expect(inv(text('status != open'))).toEqual(uninvertible(/no single value/));
    expect(inv(text('has do'))).toEqual(uninvertible(/no single value/));
  });

  it('[INV-21] negation is pushed inward', () => {
    expect(inv(text('!!#work'))).toEqual({ ok: true, changes: [{ field: 'tags', action: 'add', value: 'work' }] });
    // !(#a | #b) → !#a & !#b → remove both
    expect(inv(text('!(#a | #b)'), task({ tags: ['a', 'b', 'c'] }))).toEqual({
      ok: true,
      changes: [
        { field: 'tags', action: 'remove', value: 'a' },
        { field: 'tags', action: 'remove', value: 'b' },
      ],
    });
    expect(inv(text('tags has_all [a, b]'), task({ tags: ['a'] }))).toEqual({
      ok: true,
      changes: [{ field: 'tags', action: 'add', value: 'b' }],
    });
    expect(inv(text('!(no do)'))).toEqual(uninvertible(/no single value/));
    expect(inv(text('!done'), task({ status: 'done' }))).toEqual(uninvertible(/no single value/));
    expect(inv(text('!(open & #x)'), task({ tags: ['x'] }))).toEqual(uninvertible(/"any" group/));
  });

  it('[INV-22] [FILT-24] only settable fields invert', () => {
    expect(inv(text('title contains spike'))).toEqual(uninvertible(/title can’t be changed/));
    expect(inv(text('created >= today'))).toEqual(uninvertible(/created can’t be changed/));
    expect(inv(text('repeats'))).toEqual(uninvertible(/repeats can’t be changed/)); // [FILT-24] read-only
    expect(inv(text('!repeats'))).toEqual({ ok: true, changes: [] }); // already so: nothing to change
    expect(inv(text('!repeats'), task({ repeats: true }))).toEqual(uninvertible(/repeats can’t be changed/));
    expect(inv(text('energy = high'))).toEqual({
      ok: true,
      changes: [{ field: 'energy', action: 'set', value: 'o-high' }],
    });
    expect(inv(text('context has_any [Laptop]'))).toEqual({
      ok: true,
      changes: [{ field: 'context', action: 'add', value: 'o-laptop' }],
    });
  });

  it('[INV-23] under the task itself or a descendant is uninvertible', () => {
    expect(inv({ under: 'tx' })).toEqual(uninvertible(/own subtree/));
    expect(inv({ under: 't6' }, task({ id: 't1' }))).toEqual(uninvertible(/own subtree/));
  });

  it('[INV-24] merged changes are re-checked and rejected if the task still does not match', () => {
    // Setting status → open satisfies the first child but makes "done" impossible.
    expect(inv(text('open & done'), task({ status: 'done' }))).toEqual(uninvertible(/Conflicting|No single change/));
    const f = text('do >= today & do <= today');
    expect(inv(f)).toEqual({ ok: true, changes: [{ field: 'do_date', action: 'set', value: FIXTURE_TODAY }] });
  });

  it('applyChanges updates parent-derived columns and select ranks', () => {
    const row = applyChanges(
      task(),
      [
        { field: 'parent_id', action: 'set', value: 't5' },
        { field: 'priority', action: 'set', value: 'o-p2' },
      ],
      invertCtx,
    );
    expect(row).toMatchObject({
      parent_id: 't5',
      ancestor_ids: ['t5', 't1'],
      depth: 2,
      priority: 'o-p2',
      priority__rank: 1,
    });
  });
});

describe('a move changes what the task inherits ([INV-26], [TREE-15], ADR 158)', () => {
  // t1 "Todo app" passes down inbox yes and due 1 October; t2 "Home" passes down someday yes and no due date.
  it('[INV-26] a yes/no value is set only where the new branch gives the wrong one', () => {
    expect(inv(text('under:"Todo app" & !inbox'))).toEqual({
      ok: true,
      changes: [
        { field: 'parent_id', action: 'set', value: 't1' },
        { field: 'inbox', action: 'set', value: false },
      ],
    });
    expect(inv(text('under:"Todo app" & inbox'))).toEqual({
      ok: true,
      changes: [{ field: 'parent_id', action: 'set', value: 't1' }],
    });
  });

  it("[TREE-15] a task's own yes is cleared by the move, so a rule that needs it sets it again", () => {
    const own = task({ inbox: true, inbox__own: true });
    expect(inv(text('under:"Home" & inbox'), own)).toEqual({
      ok: true,
      changes: [
        { field: 'parent_id', action: 'set', value: 't2' },
        { field: 'inbox', action: 'set', value: true },
      ],
    });
  });

  it("[INV-26] an inherited date the task doesn't hold itself becomes the new branch's", () => {
    const inherited = task({ due_date: '2026-10-01', due_date__own: null });
    expect(inv(text('under:"Home" & due <= 2026-10-05'), inherited)).toEqual({
      ok: true,
      changes: [
        { field: 'parent_id', action: 'set', value: 't2' },
        { field: 'due_date', action: 'set', value: '2026-10-05' },
      ],
    });
    const own = task({ due_date: '2026-10-02', due_date__own: '2026-10-02' });
    expect(inv(text('under:"Home" & due <= 2026-10-05'), own)).toEqual({
      ok: true,
      changes: [{ field: 'parent_id', action: 'set', value: 't2' }],
    });
  });

  it('[TREE-15] the parent change applies first, whatever its place in the list; at the top level a yes/no keeps its value, as its own', () => {
    const moved = applyChanges(
      task({ inbox: true, inbox__own: true }),
      [
        { field: 'inbox', action: 'set', value: true },
        { field: 'parent_id', action: 'set', value: 't2' },
      ],
      invertCtx,
    );
    expect(moved).toMatchObject({ parent_id: 't2', inbox: true, someday: true });
    const top = applyChanges(
      task({
        parent_id: 't1',
        ancestor_ids: ['t1'],
        inbox: true,
        inbox__own: null,
        inbox__from: 't1',
        due_date: '2026-10-01',
        due_date__own: null,
      }),
      [{ field: 'parent_id', action: 'clear' }],
      invertCtx,
    );
    expect(top).toMatchObject({ parent_id: null, inbox: true, inbox__own: true, due_date: null });
    const nothingHeld = applyChanges(
      task({ parent_id: 't1', ancestor_ids: ['t1'], someday: false, someday__own: null, someday__from: null }),
      [{ field: 'parent_id', action: 'clear' }],
      invertCtx,
    );
    expect(nothingHeld).toMatchObject({ someday: false, someday__own: null }); // no task up the chain held one: still none of its own
  });

  it("[TREE-15] a parent change to the task's own parent is no move", () => {
    const row = task({ parent_id: 't1', ancestor_ids: ['t1'], inbox: false, inbox__own: false });
    expect(applyChanges(row, [{ field: 'parent_id', action: 'set', value: 't1' }], invertCtx)).toMatchObject({
      inbox: false,
      inbox__own: false,
    });
  });
});
