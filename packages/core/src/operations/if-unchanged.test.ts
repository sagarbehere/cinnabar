// [AGENT-23] Writes from outside the app's editors refuse a stale edit (ADR 250 decisions 4 and 17).
import { parseFilter, type DateField, type FlagField } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import type { TimeField } from '../date-group';
import { getTask } from '../query';
import { readTaskAsRead, type TaskAsRead } from '../task-as-read';
import { inheritingCore, optionId, runOp, storedRows, writtenElsewhere, type TestCore } from '../testing';
import { viewFieldsAsRead } from '../view-as-read';
import { getView } from '../views';
import { deleteProperty } from './properties';
import { updateTasksIfUnchanged, updateViewIfUnchanged, taskFieldsAsRead } from './if-unchanged';
import { createView } from './views';
import { updateTasks as updateTasks0, type TaskUpdate } from './tasks';

let t: TestCore;
beforeEach(async () => {
  t = await inheritingCore();
});

const asRead = async (id: string): Promise<TaskAsRead> => {
  const r = await readTaskAsRead(t.ctx, await t.schema(), id);
  if (r.kind !== 'task') throw new Error(r.kind);
  return r.task;
};
const viewAsRead = async (id: string) => viewFieldsAsRead(await getView(t.ctx, id), await t.schema());
const newView = (o: { filter?: string } = {}) =>
  runOp(
    t,
    async (tx, ctx, schema) => {
      const parsed = parseFilter(o.filter ?? '#work', schema.filter);
      if (!parsed.ok) throw new Error(parsed.error.message);
      return createView(tx, ctx, schema, { name: 'Work', filter: parsed.filter, pinned: false });
    },
    undefined,
  );
const updateView = (input: Parameters<typeof updateViewIfUnchanged>[3]) => runOp(t, updateViewIfUnchanged, input);
const updateTasks = async (input: Parameters<typeof updateTasksIfUnchanged>[3]) =>
  (await runOp(t, updateTasksIfUnchanged, input)).stale;

describe('[AGENT-23] a view’s fields saved only while they read as the agent read them', () => {
  it('[AGENT-23] an unchanged field is saved alone: another device’s change to another field stays', async () => {
    const id = await newView();
    const read = await viewAsRead(id);
    await writtenElsewhere(t, 'view', id, { hierarchy_mode: 'flat' }); // the phone, meanwhile
    expect(await updateView({ id, set: { name: 'Deep work' }, expected: { name: read.name } })).toEqual([]);
    expect(await viewAsRead(id)).toMatchObject({ name: 'Deep work', hierarchy_mode: 'flat' });
  });

  it('[AGENT-23] a field changed since it was read is refused with its value now, and nothing is written', async () => {
    const id = await newView();
    const read = await viewAsRead(id);
    await writtenElsewhere(t, 'view', id, { name: 'Office' });
    expect(
      await updateView({
        id,
        set: { name: 'Deep work', icon: 'star' },
        expected: { name: read.name, icon: read.icon },
      }),
    ).toEqual([{ id, field: 'name', current: 'Office' }]);
    expect(await viewAsRead(id)).toMatchObject({ name: 'Office', icon: null });
  });

  it('[AGENT-23] a filter compares after decoding: equivalent text passes, a changed filter is refused with its text', async () => {
    const id = await newView({ filter: '#work' });
    const next = parseFilter('#home', (await t.schema()).filter);
    if (!next.ok) throw new Error();
    expect(await updateView({ id, set: { filter: next.filter }, expected: { filter: '  #work ' } })).toEqual([]);
    expect(await updateView({ id, set: { filter: next.filter }, expected: { filter: '#work' } })).toEqual([
      { id, field: 'filter', current: '#home' },
    ]);
  });

  it('[AGENT-23] ADR 098: a filter naming a property since deleted, which reads as text that doesn’t parse back, passes its echo', async () => {
    const id = await newView({ filter: 'estimate > 1h' });
    await runOp(t, deleteProperty, { id: (await t.schema()).properties.find((p) => p.key === 'estimate')!.id });
    const read = await viewAsRead(id);
    expect(parseFilter(read.filter, (await t.schema()).filter).ok).toBe(false);
    const sound = parseFilter('#work', (await t.schema()).filter);
    if (!sound.ok) throw new Error();
    expect(await updateView({ id, set: { filter: sound.filter }, expected: { filter: read.filter } })).toEqual([]);
    expect((await viewAsRead(id)).filter).toBe('#work');
  });

  it('[AGENT-23] [VIEW-11] a save of a view needing repair writes its repair with the field set', async () => {
    const id = await newView();
    await writtenElsewhere(t, 'view', id, { sort: JSON.stringify({ kind: 'field', field: 'gone_key', dir: 'asc' }) });
    const read = await viewAsRead(id);
    expect(await updateView({ id, set: { name: 'Deep work' }, expected: { name: read.name } })).toEqual([]);
    const [row] = await storedRows(t, 'view', { id });
    expect(JSON.parse(String(row!.sort))).not.toMatchObject({ field: 'gone_key' });
  });

  it('[AGENT-23] every field set needs its expected value, and only those; a field views don’t have is refused', async () => {
    const id = await newView();
    await expect(updateView({ id, set: { name: 'A' }, expected: {} })).rejects.toThrow(
      'needs the value you read for name',
    );
    await expect(updateView({ id, set: { name: 'A' }, expected: { name: 'Work', icon: null } })).rejects.toThrow(
      'doesn’t set icon; leave it out of expected.',
    );
    await expect(
      updateView({ id, set: { colour: 'red' } as never, expected: { colour: null } as never }),
    ).rejects.toThrow('A view has no field colour');
    expect((await viewAsRead(id)).name).toBe('Work');
  });
});

describe('[AGENT-23] tasks updated only while their fields read as get_task gave them', () => {
  it('[AGENT-23] an unchanged title is written; one changed since is refused with its value now, nothing written', async () => {
    const id = await t.task({ title: 'Plan trip' });
    const read = taskFieldsAsRead(await asRead(id));
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { title: 'Plan the trip' } },
        expected: { [id]: { title: read.title } },
      }),
    ).toEqual([]);
    await writtenElsewhere(t, 'task', id, { title: 'Trip to Goa' });
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { title: 'Trip' } },
        expected: { [id]: { title: 'Plan the trip' } },
      }),
    ).toEqual([{ id, field: 'title', current: 'Trip to Goa' }]);
    expect((await asRead(id)).title).toBe('Trip to Goa');
  });

  it('[AGENT-23] the notes by their digest: the digest read passes, changed notes or the text itself are refused', async () => {
    const id = await t.task({ title: 'Plan trip', notes: 'Book early' });
    const { notesDigest } = await asRead(id);
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { notes: 'Book now' } },
        expected: { [id]: { notes: notesDigest } },
      }),
    ).toEqual([]);
    const now = (await asRead(id)).notesDigest;
    await expect(
      updateTasks({ ids: [id], set: { patch: { notes: 'x' } }, expected: { [id]: { notes: 'Book now' } } }),
    ).resolves.toEqual([{ id, field: 'notes', current: now }]);
  });

  it('[AGENT-23] [DATA-46] a date’s time is checked with its whole group: a time changed elsewhere refuses a date edit', async () => {
    const id = await t.task({ title: 'Call', due_date: '2026-09-28', due_time: '09:00' });
    const read = taskFieldsAsRead(await asRead(id));
    await writtenElsewhere(t, 'task', id, { due_time: '10:00', due_at: '2026-09-28T10:00:00.000Z' });
    const stale = await updateTasks({
      ids: [id],
      set: { patch: { due_date: null } },
      expected: { [id]: { due_date: read.due_date } },
    });
    expect(stale).toEqual([{ id, field: 'due_date', current: expect.objectContaining({ time: '10:00' }) }]);
    await expect(
      updateTasks({ ids: [id], set: { patch: { due_time: '11:00' } }, expected: { [id]: {} } }),
    ).rejects.toThrow('needs the value you read for due_date');
  });

  it('[AGENT-23] ADR 151: a flag compares its own setting too, so an explicit no set elsewhere isn’t erased', async () => {
    const parent = await t.task({ title: 'Plan trip' });
    const id = await t.task({ title: 'Book flights', parentId: parent });
    const read = taskFieldsAsRead(await asRead(id));
    expect(read.someday).toEqual({ value: false, own: null });
    await writtenElsewhere(t, 'task', id, { someday: 0 }); // the phone sets it to no, explicitly: still no
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { someday: true } },
        expected: { [id]: { someday: read.someday } },
      }),
    ).toEqual([{ id, field: 'someday', current: { value: false, own: false } }]);
  });

  it('[AGENT-23] [AGENT-16] a select compares by option id; a multi-select’s additions carry none, its clearing does', async () => {
    const s = await t.schema();
    const [p1, p2, phone] = [
      optionId(s, 'priority', 'P1'),
      optionId(s, 'priority', 'P2'),
      optionId(s, 'context', 'Phone'),
    ];
    const id = await t.task({ title: 'Call', props: { priority: p1 } });
    const read = await asRead(id);
    const priority = read.properties.find((p) => p.key === 'priority'); // its entry as get_task gave it
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { props: { priority: p2 } } },
        expected: { [id]: { props: { priority } } },
      }),
    ).toEqual([]);
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { props: { context: { add: [phone] } } } },
        expected: { [id]: {} },
      }),
    ).toEqual([]);
    await expect(
      updateTasks({ ids: [id], set: { patch: { props: { context: null } } }, expected: { [id]: {} } }),
    ).rejects.toThrow('needs the value you read for props.context');
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { props: { context: null } } },
        expected: { [id]: { props: { context: (await asRead(id)).properties.find((p) => p.key === 'context') } } },
      }),
    ).toEqual([]);
  });

  it('[AGENT-23] [DATA-31] an inherited value compares its source: an own value set elsewhere, equal to it, is refused', async () => {
    const parent = await t.task({ title: 'Plan trip', props: { blocked: true } }); // Blocked is passed down
    const id = await t.task({ title: 'Book flights', parentId: parent });
    const blocked = (await asRead(id)).properties.find((p) => p.key === 'blocked');
    expect(blocked?.from).toEqual({ id: parent, title: 'Plan trip' });
    await runOp(t, updateTasks0, { ids: [id], patch: { props: { blocked: true } } }); // the phone gives it its own yes
    expect(
      await updateTasks({
        ids: [id],
        set: { patch: { props: { blocked: null } } },
        expected: { [id]: { props: { blocked } } },
      }),
    ).toEqual([{ id, field: 'props.blocked', current: expect.objectContaining({ value: true }) }]);
  });

  it('[AGENT-12] a status, or a field an update can’t change, is refused as updateTasks refuses it, before the pairing', async () => {
    const id = await t.task({ title: 'A' });
    await expect(
      updateTasks({ ids: [id], set: { patch: { status: 'done' } as never }, expected: { [id]: {} } }),
    ).rejects.toThrow('A task’s status changes by completing or reopening it.');
  });

  it('[AGENT-23] one task’s stale field refuses the whole call; every task needs its expected values', async () => {
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    await writtenElsewhere(t, 'task', b, { title: 'B2' });
    const stale = await updateTasks({
      ids: [a, b],
      set: { patch: { title: 'C' } },
      expected: { [a]: { title: 'A' }, [b]: { title: 'B' } },
    });
    expect(stale).toEqual([{ id: b, field: 'title', current: 'B2' }]);
    expect((await getTask(t.ctx, await t.schema(), a))!.title).toBe('A');
    await expect(
      updateTasks({ ids: [a, b], set: { patch: { title: 'C' } }, expected: { [a]: { title: 'A' } } }),
    ).rejects.toThrow('needs the value you read for ' + b);
  });

  it('[AGENT-23] a repeat compares as its phrase and state: one that can’t be read isn’t none; a repeat goes in a call of its own', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    expect(
      await updateTasks({ ids: [id], set: { repeat: 'every day' }, expected: { [id]: { repeat: null } } }),
    ).toEqual([]);
    expect((await asRead(id)).repeat).toMatchObject({ phrase: 'every day' });
    await writtenElsewhere(t, 'task', id, { recurrence: '{not a repeat' });
    expect(await updateTasks({ ids: [id], set: { repeat: null }, expected: { [id]: { repeat: null } } })).toEqual([
      { id, field: 'repeat', current: { phrase: null, state: 'unreadable' } },
    ]);
    await expect(
      updateTasks({
        ids: [id],
        set: { repeat: 'every week', patch: { do_date: '2026-10-01' } },
        expected: { [id]: { repeat: null, do_date: null } },
      }),
    ).rejects.toThrow('Set a repeat in a call of its own, without other fields.');
    for (const patch of [
      { tags: { add: ['home'] } },
      { props: { context: { add: [optionId(await t.schema(), 'context', 'Phone')] } } },
    ])
      await expect(
        updateTasks({ ids: [id], set: { repeat: 'every week', patch }, expected: { [id]: { repeat: null } } }),
      ).rejects.toThrow('Set a repeat in a call of its own, without other fields.'); // deltas carry no expected value, and still count
  });
});

describe('[AGENT-23] every field update_task sets is read', () => {
  it('[AGENT-23] a patch field but tags and props (deltas, or a value by key) is a title, the notes, the kind, a date or its time, or a flag', () => {
    type Unread = Exclude<
      keyof TaskUpdate,
      'tags' | 'props' | 'title' | 'notes' | 'kind' | DateField | TimeField | FlagField
    >;
    expectTypeOf<Unread>().toEqualTypeOf<never>();
  });
});
