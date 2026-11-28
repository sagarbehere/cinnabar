<script setup lang="ts">
// [UI-60] A help page in the right-hand pane, beside the list (read while you type).
import Pane from './Pane.vue';
import PaneHeader from './PaneHeader.vue';

defineProps<{
  title: string;
  lead?: string | undefined;
  /** [UI-84] On the phone, a screen with "‹". */ phone?: boolean | undefined;
}>();
// [CMD-50] Its × closes the side pane only (ADR 101).
</script>

<template>
  <Pane :label="`Help: ${title}`">
    <PaneHeader close-label="Close help" :phone="phone">
      <span class="eyebrow section-label">Help</span>
    </PaneHeader>
    <h2 class="title pane-title">{{ title }}</h2>
    <p v-if="lead" class="lead">{{ lead }}</p>
    <slot />
  </Pane>
</template>

<style scoped>
.title {
  margin: var(--space-2) 0 var(--space-1);
}

.lead {
  margin: 0 0 var(--space-1);
  font-size: var(--text-note);
  color: var(--mute);
}
</style>
