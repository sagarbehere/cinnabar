import { NEW_VIEW, viewAsStored, type View } from '@cinnabar/core';
import { formatFilter, type CompileContext } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import type { BuilderCondition } from './builder';
import {
  canSave,
  changedFields,
  createViewEditor,
  draftAsView,
  draftOf,
  previewRows,
  previewMore,
  toViewInput,
  type RuleCheck,
  type ViewDraft,
} from './view-editor';
import { EDITOR_CONTEXT } from '../testing';

const ctx = EDITOR_CONTEXT; // R-338
/** [VIEW-21] A view whose count the sidebar shows unless chosen otherwise: what core says of a person's view. */
const ON = { countByDefault: 'excluding' as const };

const draft: ViewDraft = {
  name: 'Work',
  icon: null,
  filter: { field: 'tags', op: 'has_any', value: ['work'] },
  sort: { kind: 'manual' },
  group_by: null,
  hierarchy_mode: 'context',
  chips: 'default',
  chip_props: [],
  drop_rules: [{ field: 'tags', action: 'add', value: 'work' }],
  pinned: true,
  layout_opts: {},
};
const open = (d: ViewDraft = draft, tab?: 'builder' | 'text') => createViewEditor(d, () => ctx, tab, ON);
const firstCondition = (e: ReturnType<typeof open>) => e.state.builder.items[0] as BuilderCondition;

describe('the view editor’s session (ADR 099)', () => {
  it('[UI-67] has no changes when it opens, and its draft is the view as it opened', () => {
    const e = open();
    expect(e.hasChanges.value).toBe(false);
    expect(e.validDraft.value).toEqual(draft);
    expect(e.openedName).toBe('Work');
  });

  it('[UI-67] an edited name is a change; typing it back is none', () => {
    const e = open();
    e.setName('Work stuff');
    expect(e.hasChanges.value).toBe(true);
    expect(e.validDraft.value?.name).toBe('Work stuff');
    expect(e.openedName).toBe('Work');
    e.setName('Work');
    expect(e.hasChanges.value).toBe(false);
  });

  it('[UI-67] [UI-21] a chosen icon is a change (Discard asks); choosing the one it had is none', () => {
    const e = open();
    e.setIcon('briefcase');
    expect([e.hasChanges.value, e.validDraft.value?.icon]).toEqual([true, 'briefcase']);
    e.setIcon(draft.icon ?? 'filter');
    expect(e.hasChanges.value).toBe(draft.icon === null); // the draft opened with none: the filter icon is a choice
  });

  it('[UI-67] an edit put back is no change, for a filter and a sort stored in another key order (R-129)', () => {
    // As an import, an older version or the agent can store them: the same values, keys in another order.
    const stored: ViewDraft = {
      ...draft,
      filter: { value: 'work', op: 'contains', field: 'tags' } as never,
      sort: { fields: [{ dir: 'asc', field: 'due_date' }], kind: 'fields' } as never,
    };
    const e = open(stored);
    expect(e.hasChanges.value).toBe(false);
    e.setValue(firstCondition(e), 'workx');
    expect(e.hasChanges.value).toBe(true);
    e.setValue(firstCondition(e), 'work');
    expect(e.hasChanges.value).toBe(false);
    expect(changedFields(stored, e.validDraft.value!)).toEqual({});
  });

  it('[UI-67] [UI-20] text that doesn’t read is a change, and nothing can be saved', () => {
    const e = open(draft, 'text');
    e.setText('#work & (');
    expect(e.filterError.value).not.toBeNull();
    expect(e.hasChanges.value).toBe(true);
    expect(e.validDraft.value).toBeNull();
    expect(e.state.draft.filter).toEqual(draft.filter); // the last valid filter stays
  });

  it('[UI-67] [UI-20] a Builder row that doesn’t read is a change, and nothing can be saved', () => {
    const e = open();
    e.setField(firstCondition(e), 'due_date');
    e.setOp(firstCondition(e), 'eq');
    e.setValue(firstCondition(e), 'not a date');
    expect(e.state.builderError).not.toBeNull();
    expect(e.hasChanges.value).toBe(true);
    expect(e.validDraft.value).toBeNull();
  });

  it('[UI-67] [DROP-08] a rule that doesn’t read is a change, and nothing can be saved', () => {
    const e = open();
    e.setRuleValue(e.state.rules[0]!, '');
    expect(e.ruleError.value?.error).toBe('Enter a value.');
    expect(e.hasChanges.value).toBe(true);
    expect(e.validDraft.value).toBeNull();
  });

  it('[UI-20] another tab starts from the last valid filter', () => {
    const home = formatFilter({ field: 'tags', op: 'has_any', value: ['home'] }, ctx);
    const e = open(draft, 'text');
    e.setText(home);
    e.setText(`${home} & (`); // doesn't read: the draft keeps the last that did
    e.selectTab('builder');
    expect(e.state.tab).toBe('builder');
    expect(e.state.builderError).toBeNull();
    expect(e.state.builder.items).toHaveLength(1);
    expect(firstCondition(e).value).toContain('home');
    e.selectTab('text');
    expect(e.state.text).toBe(home);
    expect(e.filterError.value).toBeNull();
  });

  it('[DROP-08] the draft as saved carries the rules once they read', () => {
    const e = open();
    e.addRule();
    const added = e.state.rules[1]!;
    e.setRuleField(added, 'priority');
    e.setRuleValue(added, 'P2');
    expect(e.validDraft.value?.drop_rules).toEqual([
      { field: 'tags', action: 'add', value: 'work' },
      { field: 'priority', action: added.action, value: 'o-p2' },
    ]);
  });

  it('[UI-67] [DROP-08] a rule naming a select’s option is no change when it opens', () => {
    const e = open({ ...draft, drop_rules: [{ field: 'priority', action: 'set', value: 'o-p2' }] });
    expect(e.state.rules[0]!.value).toBe('P2');
    expect(e.hasChanges.value).toBe(false);
  });

  it('[UI-20] reads the schema at each use, so a refreshed one applies', () => {
    let schema: CompileContext = { ...ctx, properties: [] };
    const e = createViewEditor(draft, () => schema, 'text', ON);
    e.setText('priority = P1');
    expect(e.filterError.value).not.toBeNull();
    schema = ctx; // the refresh brings the property
    e.setText('priority = P1');
    expect(e.filterError.value).toBeNull();
  });

  it('[UI-20] a view that needs repair opens on its text, saying why (ADR 098)', () => {
    const e = open({ ...draft, filter: { field: 'gone', op: 'eq', value: 'x' } }, 'text');
    expect(e.filterError.value).not.toBeNull();
    expect(e.validDraft.value).toBeNull();
  });

  it('[PROP-14] choosing its own chips starts from the default chips, and switching back keeps the list', () => {
    const e = open();
    e.setChips('chosen', ['priority', 'estimate']);
    expect(e.validDraft.value).toMatchObject({ chips: 'chosen', chip_props: ['priority', 'estimate'] });
    e.removeChip('estimate');
    e.setChips('default', ['priority', 'estimate']);
    expect(e.validDraft.value).toMatchObject({ chips: 'default', chip_props: ['priority'] });
    e.setChips('chosen', ['priority', 'estimate']); // the kept list, not the defaults again
    expect(e.validDraft.value?.chip_props).toEqual(['priority']);
  });

  it('[UI-21] chips are added once, removed, and moved by a drag or a step, within the list', () => {
    const e = open({ ...draft, chips: 'chosen', chip_props: ['a', 'b', 'c'] });
    e.addChip('d');
    e.addChip('a');
    expect(e.state.draft.chip_props).toEqual(['a', 'b', 'c', 'd']);
    e.moveChip('a', { delta: 1 });
    expect(e.state.draft.chip_props).toEqual(['b', 'a', 'c', 'd']);
    e.moveChip('b', { delta: -1 });
    e.moveChip('d', { index: 0 });
    expect(e.state.draft.chip_props).toEqual(['d', 'b', 'a', 'c']);
    e.moveChip('c', { delta: 5 });
    e.removeChip('b');
    expect(e.state.draft.chip_props).toEqual(['d', 'a', 'c']);
    expect(e.hasChanges.value).toBe(true);
  });
});

describe('[VIEW-18] the groups’ order in the editor (ADR 212’s amendment, point 10)', () => {
  it('[UI-21] sets the direction and “No value”’s place on a field grouping; a new grouping starts at the defaults; none on top-level task', () => {
    const e = open({ ...draft, group_by: { by: 'field', field: 'do_date' } });
    e.setGroupOrder({ dir: 'desc' });
    e.setGroupOrder({ empty: 'last' });
    expect(e.state.draft.group_by).toEqual({ by: 'field', field: 'do_date', dir: 'desc', empty: 'last' });
    e.setGroup('due_date');
    expect(e.state.draft.group_by).toEqual({ by: 'field', field: 'due_date' });
    e.setGroup('root');
    e.setGroupOrder({ dir: 'desc' });
    expect(e.state.draft.group_by).toEqual({ by: 'root' });
  });
});

describe('[UI-21] the live preview', () => {
  const t = (n: number) => ({ kind: 'task', key: `t${n}` });
  const h = (title: string) => ({ kind: 'group', key: `h:${title}` });

  it('[UI-21] lists the first 12 matching tasks', () => {
    const rows = Array.from({ length: 15 }, (_, i) => t(i));
    expect(previewRows(rows)).toEqual(rows.slice(0, 12));
    expect(previewRows([t(1), t(2)])).toEqual([t(1), t(2)]);
  });

  it('[UI-21] [VIEW-18] ADR 212’s amendment, points 8 and 14: every group’s heading, in the list’s order, with up to 3 of its rows', () => {
    const rows = [h('P1'), ...Array.from({ length: 10 }, (_, i) => t(i)), h('P2'), t(10), t(11), h('No value'), t(12)];
    expect(previewRows(rows).map((r) => r.key)).toEqual([
      'h:P1',
      't0',
      't1',
      't2',
      'h:P2',
      't10',
      't11',
      'h:No value',
      't12',
    ]);
    expect(previewRows([h('P1'), h('P2'), t(1)]).map((r) => r.key)).toEqual(['h:P2', 't1']); // a heading with no task shown
    const many = Array.from({ length: 8 }, (_, g) => [
      h(`G${g}`),
      t(g * 10),
      t(g * 10 + 1),
      t(g * 10 + 2),
      t(g * 10 + 3),
    ]).flat();
    expect(previewRows(many).filter((r) => r.kind === 'group')).toHaveLength(8); // past 12 tasks: every group still shown
  });

  it('[UI-21] [VIEW-20] ungrouped, the "At a set time" section’s heading above its tasks, the first 12 in all', () => {
    const section = { kind: 'section', key: '~heading' };
    const rows = [section, t(0), t(1), ...Array.from({ length: 12 }, (_, i) => t(i + 2))];
    expect(previewRows(rows).map((r) => r.key)).toEqual(['~heading', ...Array.from({ length: 12 }, (_, i) => `t${i}`)]);
  });

  it('[UI-21] [VIEW-20] the rest’s heading below the section shows above the rest’s first task, among the first 12', () => {
    const rows = [{ kind: 'section', key: '~heading' }, t(0), { kind: 'section', key: '~rest' }, t(1), t(2)];
    expect(previewRows(rows).map((r) => r.key)).toEqual(['~heading', 't0', '~rest', 't1', 't2']);
    const full = [{ kind: 'section', key: '~heading' }, ...Array.from({ length: 12 }, (_, i) => t(i))];
    expect(previewRows([...full, { kind: 'section', key: '~rest' }, t(12)]).map((r) => r.key)).not.toContain('~rest'); // past 12: not drawn
  });

  it('[UI-21] [VIEW-20] grouped, the rest’s heading and the first group’s both show above that group’s first task', () => {
    const rows = [
      { kind: 'section', key: '~heading' },
      t(0),
      { kind: 'section', key: '~rest' },
      { kind: 'group', key: 'h:p1' },
      t(1),
    ];
    expect(previewRows(rows).map((r) => r.key)).toEqual(['~heading', 't0', '~rest', 'h:p1', 't1']);
  });
});

describe('the draft and what Save stores (R-68)', () => {
  const stored: View = {
    id: 'v1',
    name: 'Deep work',
    icon: 'star',
    color: null,
    filter: { field: 'title', op: 'contains', value: 'x' },
    layout: 'list',
    layout_opts: { density: 'compact' },
    sort: { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] },
    group_by: { by: 'field', field: 'do_date' },
    hierarchy_mode: 'flat',
    chips: 'chosen',
    chip_props: ['priority'],
    drop_rules: [],
    pinned: false,
    sidebar_group_id: 'g1',
    order_key: 'a0',
    is_builtin: false,
  } as View;

  it('[UI-21] a view round-trips: every column the editor shows comes back as it was stored', () => {
    const input = toViewInput(draftOf(stored, EDITOR_CONTEXT));
    expect(input).toEqual({
      name: stored.name,
      icon: stored.icon, // [VIEW-01] ADR 228
      filter: stored.filter,
      sort: stored.sort,
      group_by: stored.group_by,
      hierarchy_mode: stored.hierarchy_mode,
      chips: stored.chips,
      chip_props: stored.chip_props,
      drop_rules: stored.drop_rules,
      pinned: stored.pinned,
      layout_opts: stored.layout_opts, // [VIEW-21] its count's choice among them
    });
    expect(draftAsView(draftOf(stored, EDITOR_CONTEXT), stored)).toEqual(stored);
  });

  it("[VIEW-21] ADR 248: shows the view's default until chosen; choosing writes `layout_opts.count` alone, in the form core reads back, and only when it changed", () => {
    const e = createViewEditor(draftOf(stored, EDITOR_CONTEXT), () => EDITOR_CONTEXT, 'builder', {
      countByDefault: 'off',
    });
    expect(e.countChoice.value).toBe('off');
    e.setCountChoice('including');
    expect([e.countChoice.value, changedFields(e.opened, e.validDraft.value!)]).toEqual([
      'including',
      { layout_opts: { ...stored.layout_opts, count: true } },
    ]);
    e.setCountChoice('excluding');
    expect(changedFields(e.opened, e.validDraft.value!)).toEqual({
      layout_opts: { ...stored.layout_opts, count: 'excluding' },
    });
    e.setCountChoice('off');
    expect([e.countChoice.value, changedFields(e.opened, e.validDraft.value!)]).toEqual([
      'off',
      { layout_opts: { ...stored.layout_opts, count: false } },
    ]);
    expect(
      createViewEditor(draftOf(undefined, { properties: [] }), () => EDITOR_CONTEXT, 'builder', ON).countChoice.value,
    ).toBe('excluding'); // the default given, core's (`countByDefault`)
  });

  it('[VIEW-22] ADR 262: *Parent shows* reads the open count until chosen; choosing writes `layout_opts.below` alone, beside the view’s other display choices', () => {
    const e = createViewEditor(draftOf(stored, EDITOR_CONTEXT), () => EDITOR_CONTEXT, 'builder', ON);
    expect(e.belowChoice.value).toBe('open');
    e.setBelowChoice('progress');
    expect([e.belowChoice.value, changedFields(e.opened, e.validDraft.value!)]).toEqual([
      'progress',
      { layout_opts: { ...stored.layout_opts, below: 'progress' } },
    ]);
    e.setCountChoice('off');
    expect(changedFields(e.opened, e.validDraft.value!)).toEqual({
      layout_opts: { ...stored.layout_opts, count: false, below: 'progress' },
    });
  });

  it('[UI-21] [PROP-14] a new view’s draft starts from core’s defaults, the ones a write fills in', () => {
    const { name, ...rest } = viewAsStored(toViewInput(draftOf(undefined, { properties: [] })));
    expect(name).toBe('');
    const { filter, sort, group_by, hierarchy_mode, chips, chip_props, drop_rules, layout, layout_opts, pinned } = rest;
    expect({
      filter,
      sort,
      group_by,
      hierarchy_mode,
      chips,
      chip_props,
      drop_rules,
      layout,
      layout_opts,
      pinned,
    }).toEqual({ ...NEW_VIEW });
  });
});

describe('what Save of an existing view sends (ADR 126)', () => {
  const opened: ViewDraft = {
    ...draftOf(undefined, { properties: [] }),
    name: 'Deep work',
    filter: { field: 'title', op: 'contains', value: 'x' },
  };
  it('[UI-21] [VIEW-01] ADR 228: the icon is the draft’s: kept as stored, a new view’s none, sent by Save only when changed', () => {
    const stored = { ...viewAsStored({ name: 'Work', filter: { all: [] } }), icon: 'a-newer-builds-icon' };
    expect([draftOf(undefined, { properties: [] }).icon, draftOf(stored, { properties: [] }).icon]).toEqual([
      null,
      'a-newer-builds-icon', // a name this build doesn't draw is kept, never rewritten as the filter icon
    ]);
    expect(changedFields(opened, { ...opened, icon: 'briefcase' })).toEqual({ icon: 'briefcase' });
    expect(toViewInput({ ...opened, icon: 'home' }).icon).toBe('home');
  });

  it('[UI-21] only the settings changed since the editor opened, compared by value', () => {
    expect(changedFields(opened, { ...opened })).toEqual({});
    expect(changedFields(opened, { ...opened, filter: { field: 'title', op: 'contains', value: 'y' } })).toEqual({
      filter: { field: 'title', op: 'contains', value: 'y' },
    });
    expect(changedFields(opened, { ...opened, name: 'Focus', chip_props: ['priority'] })).toEqual({
      name: 'Focus',
      chip_props: ['priority'],
    });
    expect(changedFields(opened, { ...opened, filter: { field: 'title', op: 'contains', value: 'x' } })).toEqual({}); // a new object, the same value
  });
  it("[UI-21] only what the person changed: what saving repairs is core's, at the write (`updateView`, Q74)", () => {
    expect(changedFields(opened, { ...opened, name: 'Focus' })).toEqual({ name: 'Focus' });
  });
  it('[UI-21] the session keeps the draft it opened with', () => {
    const session = createViewEditor(opened, () => ctx, 'builder', ON);
    expect(session.opened).toEqual(opened);
  });
});

describe('[DROP-08] what Save may store', () => {
  const check = (blocking: boolean): RuleCheck => ({
    inferred: [],
    alreadyMatches: false,
    problems: blocking ? ['A new task: …'] : [],
    blocking,
    status: blocking ? { tone: 'blocking', text: 'A new task: …' } : { tone: 'ok', text: '' },
  });

  it('[DROP-08] a named draft that reads, whose rules work, may be saved', () => {
    expect(canSave(open(), check(false))).toBe(true);
    expect(canSave(open(), null)).toBe(true); // no check yet: nothing blocks
  });

  it('[DROP-08] not while the rules you wrote fail, the name is blank or a rule doesn’t read', () => {
    const ruled = open();
    ruled.setRuleValue(ruled.state.rules[0]!, 'home'); // a save that writes the rules
    expect(canSave(ruled, check(true))).toBe(false);
    const unnamed = open();
    unnamed.setName('  ');
    expect(canSave(unnamed, check(false))).toBe(false);
    const unread = open();
    unread.setRuleValue(unread.state.rules[0]!, '');
    expect(unread.validDraft.value).toBeNull();
    expect(canSave(unread, check(false))).toBe(false);
  });

  it('[DROP-08] D99: a save that leaves the filter and the rules alone isn’t refused for rules that stopped fitting since (review F1 of c79a19a)', () => {
    const renamed = open();
    renamed.setName('Work stuff');
    expect(canSave(renamed, check(true))).toBe(true);
  });
});

describe('[UI-21] the preview’s count', () => {
  it('[UI-21] [UI-43] “more” counts the matches not listed; a dimmed context row isn’t one', () => {
    const row = (id: string, context: boolean) => ({
      kind: 'task' as const,
      key: id,
      id,
      title: id,
      depth: 0,
      context,
      meta: '',
    });
    expect(
      previewMore({ count: { rest: 10, someday: 4 }, rows: [row('a', true), row('b', false), row('c', false)] }),
    ).toBe(12);
    expect(
      previewMore({
        count: { rest: 3, someday: 0 },
        rows: [{ kind: 'heading', key: 'h:P1', title: 'P1' }, row('b', false)],
      }),
    ).toBe(2); // a heading is no task
    expect(previewMore({ count: { rest: 2, someday: 0 }, rows: [row('b', false), row('c', false)] })).toBe(0);
  });
});
