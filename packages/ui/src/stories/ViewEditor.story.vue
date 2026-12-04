<script setup lang="ts">
import ViewEditor from '../components/ViewEditor.vue';
import { createViewEditor, type PreviewRow, type RuleCheck, type ViewDraft } from '../logic/view-editor';
import ThemePair from './ThemePair.vue';
import { EDITOR_CONTEXT } from '../testing';

const compile = EDITOR_CONTEXT;
const draft: ViewDraft = {
  name: 'This week',
  icon: null,
  filter: {
    all: [
      { field: 'do_date', op: 'within', value: { rel: 'this_week' } },
      { field: 'status', op: 'eq', value: 'open' },
      {
        any: [
          { field: 'tags', op: 'has_any', value: ['work', 'vps'] },
          { field: 'priority', op: 'gte', value: 'o-p2' },
        ],
      },
    ],
  },
  sort: {
    kind: 'fields',
    fields: [
      { field: 'do_date', dir: 'asc' },
      { field: 'priority', dir: 'desc' },
    ],
  },
  group_by: { by: 'root' },
  hierarchy_mode: 'context',
  chips: 'chosen',
  chip_props: ['priority', 'estimate'],
  drop_rules: [
    { field: 'deadline', action: 'set_if_empty', value: { rel: 'end_of_week' } },
    { field: 'tags', action: 'add', value: 'work' },
  ],
  pinned: true,
  layout_opts: {},
};
const task = (id: string, title: string, depth: number, context: boolean, meta: string): PreviewRow => ({
  kind: 'task',
  key: id,
  id,
  title,
  depth,
  context,
  meta,
});
const rows: PreviewRow[] = [
  task('a', 'Todo app', 0, true, ''),
  task('b', 'Raw SQL WHERE through Kysely', 1, false, 'P1 · 1h'),
  task('c', 'Relay on sync host', 1, false, '1h'),
  task('d', 'Service the water purifier', 0, false, 'P2'),
];
const ok: RuleCheck = {
  inferred: [{ field: 'do_date', action: 'set', value: 'Today' }],
  alreadyMatches: false,
  problems: [],
  blocking: false,
  status: { tone: 'ok', text: 'A task changed by these rules will match this view.' },
};
const bad: RuleCheck = {
  inferred: [],
  alreadyMatches: false,
  problems: ['A new task: These rules don’t make the task match “This week”.'],
  blocking: true,
  status: { tone: 'blocking', text: 'A new task: These rules don’t make the task match “This week”.' },
};
// ADR 099: each variant binds to its own session, as each opening does (made once, not per render).
const session = (d: ViewDraft, tab?: 'text', stored?: ViewDraft) =>
  createViewEditor(d, () => compile, tab, { ...(stored ? { stored } : {}), countByDefault: 'excluding' }); // a person's view, as core would say
const editing = session(draft);
// A new view: the default chips; nothing stored yet, so its rules are a change Save would write, and the blocking rule
// keeps Save disabled (D99), as the app opens one (`editor.ts`: stored as `draftOf` of no view).
const creatingDraft: ViewDraft = { ...draft, name: 'Deep work', chips: 'default' };
const creating = session(creatingDraft, undefined, { ...creatingDraft, drop_rules: [] });
const onText = session(draft, 'text');
const leaving = session(draft);
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
const chipOptions = [
  { key: 'priority', name: 'Priority', byDefault: true },
  { key: 'estimate', name: 'Estimate', byDefault: false },
  { key: 'energy', name: 'Energy', byDefault: false },
];
const tags = ['calls', 'home', 'work'];
/** [UI-94] The largest text size, as Settings → General sets it (`--title-size`), in the light theme. */
const largestText = () => {
  setTheme('light');
  document.documentElement.style.setProperty('--title-size', '24');
};
</script>

<template>
  <Story title="ViewEditor" group="editor">
    <Variant title="builder with rules and preview">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor
          mode="edit"
          :session="editing"
          :ctx="compile"
          :compile="compile"
          :preview="{ count: { rest: 10, someday: 4 }, rows }"
          :check="ok"
          :chip-options="chipOptions"
          :tags="tags"
        />
      </ThemePair>
    </Variant>
    <Variant title="blocking rule warning">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor
          mode="new"
          :session="creating"
          :ctx="compile"
          :compile="compile"
          :preview="{ count: { rest: 4, someday: 0 }, rows }"
          :check="bad"
          :chip-options="chipOptions"
          :tags="tags"
        />
      </ThemePair>
    </Variant>
    <Variant title="Text tab">
      <ThemePair width="1400px" height="1000px">
        <ViewEditor
          mode="edit"
          :session="onText"
          :ctx="compile"
          :compile="compile"
          :preview="{ count: { rest: 10, someday: 4 }, rows }"
          :check="ok"
          :chip-options="chipOptions"
          :tags="tags"
        />
      </ThemePair>
    </Variant>
    <!-- [UI-67] The question is a modal over the editor (ADR 105), so one theme, as ConfirmDialog's story draws both. -->
    <Variant title="a sidebar view clicked with unsaved changes" :setup-app="() => setTheme('light')">
      <div style="width: min(1400px, 100%); height: 1000px">
        <ViewEditor
          mode="edit"
          :session="leaving"
          :ctx="compile"
          :compile="compile"
          :preview="{ count: { rest: 10, someday: 4 }, rows }"
          :check="ok"
          :chip-options="chipOptions"
          :tags="tags"
          :leaving="draft.name"
        />
      </div>
    </Variant>
    <!-- [UI-94] ADR 248: the Display section's labels at the largest text size: a two-word label wraps in its column -->
    <Variant title="at the largest text size (24px)" :setup-app="largestText">
      <div style="width: min(1400px, 100%); height: 2400px">
        <ViewEditor
          mode="edit"
          :session="editing"
          :ctx="compile"
          :compile="compile"
          :preview="{ count: { rest: 10, someday: 4 }, rows }"
          :check="ok"
          :chip-options="chipOptions"
          :tags="tags"
        />
      </div>
    </Variant>
  </Story>
</template>
