<script setup lang="ts">
// [UI-60] A help page in the right-hand pane, beside the list (read while you type).
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ title: string; lead?: string | undefined }>();
// [CMD-50] Its × closes the side pane only (ADR 101).
</script>

<template>
  <section class="pane" role="region" :aria-label="`Help: ${title}`">
    <div class="head">
      <span class="eyebrow">Help</span>
      <CommandButton command="pane.close" label="Close" class="close" aria-label="Close help"><Icon name="close" :size="16" /></CommandButton>
    </div>
    <h2 class="title">{{ title }}</h2>
    <p v-if="lead" class="lead">{{ lead }}</p>
    <slot />
  </section>
</template>

<style scoped>
.pane {
  width: 408px;
  flex-shrink: 0;
  box-sizing: border-box;
  overflow-y: auto;
  padding: 28px 32px;
  border-left: 1px solid var(--line);
  background: var(--pane);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.close {
  display: flex;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.title {
  margin: 8px 0 4px;
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 500;
}

.lead {
  margin: 0 0 4px;
  font-size: 13.5px;
  color: var(--mute);
}
</style>
