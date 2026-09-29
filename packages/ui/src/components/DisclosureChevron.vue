<script setup lang="ts">
import { useKeyHint } from '../logic/key-hints';
import Icon from './Icon.vue';

defineProps<{ expanded: boolean; label: string }>();
defineEmits<{ toggle: [] }>();
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <button type="button" tabindex="-1" class="chevron" :aria-label="label" :title="hint(expanded ? 'Collapse' : 'Expand', expanded ? 'tree.collapse' : 'tree.expand')" @click.stop="$emit('toggle')">
    <Icon :name="expanded ? 'chevron-down' : 'chevron-right'" :size="12" :stroke="2.25" />
  </button>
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
