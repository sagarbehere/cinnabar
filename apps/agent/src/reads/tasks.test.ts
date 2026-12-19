// [AGENT-03] [AGENT-05] [AGENT-22] The read tools over tasks, each against core's test storage: its text and its
// structured result, which its output schema takes; the ids it audits; paging; [AGENT-15]'s refusal.
import {
  HOME_ZONE_NEEDED_TEXT,
  ONE_QUERY_FORM_TEXT,
  PERSON_DATA_TEXT,
  TASK_GONE_TEXT,
  TASK_IN_TRASH_TEXT,
  VIEW_GONE_TEXT,
} from '@cinnabar/core/agent';
import { byPriorityView, optionId, trashed, writtenElsewhere } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { dataOf, readsAccount, servedAccount, textOf, tokenEntry } from '../testing';
import { TOOL_DEFINITIONS } from '../tools';
import { LINKING_TEXT } from './tasks';

/** The Inbox's id, as list_views names it. */
async function inboxId(call: Awaited<ReturnType<typeof readsAccount>>['call']): Promise<string> {
  const views = dataOf(await call('list_views'))['views'] as { id: string; fields: { name: string } }[];
  return views.find((v) => v.fields.name === 'Inbox')!.id;
}

describe('[AGENT-03] run_view', () => {
  it('[AGENT-03] [AGENT-35] a view’s tasks, its count first, the tasks marked as data; the view’s id audited', async () => {
    const { t, call } = await readsAccount();
    for (const title of ['Call the bank', 'Water plants', 'Pay rent']) await t.task({ title });
    const id = await inboxId(call);
    const a = await call('run_view', { view_id: id, limit: 2 });
    expect(a.ids).toEqual([id]);
    expect(dataOf(a)).toMatchObject({ view: { id, name: 'Inbox' }, count: { rest: 3, someday: 0 }, total: 3, more: 1 });
    const lines = textOf(a).split('\n');
    expect(lines.slice(0, 2)).toEqual(['3 tasks shown.', 'It matches 3 tasks.']);
    expect(lines[3]).toBe(PERSON_DATA_TEXT);
    expect(lines.slice(0, 3).join()).not.toContain('Call the bank'); // titles only below the marking words
    const rest = await call('run_view', { view_id: id, cursor: dataOf(a)['cursor'] });
    const titles = (page: typeof a) =>
      (dataOf(page)['items'] as { task: { title: string } }[]).map((i) => i.task.title);
    expect([...titles(a), ...titles(rest)].sort()).toEqual(['Call the bank', 'Pay rent', 'Water plants']);
  });

  it('[AGENT-35] [VIEW-18] [VIEW-20] a grouped view pages by place: a parent shown in several groups, a timed task, each once', async () => {
    const { t, call } = await readsAccount();
    const s = await t.schema();
    const view = await byPriorityView(t, s);
    await writtenElsewhere(t, 'view', view.id, { sort: JSON.stringify({ kind: 'manual', times: 'asc' }) });
    const trip = await t.task({ title: 'Trip' });
    await t.task({ title: 'Book', parentId: trip, props: { priority: optionId(s, 'priority', 'P1') } });
    await t.task({ title: 'Pack', parentId: trip, props: { priority: optionId(s, 'priority', 'P2') } });
    await t.task({ title: 'Call', do_date: FIXTURE_TODAY, do_time: '10:00' });
    const whole = dataOf(await call('run_view', { view_id: view.id }));
    type Item = { group?: string | null; time?: string; context: boolean; task: { title: string } };
    const place = (i: Item) => [i.time ?? i.group ?? null, i.task.title, i.context];
    const all = (whole['items'] as Item[]).map(place);
    expect(all.filter(([, title]) => title === 'Trip').length).toBeGreaterThan(1); // drawn in several groups
    expect(all).toContainEqual(['10:00', 'Call', false]); // in the timed section, at its time
    const paged: unknown[] = [];
    let cursor: unknown;
    do {
      const page = dataOf(await call('run_view', { view_id: view.id, limit: 1, ...(cursor ? { cursor } : {}) }));
      paged.push(...(page['items'] as Item[]).map(place));
      cursor = page['cursor'];
    } while (cursor !== null);
    expect(paged).toEqual(all);
  });

  it('[AGENT-03] a view that isn’t there is refused as input', async () => {
    const { call } = await readsAccount();
    const gone = await call('run_view', { view_id: 'no-such-view' });
    expect(gone).toMatchObject({ refused: 'input', result: { isError: true } });
    expect(textOf(gone)).toBe(VIEW_GONE_TEXT);
    expect(gone.ids ?? []).toEqual([]); // [AGENT-07] not what the client sent
  });

  it('[AGENT-03] a view needing repair: its problems as data, no items', async () => {
    const { t, call } = await readsAccount();
    const id = await inboxId(call);
    await writtenElsewhere(t, 'view', id, { filter: JSON.stringify({ field: 'gone_prop', op: '=', value: 'x' }) });
    const a = await call('run_view', { view_id: id });
    expect(a.result.isError).toBeFalsy();
    expect((dataOf(a)['problems'] as string[]).length).toBeGreaterThan(0);
    expect(dataOf(a)['items']).toEqual([]);
  });
});

describe('[AGENT-05] query', () => {
  it('[AGENT-05] a filter’s matches, flat; explain answers the filter as written and its count', async () => {
    const { t, call } = await readsAccount();
    await t.task({ title: 'Book the train', tags: ['travel'] });
    await t.task({ title: 'Call the bank' });
    const a = await call('query', { filter: '#travel' });
    expect(textOf(a).split('\n')[0]).toBe('1 task matches.');
    expect((dataOf(a)['items'] as { task: { title: string } }[]).map((i) => i.task.title)).toEqual(['Book the train']);
    expect(a.ids ?? []).toEqual([]);
    const explained = await call('query', { filter: '#travel', explain: true });
    expect(dataOf(explained)).toEqual({ filter: '#travel', count: { rest: 1, someday: 0 } });
  });

  it('[AGENT-05] [FILT-18] a filter that doesn’t read, a WHERE expression refused, or two forms: refused as input', async () => {
    const { call } = await readsAccount();
    const twice = await call('query', { filter: 'open', sql_where: '1' });
    expect(textOf(twice)).toBe(ONE_QUERY_FORM_TEXT);
    for (const args of [{ filter: 'open & (' }, { sql_where: 'SELECT * FROM task' }, {}])
      expect(await call('query', args)).toMatchObject({ refused: 'input', result: { isError: true } });
  });
});

describe('[AGENT-22] get_task', () => {
  it('[AGENT-48] a task’s progress and each open subtask’s, done of all below at every level; a listed task keeps what the list matches', async () => {
    const { t, call } = await readsAccount();
    const plan = await t.task({ title: 'Training plan' });
    const week = await t.task({ title: 'Week 1', parentId: plan });
    await t.task({ title: 'Long run', parentId: week, status: 'done' });
    await t.task({ title: 'Rest day', parentId: week });
    expect(dataOf(await call('get_task', { id: plan }))).toMatchObject({
      task: { id: plan, progress: { done: 1, total: 3 } },
      openSubtasks: [{ id: week, openBelow: 1, progress: { done: 1, total: 2 } }],
    });
    const listed = dataOf(await call('run_view', { view_id: await inboxId(call) }))['items'] as {
      openBelow: number;
      task: Record<string, unknown>;
    }[];
    expect(listed.map((i) => [i.openBelow, 'progress' in i.task])).toContainEqual([2, false]); // the plan, as the list matches
    expect(listed.every((i) => !('progress' in i.task))).toBe(true);
  });

  it('[AGENT-22] [AGENT-03] [DATA-69] a task’s kind, in get_task and in a list (ADR 260)', async () => {
    const { t, call } = await readsAccount();
    const id = await t.task({ title: 'Dentist', kind: 'reminder' });
    const plain = await t.task({ title: 'Call the bank' });
    expect(dataOf(await call('get_task', { id }))).toMatchObject({ task: { id, kind: 'reminder' } });
    expect(dataOf(await call('get_task', { id: plain }))).toMatchObject({ task: { id: plain, kind: 'task' } });
    const listed = dataOf(await call('run_view', { view_id: await inboxId(call) }))['items'] as {
      task: { id: string; kind: string };
    }[];
    expect(listed.map((i) => [i.task.id, i.task.kind]).sort()).toEqual(
      [
        [id, 'reminder'],
        [plain, 'task'],
      ].sort(),
    );
  });

  it('[AGENT-22] a task as read, its id audited; in the Trash, or gone, as it says', async () => {
    const { t, call } = await readsAccount();
    const id = await t.task({ title: 'Call the bank', notes: 'Ask about the fee' });
    const a = await call('get_task', { id });
    expect(dataOf(a)).toMatchObject({
      state: 'task',
      task: { id, title: 'Call the bank', notes: 'Ask about the fee' },
    });
    expect(a.ids).toEqual([id]);
    await trashed(t, id);
    const inTrash = await call('get_task', { id });
    expect(dataOf(inTrash)).toEqual({ state: 'trash' });
    expect(textOf(inTrash).split('\n')[0]).toBe(TASK_IN_TRASH_TEXT);
    const gone = await call('get_task', { id: 'no-such-task' });
    expect(dataOf(gone)).toEqual({ state: 'gone' });
    expect(textOf(gone).split('\n')[0]).toBe(TASK_GONE_TEXT);
    expect(gone.ids ?? []).toEqual([]);
  });
});

describe('[AGENT-49] get_task’s address', () => {
  it('[AGENT-49] the app’s always; the web app’s only once the agent is told where it is', async () => {
    const { t, call } = await readsAccount();
    const id = await t.task({ title: 'Call the bank' });
    expect((dataOf(await call('get_task', { id }))['task'] as { address: unknown }).address).toEqual({
      app: `cinnabar://task/${id}`,
    });
    const told = await servedAccount({ token: tokenEntry('claude'), webApp: 'https://tasks.example.com' });
    const there = await told.t.task({ title: 'Call the bank' });
    expect((dataOf(await told.call('get_task', { id: there }))['task'] as { address: unknown }).address).toEqual({
      app: `cinnabar://task/${there}`,
      web: `https://tasks.example.com/task/${there}`,
    });
  });

  it('[AGENT-49] get_task, create_task and query say how a task links to a note', async () => {
    for (const name of ['get_task', 'create_task', 'query'])
      expect(TOOL_DEFINITIONS.find((d) => d.tool.name === name)?.description).toContain(LINKING_TEXT);
    expect(LINKING_TEXT).toMatch(/property of type url/);
  });
});

describe('[AGENT-15] the reads over tasks without a home time zone', () => {
  it('[AGENT-15] each refuses in its words', async () => {
    const { call } = await readsAccount(null);
    for (const [name, args] of [
      ['run_view', { view_id: 'x' }],
      ['query', { filter: 'open' }],
      ['get_task', { id: 'x' }],
    ] as const) {
      const a = await call(name, args);
      expect(a).toMatchObject({ refused: 'home-zone', result: { isError: true } });
      expect(textOf(a)).toBe(HOME_ZONE_NEEDED_TEXT);
    }
  });
});
