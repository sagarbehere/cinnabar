<script setup lang="ts">
// [UI-04] [UI-63] A screen's header in the list's place (ADR 132): its glyph and title in the display serif,
// a subtitle under them, and the screen's actions at the end, wrapping under the title when narrow. The
// view's header and the Trash draw it. `beside-title`: a control beside the title ([UI-96] New task); its width counts
// with the title's, never with the subtitle's, which changes with the selection.
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';

defineProps<{ title: string; icon: IconName; tone?: ViewTone | undefined; filled?: boolean | undefined }>();
</script>

<template>
  <header class="header">
    <div class="titles">
      <div class="title-row">
        <span class="glyph" :class="`tone-${tone ?? 'mute'}`"
          ><Icon :name="icon" size="xl" :filled="filled" :stroke="1.5"
        /></span>
        <h1 class="title screen-title">{{ title }}</h1>
        <slot name="beside-title" />
      </div>
      <div class="subtitle"><slot name="subtitle" /></div>
    </div>
    <div class="actions"><slot name="actions" /></div>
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
}

.subtitle {
  padding-left: 38px;
  white-space: nowrap;
  font-size: var(--text-subtitle);
  color: var(--mute);
}

.actions {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  margin-left: auto;
}

.actions > :slotted(:first-child) {
  min-width: 0;
}

.glyph {
  display: flex;
}
</style>
