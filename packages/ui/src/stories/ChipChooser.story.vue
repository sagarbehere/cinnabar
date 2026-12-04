<script setup lang="ts">
import type { CompileContext } from '@cinnabar/filter';
import ChipChooser from '../components/ChipChooser.vue';
import { createViewEditor, type ViewDraft } from '../logic/view-editor';
import ThemePair from './ThemePair.vue';
import { EDITOR_CONTEXT } from '../testing';

// [UI-21] [PROP-14] "Show on each row" (ADR 100): a view on the default chips, and one with its own.
const ctx: CompileContext = { ...EDITOR_CONTEXT, properties: [] };
const draft: ViewDraft = {
  name: 'Deep work',
  icon: 'briefcase',
  filter: { all: [] },
  sort: { kind: 'manual' },
  group_by: null,
  hierarchy_mode: 'context',
  chips: 'default',
  chip_props: [],
  drop_rules: [],
  pinned: true,
  layout_opts: {},
};
const options = [
  { key: 'priority', name: 'Priority', byDefault: true },
  { key: 'estimate', name: 'Estimate', byDefault: true },
  { key: 'energy', name: 'Energy', byDefault: false },
  { key: 'client', name: 'Client', byDefault: false },
];
const onDefault = createViewEditor(draft, () => ctx, 'builder', { countByDefault: 'excluding' });
const chosen = createViewEditor(
  { ...draft, chips: 'chosen', chip_props: ['energy', 'priority', 'client'] },
  () => ctx,
  'builder',
  { countByDefault: 'excluding' },
);
</script>

<template>
  <Story title="ChipChooser" group="editor">
    <Variant title="default chips">
      <ThemePair width="520px" height="230px"
        ><div class="pad"><ChipChooser :session="onDefault" :chip-options="options" /></div
      ></ThemePair>
    </Variant>
    <Variant title="chosen for this view">
      <ThemePair width="520px" height="190px"
        ><div class="pad"><ChipChooser :session="chosen" :chip-options="options" /></div
      ></ThemePair>
    </Variant>
  </Story>
</template>

<style scoped>
.pad {
  padding: var(--space-6);
}
</style>
