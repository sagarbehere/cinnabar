<script setup lang="ts">
import Combobox from '../components/Combobox.vue';
import type { PickerItem } from '../logic/picker';

// R-26: the one combobox, outside any dialog (PickerDialog's story shows it in its dialog).
const items: PickerItem<string>[] = [
  { pick: 'priority', label: 'Priority', group: 'Properties' },
  { pick: 'estimate', label: 'Estimate', group: 'Properties' },
  { pick: 'energy', label: 'Energy', group: 'Properties' },
  { pick: 'context', label: 'Context', group: 'Properties', hint: 'multi-select' },
  { note: true, label: 'Can’t add this one' },
];
// One combobox per page: two would compete for the focus (and a blurred one empties its text).
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="Combobox" group="pickers">
    <Variant title="grouped, a hint, a disabled item · light" :setup-app="() => setTheme('light')">
      <div class="frame"><Combobox label="Add a property" placeholder="Find a property" :items="items" /></div>
    </Variant>
    <Variant title="grouped, a hint, a disabled item · dark" :setup-app="() => setTheme('dark')">
      <div class="frame"><Combobox label="Add a property" placeholder="Find a property" :items="items" /></div>
    </Variant>
    <Variant title="nothing matches · light" :setup-app="() => setTheme('light')">
      <div class="frame">
        <Combobox label="Add a property" placeholder="Find a property" :items="items" query="zzz" />
      </div>
    </Variant>
    <Variant title="nothing matches · dark" :setup-app="() => setTheme('dark')">
      <div class="frame">
        <Combobox label="Add a property" placeholder="Find a property" :items="items" query="zzz" />
      </div>
    </Variant>
  </Story>
</template>

<style scoped>
.frame {
  width: 320px;
  margin: var(--space-4);
  background: var(--pane);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
}
</style>
