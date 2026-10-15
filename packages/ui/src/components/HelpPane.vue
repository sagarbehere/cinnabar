<script setup lang="ts">
// [UI-60] A help page in the right-hand pane, beside the list (read while you type).
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';
import Pane from './Pane.vue';

defineProps<{ title: string; lead?: string | undefined }>();
// [CMD-50] Its × closes the side pane only (ADR 101).
</script>

<template>
  <Pane :label="`Help: ${title}`">
    <div class="head">
      <span class="eyebrow">Help</span>
      <CommandButton command="pane.close" label="Close" class="close" aria-label="Close help"><Icon name="close" :size="16" /></CommandButton>
    </div>
    <h2 class="title">{{ title }}</h2>
    <p v-if="lead" class="lead">{{ lead }}</p>
    <slot />
  </Pane>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.eyebrow {
  font-size: var(--text-label);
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
  font-size: var(--text-pane-title);
  font-weight: 500;
}

.lead {
  margin: 0 0 4px;
  font-size: var(--text-note);
  color: var(--mute);
}
</style>
