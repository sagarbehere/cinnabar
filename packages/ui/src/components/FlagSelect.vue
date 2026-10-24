<script setup lang="ts">
// [UI-44] [UI-51] ADR 151: a flag's menu, in the detail pane and the pane for several tasks: Yes, No, or following the
// parent (`follow`, core's words); "Mixed" while the selected tasks differ, until a choice sets all of them.
import type { FlagField } from '@cinnabar/filter';
import { computed } from 'vue';
import { paneText } from '../logic/fields';

const props = defineProps<{ field: FlagField; own: boolean | null; follow: string; mixed?: boolean | undefined }>();
const emit = defineEmits<{ set: [value: boolean | null] }>();
const text = computed(() => paneText(props.field));

const CHOICES = { yes: true, no: false, inherit: null } as const;
type Choice = keyof typeof CHOICES;
const current = (): Choice | 'mixed' => (props.mixed ? 'mixed' : props.own === null ? 'inherit' : props.own ? 'yes' : 'no');
/** The menu's own choice, read back through its choices (no cast of the value itself). */
function onChange(e: Event) {
  const value = (e.target as HTMLSelectElement).value;
  const choice = (Object.keys(CHOICES) as Choice[]).find((c) => c === value);
  if (choice) emit('set', CHOICES[choice]);
}
</script>

<template>
  <select class="flag" :aria-label="text.title" :value="current()" @change="onChange">
    <option v-if="mixed" value="mixed" disabled>{{ text.mixed }}</option>
    <option value="yes">Yes</option>
    <option value="no">No</option>
    <option value="inherit">{{ follow }}</option>
  </select>
</template>

<style scoped>
.flag {
  height: 28px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  font-size: var(--text-field-ui);
}
</style>
