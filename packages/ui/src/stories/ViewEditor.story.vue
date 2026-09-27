<script setup lang="ts">
import type { CompileContext } from '@cmtodo/filter';
import ViewEditor, { type PreviewRow, type RuleCheck, type ViewDraft } from '../components/ViewEditor.vue';
import ThemePair from './ThemePair.vue';

const compile: CompileContext = {
  properties: [
    { id: 'p', key: 'priority', type: 'select', options: ['P1', 'P2', 'P3'].map((l) => ({ id: `o-${l}`, label: l })) },
    { id: 'e', key: 'estimate', type: 'duration' },
  ],
  today: '2026-09-27',
  weekStart: 1,
};
const draft: ViewDraft = {
  name: 'This week',
  filter: { all: [
    { field: 'do_date', op: 'within', value: { rel: 'this_week' } },
    { field: 'status', op: 'eq', value: 'open' },
    { any: [{ field: 'tags', op: 'has_any', value: ['work', 'vps'] }, { field: 'priority', op: 'gte', value: 'o-P2' }] },
  ] },
  sort: { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }, { field: 'priority', dir: 'desc' }] },
  group_by: { by: 'root' }, hierarchy_mode: 'context', chip_props: ['priority', 'estimate'],
  drop_rules: [{ field: 'deadline', action: 'set_if_empty', value: { rel: 'end_of_week' } }, { field: 'tags', action: 'add', value: 'work' }],
  completed_children: 'collapsed', pinned: true,
};
const rows: PreviewRow[] = [
  { id: 'a', title: 'Todo app', depth: 0, heading: true, meta: 'context' },
  { id: 'b', title: 'Raw SQL WHERE through Kysely', depth: 1, heading: false, meta: 'P1 · 1h' },
  { id: 'c', title: 'Relay on sync host', depth: 1, heading: false, meta: '1h' },
  { id: 'd', title: 'Service the water purifier', depth: 0, heading: false, meta: 'P2' },
];
const ok: RuleCheck = { inferred: [{ field: 'do_date', action: 'set', value: 'Today' }], alreadyMatches: false, problems: [] };
const bad: RuleCheck = { inferred: [], alreadyMatches: false, problems: ['A new task: These rules don’t make the task match “This week”.'] };
const chipOptions = [{ key: 'priority', name: 'Priority' }, { key: 'estimate', name: 'Estimate' }, { key: 'energy', name: 'Energy' }];
</script>

<template>
  <Story title="ViewEditor" group="editor">
    <Variant title="builder with rules and preview">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor mode="edit" :initial="draft" :ctx="compile" :compile="compile" :preview="{ count: 14, rows }" :check="ok" :chip-options="chipOptions" />
      </ThemePair>
    </Variant>
    <Variant title="blocking rule warning">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor mode="new" :initial="{ ...draft, name: 'Deep work' }" :ctx="compile" :compile="compile" :preview="{ count: 4, rows }" :check="bad" :chip-options="chipOptions" />
      </ThemePair>
    </Variant>
    <Variant title="SQL tab">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor mode="edit" initial-tab="sql" :initial="draft" :ctx="compile" :compile="compile" :preview="{ count: 14, rows }" :check="ok" :chip-options="chipOptions" />
      </ThemePair>
    </Variant>
  </Story>
</template>
