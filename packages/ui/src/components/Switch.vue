<script setup lang="ts">
// An on/off switch (R-26): a checkbox with the switch role, drawn as a track and a knob. Pinning a
// view to the sidebar uses it, in the view editor and in Settings → Views ([UI-58]).
import { takeSwitchTap } from '../logic/switch-state';

const props = defineProps<{ checked: boolean; label: string }>();
const emit = defineEmits<{ change: [checked: boolean] }>();
</script>

<template>
  <!-- It moves only when `checked` does: an action refused leaves it as it was (`takeSwitchTap`). -->
  <input type="checkbox" role="switch" class="switch" :checked="checked" :aria-label="label" @change="emit('change', takeSwitchTap($event.target as HTMLInputElement, props.checked))" />
</template>

<style scoped>
.switch {
  appearance: none;
  position: relative;
  width: var(--switch-w);
  height: var(--switch-h);
  margin: 0;
  border-radius: var(--radius-pill);
  background: var(--line);
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: var(--switch-knob);
  height: var(--switch-knob);
  border-radius: 50%;
  background: var(--bg);
  transition: left 0.12s;
}

.switch:checked {
  background: var(--acc);
}

.switch:checked::after {
  left: 21px;
}
</style>
