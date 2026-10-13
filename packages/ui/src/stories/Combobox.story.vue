<script setup lang="ts">
import Combobox from '../components/Combobox.vue';

// R-26: the one combobox, outside any dialog (PickerDialog's story shows it in its dialog).
const items = [
  { value: 'priority', label: 'Priority', group: 'Properties' },
  { value: 'estimate', label: 'Estimate', group: 'Properties' },
  { value: 'energy', label: 'Energy', group: 'Properties' },
  { value: 'context', label: 'Context', group: 'Properties', hint: 'multi-select' },
  { value: 'gone', label: 'Can’t add this one', disabled: true },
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
      <div class="frame"><Combobox label="Add a property" placeholder="Find a property" :items="items" query="zzz" /></div>
    </Variant>
    <Variant title="nothing matches · dark" :setup-app="() => setTheme('dark')">
      <div class="frame"><Combobox label="Add a property" placeholder="Find a property" :items="items" query="zzz" /></div>
    </Variant>
  </Story>
</template>

<style scoped>
.frame {
  width: 320px;
  margin: 16px;
  background: var(--pane);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
}
</style>
