<script setup lang="ts" generic="V extends string">
// [UI-44] [UI-51] [UI-123] A pane's menu of a few fixed choices (a flag's, a kind's), in the detail pane and the pane for
// several tasks: the field's words name it; "Mixed" while the selected tasks differ, until a choice sets all of them.
import { computed } from 'vue';
import { paneText } from '../logic/fields';

const props = defineProps<{
  field: string;
  choices: readonly { value: V; label: string }[];
  value: V;
  mixed?: boolean | undefined;
}>();
const emit = defineEmits<{ set: [value: V] }>();
const text = computed(() => paneText(props.field));

/** The menu's own choice, read back through the choices (no cast of the value itself). */
function onChange(e: Event) {
  const choice = props.choices.find((c) => c.value === (e.target as HTMLSelectElement).value);
  if (choice) emit('set', choice.value);
}
</script>

<template>
  <select class="pane-select form-control" :aria-label="text.title" :value="mixed ? 'mixed' : value" @change="onChange">
    <option v-if="mixed" value="mixed" disabled>{{ text.mixed }}</option>
    <option v-for="c in choices" :key="c.value" :value="c.value">{{ c.label }}</option>
  </select>
</template>

<style scoped>
.pane-select {
  background: var(--pane);
}
</style>
