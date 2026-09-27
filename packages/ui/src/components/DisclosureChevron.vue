<script setup lang="ts">
import Icon from './Icon.vue';

defineProps<{ expanded: boolean; label: string }>();
defineEmits<{ toggle: [] }>();
</script>

<template>
  <button type="button" tabindex="-1" class="chevron" :aria-label="label" @click.stop="$emit('toggle')">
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
