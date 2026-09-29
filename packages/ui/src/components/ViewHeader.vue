<script setup lang="ts">
// [UI-04] View title in the display serif at 38px, a date subtitle, the filter pill, the quick filter ([UI-59]) and view options.
import { useKeyHint } from '../logic/key-hints';
import FilterPill from './FilterPill.vue';
import Icon, { type IconName } from './Icon.vue';

defineProps<{
  title: string; icon: IconName; tone?: string | undefined; filled?: boolean | undefined; subtitle: string; filterSummary: string;
  /** [UI-49] How many tasks are selected (shown from two up, as a button that opens the pane). */
  selected?: number | undefined;
  /** [UI-59] The quick filter is open. */
  quickOn?: boolean | undefined;
}>();
defineEmits<{ 'quick-filter': []; options: []; 'open-selection': [] }>();
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <header class="header">
    <div class="titles">
      <div class="title-row">
        <span class="glyph" :class="tone"><Icon :name="icon" :size="26" :filled="filled" :stroke="1.5" /></span>
        <h1 class="title">{{ title }}</h1>
      </div>
      <div class="subtitle">
        {{ subtitle }}<template v-if="(selected ?? 0) > 1"> · <button type="button" class="selected" :title="hint('Open details', 'detail.open')" @click="$emit('open-selection')">{{ selected }} selected</button></template>
      </div>
    </div>
    <!-- When the list is narrow, these wrap onto their own line under the title ([UI-04]). -->
    <div class="actions">
      <FilterPill :summary="filterSummary" />
      <button
        type="button" class="options" :class="{ on: quickOn }" aria-label="Quick filter" :title="hint('Quick filter', 'view.quickFilter')" :aria-pressed="quickOn ? 'true' : 'false'"
        @click="$emit('quick-filter')"
      >
        <Icon name="list-filter" :size="17" />
      </button>
      <button type="button" class="options" aria-label="View options" :title="hint('View options', 'view.editFilter')" @click="$emit('options')"><Icon name="options" :size="17" /></button>
    </div>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px 12px;
  padding: 44px 48px 8px;
}

.titles {
  flex: 1 0 auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 38px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.subtitle {
  padding-left: 38px;
  white-space: nowrap;
  font-size: 14px;
  color: var(--mute);
}

.actions {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  margin-left: auto;
}

.actions > :first-child {
  min-width: 0;
}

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
  border-radius: 8px;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.options.on {
  color: var(--acc);
}

.glyph { display: flex; color: var(--mute); }
.glyph.acc { color: var(--acc); }
.glyph.star { color: var(--star); }
.glyph.red { color: var(--red); }
.glyph.ok { color: var(--ok); }
.glyph.anytime { color: var(--icon-anytime); }
.glyph.someday { color: var(--icon-someday); }
.glyph.logbook { color: var(--icon-logbook); }
</style>
