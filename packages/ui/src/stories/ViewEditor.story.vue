<script setup lang="ts">
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { fixtureOptionId } from '@cinnabar/filter/testing';
import { dayStartIn } from '@cinnabar/core';
import type { CompileContext } from '@cinnabar/filter';
import ViewEditor from '../components/ViewEditor.vue';
import type { PreviewRow, RuleCheck } from '../logic/view-editor';
import { createViewEditor, type ViewDraft } from '../logic/view-editor';
import ThemePair from './ThemePair.vue';

const compile: CompileContext = {
  properties: [
    { id: 'p', key: 'priority', type: 'select', options: ['P1', 'P2', 'P3'].map((l) => ({ id: fixtureOptionId(l), label: l })) },
    { id: 'e', key: 'estimate', type: 'duration' },
  ],
  today: FIXTURE_TODAY,
  weekStart: 1,
  dayStart: (d) => dayStartIn(d, 'UTC'),
};
const draft: ViewDraft = {
  name: 'This week',
  filter: { all: [
    { field: 'do_date', op: 'within', value: { rel: 'this_week' } },
    { field: 'status', op: 'eq', value: 'open' },
    { any: [{ field: 'tags', op: 'has_any', value: ['work', 'vps'] }, { field: 'priority', op: 'gte', value: 'o-p2' }] },
  ] },
  sort: { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }, { field: 'priority', dir: 'desc' }] },
  group_by: { by: 'root' }, hierarchy_mode: 'context', chips: 'chosen', chip_props: ['priority', 'estimate'],
  drop_rules: [{ field: 'deadline', action: 'set_if_empty', value: { rel: 'end_of_week' } }, { field: 'tags', action: 'add', value: 'work' }],
  pinned: true,
};
const rows: PreviewRow[] = [
  { id: 'a', title: 'Todo app', depth: 0, context: true, meta: '' },
  { id: 'b', title: 'Raw SQL WHERE through Kysely', depth: 1, context: false, meta: 'P1 · 1h' },
  { id: 'c', title: 'Relay on sync host', depth: 1, context: false, meta: '1h' },
  { id: 'd', title: 'Service the water purifier', depth: 0, context: false, meta: 'P2' },
];
const ok: RuleCheck = { inferred: [{ field: 'do_date', action: 'set', value: 'Today' }], alreadyMatches: false, problems: [] };
const bad: RuleCheck = { inferred: [], alreadyMatches: false, problems: ['A new task: These rules don’t make the task match “This week”.'] };
// ADR 099: each variant binds to its own session, as each opening does (made once, not per render).
const session = (d: ViewDraft, tab?: 'text') => createViewEditor(d, () => compile, tab);
const editing = session(draft);
const creating = session({ ...draft, name: 'Deep work', chips: 'default' }); // a new view: the default chips
const onText = session(draft, 'text');
const leaving = session(draft);
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
const chipOptions = [{ key: 'priority', name: 'Priority', byDefault: true }, { key: 'estimate', name: 'Estimate', byDefault: false }, { key: 'energy', name: 'Energy', byDefault: false }];
</script>

<template>
  <Story title="ViewEditor" group="editor">
    <Variant title="builder with rules and preview">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor mode="edit" :session="editing" :ctx="compile" :compile="compile" :preview="{ count: 14, rows }" :check="ok" :chip-options="chipOptions" />
      </ThemePair>
    </Variant>
    <Variant title="blocking rule warning">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor mode="new" :session="creating" :ctx="compile" :compile="compile" :preview="{ count: 4, rows }" :check="bad" :chip-options="chipOptions" />
      </ThemePair>
    </Variant>
    <Variant title="Text tab">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor mode="edit" :session="onText" :ctx="compile" :compile="compile" :preview="{ count: 14, rows }" :check="ok" :chip-options="chipOptions" />
      </ThemePair>
    </Variant>
    <!-- [UI-67] The question is a modal over the editor (ADR 105), so one theme, as ConfirmDialog's story draws both. -->
    <Variant title="a sidebar view clicked with unsaved changes" :setup-app="() => setTheme('light')">
      <div style="width: 1400px; height: 1000px">
        <ViewEditor mode="edit" :session="leaving" :ctx="compile" :compile="compile" :preview="{ count: 14, rows }" :check="ok" :chip-options="chipOptions" :leaving="draft.name" />
      </div>
    </Variant>
  </Story>
</template>
