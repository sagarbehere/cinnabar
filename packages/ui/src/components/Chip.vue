<script setup lang="ts">
import type { Chip } from '../logic/format';
import Icon from './Icon.vue';

defineProps<{ chip: Chip }>();
</script>

<template>
  <!-- [UI-10] Open subtasks at all levels: a plain number; the full meaning is in the tooltip and for screen readers. -->
  <span v-if="chip.kind === 'open'" class="count" :title="chip.label"><span aria-hidden="true">{{ chip.text }}</span><span class="sr-only">{{ chip.label }}</span></span>
  <span v-else-if="chip.kind === 'tag'" class="tag">{{ chip.text }}</span>
  <span v-else-if="chip.kind === 'deadline'" class="deadline" :class="{ inherited: chip.inherited }" :title="chip.inherited ? 'Inherited from a parent task' : undefined">
    <Icon name="flag" :size="12" :stroke="2" />{{ chip.text }}
  </span>
  <span v-else class="chip" :class="{ red: chip.tone === 'red', inherited: chip.inherited }" :title="chip.inherited ? 'Inherited from a parent task' : undefined">{{ chip.text }}</span>
</template>

<style scoped>
.count {
  min-width: 16px;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--mute);
  white-space: nowrap;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.chip {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--chip);
  color: var(--mute);
  white-space: nowrap;
}

.chip.red {
  color: var(--red);
}

.chip.inherited,
.deadline.inherited {
  opacity: 0.55;
}

.tag {
  font-size: 12.5px;
  color: var(--acc);
  white-space: nowrap;
}

.deadline {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--red);
  white-space: nowrap;
}
</style>
