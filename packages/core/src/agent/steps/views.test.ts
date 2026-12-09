// [AGENT-40] [AGENT-13] [AGENT-23] `create_view`, `update_view` and `delete_view`, through the agent's runner as the tools
// run them: fields as `list_views` lists them, each taken only as the app reads it; a stale edit and a section moved
// alongside other fields refused, nothing written.
import { describe, expect, it } from 'vitest';
import { getView, loadSidebarGroups, loadViews } from '../../views';
import { viewFieldsAsRead } from '../../view-as-read';
import { agentAccount, sidebarGroup, writtenElsewhere } from '../../testing';
import { ceilingUsed } from '../ceiling';
import { viewSection } from '../reads';
import type { AgentToken } from '../runner';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'organiser', ceiling: 100 };

async function setUp() {
  const { t, runner } = await agentAccount();
  const run = <T extends 'create_view' | 'update_view' | 'delete_view'>(
    tool: T,
    input: Parameters<typeof runner.step<T>>[2],
  ) => runner.step(hermes, { tool }, input);
  const made = async (name = 'Errands') => {
    const r = await run('create_view', { name, filter: '#errands' });
    if (r.kind !== 'done') throw new Error(JSON.stringify(r));
    return r.changed.views[0]!;
  };
  const read = async (id: string) => viewFieldsAsRead(await getView(t.ctx, id), await t.schema());
  return { t, runner, run, made, read };
}

describe('[AGENT-30] a view step and the ceiling', () => {
  it('[AGENT-30] a view made, changed or deleted changes no task and counts as one; past the ceiling it is refused saying so', async () => {
    const { t, runner, made } = await setUp();
    const id = await made();
    expect((await ceilingUsed(t.ctx, hermes.id)).tasks).toBe(1);
    const full = { ...hermes, ceiling: 1 };
    const views = (await loadViews(t.ctx)).length;
    expect(await runner.step(full, { tool: 'create_view' }, { name: 'More', filter: '#more' })).toMatchObject({
      kind: 'refused',
      reason: 'ceiling',
      text: 'This changes no task but counts as one; this token can change 0 more this hour (its ceiling is 1).',
      ceiling: { step: { tasks: 1 }, tasks: { remaining: 0 }, noTask: true, label: 'New view' },
    });
    expect(await runner.step(full, { tool: 'delete_view' }, { id })).toMatchObject({ reason: 'ceiling' });
    expect((await loadViews(t.ctx)).length).toBe(views);
    const allowed = await runner.step(
      full,
      { tool: 'create_view', allowed: { tasks: 1, bytes: 10_000 } },
      { name: 'More', filter: '#more' },
    );
    expect(allowed).toMatchObject({ kind: 'done', tasks: 1 });
    expect((await ceilingUsed(t.ctx, hermes.id)).tasks).toBe(2);
  });
});

describe('[AGENT-40] [AGENT-13] create_view', () => {
  it('[AGENT-13] [AGENT-40] makes a view from its filter’s text, unpinned unless asked, in the section named', async () => {
    const { t, run, made, read } = await setUp();
    const id = await made();
    expect(await read(id)).toMatchObject({ name: 'Errands', filter: '#errands', pinned: false });
    const group = await sidebarGroup(t, 'Home');
    const r = await run('create_view', { name: 'Shopping', filter: '#shop', pinned: true, section: group });
    if (r.kind !== 'done') throw new Error(JSON.stringify(r));
    const shop = r.changed.views[0]!;
    expect(await read(shop)).toMatchObject({ pinned: true });
    expect(await viewSection(t.ctx, shop)).toBe(group);
  });

  it('[AGENT-40] a filter that doesn’t parse, or a field the app wouldn’t read as given, is refused naming it, nothing made', async () => {
    const { t, run, read } = await setUp();
    const before = (await loadViews(t.ctx)).length;
    expect(await run('create_view', { name: 'Odd', filter: '#a &' })).toMatchObject({
      reason: 'input',
      text: expect.stringMatching(/^The filter doesn’t read: .* \(line 1, column \d+\)\.$/),
    });
    expect(await run('create_view', { name: 'Odd', filter: '#a', sort: { by: 'banana' } })).toMatchObject({
      reason: 'input',
      text: 'That sort isn’t one the app reads as given: give it as list_views lists one.',
    });
    const today = (await loadViews(t.ctx)).find((v) => v.name === 'Today')!;
    const listed = await read(today.id); // a sort and a grouping as list_views lists them are taken
    expect(
      await run('create_view', { name: 'Ok', filter: '#a', sort: listed.sort, group_by: { by: 'root' } }),
    ).toMatchObject({
      kind: 'done',
    });
    expect((await loadViews(t.ctx)).length).toBe(before + 1);
  });
});

describe('[AGENT-23] [AGENT-40] update_view', () => {
  it('[AGENT-23] sets the fields read as they still are; one changed elsewhere refuses the call, nothing written', async () => {
    const { t, run, made, read } = await setUp();
    const id = await made();
    expect(
      await run('update_view', {
        id,
        name: 'Out and about',
        filter: '#errands | #shop',
        expected: { name: 'Errands', filter: '#errands' },
      }),
    ).toMatchObject({ kind: 'done' });
    expect(await read(id)).toMatchObject({ name: 'Out and about', filter: '#errands | #shop' });
    await writtenElsewhere(t, 'view', id, { name: 'Outside' });
    expect(
      await run('update_view', { id, icon: 'star', name: 'X', expected: { icon: null, name: 'Out and about' } }),
    ).toMatchObject({
      reason: 'stale',
      stale: [{ id, field: 'name', current: 'Outside' }],
    });
    expect((await read(id)).icon).toBeNull();
  });

  it('[AGENT-40] a section alone in its call, checked against the section read; with another field refused', async () => {
    const { t, run, made } = await setUp();
    const id = await made();
    const group = await sidebarGroup(t, 'Home');
    expect(
      await run('update_view', { id, section: group, name: 'X', expected: { section: null, name: 'Errands' } }),
    ).toMatchObject({
      reason: 'input',
      text: 'Move a view to a section in a call of its own, without other fields.',
    });
    expect(await run('update_view', { id, section: group, expected: { section: null } })).toMatchObject({
      kind: 'done',
      label: expect.stringContaining('Home'),
    });
    expect(await viewSection(t.ctx, id)).toBe(group);
    expect(await run('update_view', { id, section: null, expected: { section: null } })).toMatchObject({
      reason: 'stale',
      stale: [{ id, field: 'section', current: group }],
    });
    expect((await loadSidebarGroups(t.ctx)).map((g) => g.id)).toContain(group);
  });
});

describe('[AGENT-40] [AGENT-28] each view step taken back by undo', () => {
  it('[AGENT-28] a deleted view comes back; a view moved to a section goes back to the one it was in', async () => {
    const { t, runner, run, made } = await setUp();
    const id = await made();
    const group = await sidebarGroup(t, 'Home');
    await run('update_view', { id, section: group, expected: { section: null } });
    await run('delete_view', { id });
    await runner.undo(hermes, {});
    expect((await loadViews(t.ctx)).some((v) => v.id === id)).toBe(true);
    await runner.undo(hermes, {});
    expect(await viewSection(t.ctx, id)).toBeNull();
  });
});

describe('[AGENT-40] a field the app wouldn’t read as given', () => {
  it.each([
    ['sort', { sort: { by: 'banana' } }],
    ['group_by', { group_by: { by: 'banana' } }],
  ])('[AGENT-40] %s is refused naming it, nothing made', async (field, given) => {
    const { run } = await setUp();
    expect(await run('create_view', { name: 'Odd', filter: '#a', ...given })).toMatchObject({
      reason: 'input',
      text: `That ${field} isn’t one the app reads as given: give it as list_views lists one.`,
    });
  });

  it('[AGENT-40] every field in the form list_views lists it is taken as given', async () => {
    const { t, run, read } = await setUp();
    const today = (await loadViews(t.ctx)).find((v) => v.name === 'Today')!;
    const { name: _name, filter: _filter, ...fields } = await read(today.id);
    expect(await run('create_view', { name: 'Like Today', filter: '#a', ...fields })).toMatchObject({ kind: 'done' });
  });

  it('[AGENT-40] [DROP-08] a rule the app can’t apply is refused as the editor’s Save refuses it', async () => {
    const { run } = await setUp();
    await expect(
      run('create_view', { name: 'Odd', filter: '#a', drop_rules: [{ field: 'nope', action: 'set', value: 1 }] }),
    ).rejects.toThrow(/nope/);
  });

  it('[AGENT-40] pinned and an icon set through update_view against what was read', async () => {
    const { run, made, read } = await setUp();
    const id = await made();
    expect(
      await run('update_view', { id, pinned: true, icon: 'star', expected: { pinned: false, icon: null } }),
    ).toMatchObject({ kind: 'done' });
    expect(await read(id)).toMatchObject({ pinned: true, icon: 'star' });
  });
});

describe('[AGENT-40] delete_view', () => {
  it('[AGENT-40] [VIEW-02] deletes a view as the app does', async () => {
    const { t, run, made } = await setUp();
    const id = await made();
    expect(await run('delete_view', { id })).toMatchObject({ kind: 'done' });
    expect((await loadViews(t.ctx)).some((v) => v.id === id)).toBe(false);
  });
});
