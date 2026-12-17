<script setup lang="ts">
// An on/off switch (R-26): a checkbox with the switch role, drawn as a track and a knob: the pin (the view editor's,
// Settings → Views', [UI-58]), sync on this device, notifications, a property's P (through `CommandSwitch` or itself).
import { takeCheckboxTap } from '../logic/checkbox-tap';

const props = defineProps<{ checked: boolean; label: string }>();
const emit = defineEmits<{ change: [checked: boolean] }>();
</script>

<template>
  <!-- It moves only when `checked` does: an action refused leaves it as it was (`takeCheckboxTap`). -->
  <input
    type="checkbox"
    role="switch"
    class="switch"
    :checked="checked"
    :aria-label="label"
    @change="emit('change', takeCheckboxTap($event.target as HTMLInputElement, props.checked))"
  />
</template>

<style scoped>
.switch {
  flex-shrink: 0; /* [UI-120] beside a long label, the label wraps, never the switch */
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
