<script setup lang="ts">
import { chipTitle, type Chip } from '../logic/format';
import Icon from './Icon.vue';

defineProps<{ chip: Chip }>();
const emit = defineEmits<{ tag: [tag: string] }>();
</script>

<template>
  <!-- [UI-10] Open subtasks at all levels: a plain number; the full meaning is in the tooltip and for screen readers. -->
  <span v-if="chip.kind === 'open'" class="count" :title="chip.label"><span aria-hidden="true">{{ chip.text }}</span><span class="sr-only">{{ chip.label }}</span></span>
  <!-- [UI-66] A link to the tag's tasks. The click stops here: it doesn't select the row or open the task. -->
  <button
    v-else-if="chip.kind === 'tag'" type="button" tabindex="-1" class="tag" :title="`Show tasks tagged ${chip.text}`"
    @click.stop="chip.tag !== undefined && emit('tag', chip.tag)" @dblclick.stop
  >
    {{ chip.text }}
  </button>
  <span v-else-if="chip.kind === 'deadline'" class="deadline" :class="{ inherited: chip.inherited }" :title="chip.inherited ? 'Inherited from a parent task' : undefined">
    <Icon name="flag" :size="12" :stroke="2" />{{ chip.text }}
  </span>
  <span v-else class="chip" :class="{ red: chip.tone === 'red', muted: chip.tone === 'muted', inherited: chip.inherited }" :title="chipTitle(chip)">{{ chip.text }}</span>
</template>

<style scoped>
.count {
  min-width: 16px;
  font-size: var(--text-chip);
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--mute);
  white-space: nowrap;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px; /* these three came from Tailwind's own `sr-only` until R-32 removed it */
  padding: 0;
  border-width: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.chip {
  font-size: var(--text-chip);
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--chip);
  color: var(--mute);
  white-space: nowrap;
}

.chip.red {
  color: var(--red);
}

.chip.inherited,
.chip.muted,
.deadline.inherited {
  opacity: 0.55;
}

.tag {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--text-chip);
  color: var(--acc);
  white-space: nowrap;
  cursor: pointer;
}

.tag:hover {
  text-decoration: underline;
}

.deadline {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-chip);
  color: var(--red);
  white-space: nowrap;
}
</style>
