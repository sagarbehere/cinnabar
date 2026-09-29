<script setup lang="ts">
// A circle checkbox. It isn't a tab stop: the list completes tasks with X / ⌘. (commands).
import { useKeyHint } from '../logic/key-hints';
import Icon from './Icon.vue';

defineProps<{ status: string; label: string }>();
defineEmits<{ toggle: [] }>();
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <button
    type="button"
    role="checkbox"
    tabindex="-1"
    class="checkbox"
    :class="{ done: status === 'done' }"
    :aria-checked="status !== 'open'"
    :aria-label="label"
    :title="hint(status === 'done' ? 'Reopen' : 'Complete', 'task.toggleComplete')"
    @click.stop="$emit('toggle')"
  >
    <Icon v-if="status === 'done'" name="tick" :size="11" :stroke="3.5" />
  </button>
</template>

<style scoped>
.checkbox {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1.5px solid var(--mute);
  border-radius: 50%;
  background: none;
  color: var(--pane);
  cursor: pointer;
}

.checkbox.done {
  background: var(--acc);
  border-color: var(--acc);
}
</style>
