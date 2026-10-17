<script setup lang="ts">
// [UI-04] View title in the display serif at 38px, a date subtitle, the filter pill, the quick filter ([UI-59]) and view options.
import CommandButton from './CommandButton.vue';
import FilterPill from './FilterPill.vue';
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';
import ScreenHeader from './ScreenHeader.vue';

defineProps<{
  title: string; icon: IconName; tone?: ViewTone | undefined; filled?: boolean | undefined; subtitle: string; filterSummary: string;
  /** [UI-49] How many tasks are selected (shown from two up, as a button that opens the pane). */
  selected?: number | undefined;
  /** [UI-59] The quick filter is open. */
  quickOn?: boolean | undefined;
}>();
// [UI-61] Each button runs the command its tooltip names (ADR 101): View options is view.edit, which has no key (Q13).
</script>

<template>
  <ScreenHeader :title="title" :icon="icon" :tone="tone" :filled="filled">
    <template #subtitle>
      {{ subtitle }}<template v-if="(selected ?? 0) > 1"> · <CommandButton command="detail.open" label="Open details" class="selected">{{ selected }} selected</CommandButton></template>
    </template>
    <!-- When the list is narrow, these wrap onto their own line under the title ([UI-04]). -->
    <template #actions>
      <FilterPill :summary="filterSummary" />
      <CommandButton command="view.quickFilter" label="Quick filter" class="options" :class="{ on: quickOn }" aria-label="Quick filter" :aria-pressed="quickOn ? 'true' : 'false'">
        <Icon name="list-filter" :size="17" />
      </CommandButton>
      <CommandButton command="view.edit" label="View options" class="options" aria-label="View options"><Icon name="options" :size="17" /></CommandButton>
    </template>
  </ScreenHeader>
</template>

<style scoped>
.selected {
  padding: 0;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  cursor: pointer;
}

.options {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.options.on {
  color: var(--acc);
}
</style>
