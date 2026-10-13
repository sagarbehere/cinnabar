<script setup lang="ts">
// A row's expand/collapse control: runs `tree.expand` or `tree.collapse` on its row ([UI-61], ADR 101).
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

defineProps<{ expanded: boolean; label: string; row: string }>();
</script>

<template>
  <CommandButton
    :command="expanded ? 'tree.collapse' : 'tree.expand'" :label="expanded ? 'Collapse' : 'Expand'" :row="row"
    tabindex="-1" class="chevron" :aria-label="label" @click.stop
  >
    <Icon :name="expanded ? 'chevron-down' : 'chevron-right'" :size="12" :stroke="2.25" />
  </CommandButton>
</template>

<style scoped>
.chevron {
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}
</style>
