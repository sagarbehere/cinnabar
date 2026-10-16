<script setup lang="ts">
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { dayStartIn } from '@cinnabar/core';
import type { CompileContext } from '@cinnabar/filter';
import ChipChooser from '../components/ChipChooser.vue';
import { createViewEditor, type ViewDraft } from '../logic/view-editor';
import ThemePair from './ThemePair.vue';

// [UI-21] [PROP-14] "Show on each row" (ADR 100): a view on the default chips, and one with its own.
const ctx: CompileContext = { properties: [], today: FIXTURE_TODAY, weekStart: 1, dayStart: (d) => dayStartIn(d, 'UTC') };
const draft: ViewDraft = {
  name: 'Deep work', filter: { all: [] }, sort: { kind: 'manual' }, group_by: null, hierarchy_mode: 'context',
  chips: 'default', chip_props: [], drop_rules: [], pinned: true,
};
const options = [
  { key: 'priority', name: 'Priority', byDefault: true },
  { key: 'estimate', name: 'Estimate', byDefault: true },
  { key: 'energy', name: 'Energy', byDefault: false },
  { key: 'client', name: 'Client', byDefault: false },
];
const onDefault = createViewEditor(draft, () => ctx);
const chosen = createViewEditor({ ...draft, chips: 'chosen', chip_props: ['energy', 'priority', 'client'] }, () => ctx);
</script>

<template>
  <Story title="ChipChooser" group="editor">
    <Variant title="default chips">
      <ThemePair width="520px" height="230px"><div class="pad"><ChipChooser :session="onDefault" :chip-options="options" /></div></ThemePair>
    </Variant>
    <Variant title="chosen for this view">
      <ThemePair width="520px" height="190px"><div class="pad"><ChipChooser :session="chosen" :chip-options="options" /></div></ThemePair>
    </Variant>
  </Story>
</template>

<style scoped>
.pad {
  padding: 24px;
}
</style>
