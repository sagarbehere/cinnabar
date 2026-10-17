<script setup lang="ts">
// [UI-05] [UI-51] [UI-60] A side pane's top row (ADR 132): what the pane puts first, and its ×, which runs
// `pane.close`. The detail, bulk and help panes draw it.
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ closeLabel: string }>();
</script>

<template>
  <div class="pane-header">
    <slot />
    <CommandButton command="pane.close" label="Close" class="icon-button" :aria-label="closeLabel"><Icon name="close" :size="16" /></CommandButton>
  </div>
</template>

<style scoped>
.pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
</style>
