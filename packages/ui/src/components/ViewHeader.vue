<script setup lang="ts">
// [UI-04] View title in the display serif at 38px, a date subtitle, the filter pill and view options.
import FilterPill from './FilterPill.vue';
import Icon, { type IconName } from './Icon.vue';

defineProps<{ title: string; icon: IconName; tone?: string | undefined; filled?: boolean | undefined; subtitle: string; filterSummary: string }>();
defineEmits<{ 'edit-filter': []; options: [] }>();
</script>

<template>
  <header class="header">
    <div class="titles">
      <div class="title-row">
        <span class="glyph" :class="tone"><Icon :name="icon" :size="26" :filled="filled" :stroke="1.5" /></span>
        <h1 class="title">{{ title }}</h1>
      </div>
      <div class="subtitle">{{ subtitle }}</div>
    </div>
    <FilterPill :summary="filterSummary" @edit="$emit('edit-filter')" />
    <button type="button" class="options" aria-label="View options" @click="$emit('options')"><Icon name="options" :size="17" /></button>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  padding: 44px 48px 8px;
}

.titles {
  flex: 1;
  min-width: 0;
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
  font-size: 14px;
  color: var(--mute);
}

.options {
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

.glyph { display: flex; color: var(--mute); }
.glyph.acc { color: var(--acc); }
.glyph.star { color: var(--star); }
.glyph.red { color: var(--red); }
.glyph.ok { color: var(--ok); }
.glyph.anytime { color: var(--icon-anytime); }
.glyph.someday { color: var(--icon-someday); }
.glyph.logbook { color: var(--icon-logbook); }
</style>
