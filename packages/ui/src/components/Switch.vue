<script setup lang="ts">
// An on/off switch (R-26): a checkbox with the switch role, drawn as a track and a knob. Pinning a
// view to the sidebar uses it, in the view editor and in Settings → Views ([UI-58]).
defineProps<{ checked: boolean; label: string }>();
const emit = defineEmits<{ change: [checked: boolean] }>();
</script>

<template>
  <input type="checkbox" role="switch" class="switch" :checked="checked" :aria-label="label" @change="emit('change', ($event.target as HTMLInputElement).checked)" />
</template>

<style scoped>
.switch {
  appearance: none;
  position: relative;
  width: 40px;
  height: 22px;
  margin: 0;
  border-radius: var(--radius-switch);
  background: var(--line);
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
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
