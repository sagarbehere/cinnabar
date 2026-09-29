<script setup lang="ts">
// Edits one custom property value, by type. Selects open the picker; others edit in place.
import { ref, watch } from 'vue';
import { formatDuration } from '../logic/format';
import { useKeyHint } from '../logic/key-hints';

export interface PropertyField {
  key: string;
  name: string;
  type: string;
  value: unknown;
  /** The value as shown (option labels resolved). */
  display: string | null;
}

const props = defineProps<{
  field: PropertyField;
  /** [UI-51] Several tasks with different values: say "Mixed" instead of "Add …". */
  mixed?: boolean | undefined;
}>();
const emit = defineEmits<{ set: [value: unknown]; pick: [] }>();

const draft = ref('');
/** [UI-53] While typing, a refresh or synced edit doesn't overwrite the text. */
const typing = ref(false);
watch(
  () => props.field.value,
  (v) => {
    if (typing.value) return;
    draft.value = v === null || v === undefined ? '' : props.field.type === 'duration' ? formatDuration(Number(v)) : String(v);
  },
  { immediate: true },
);

function parseDuration(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(t);
  if (!m || (!m[1] && !m[2])) return undefined;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

function commit() {
  const t = props.field.type;
  if (t === 'duration') {
    const v = parseDuration(draft.value);
    if (v !== undefined) emit('set', v);
  } else if (t === 'number') {
    emit('set', draft.value.trim() === '' ? null : Number(draft.value));
  } else emit('set', draft.value === '' ? null : draft.value);
}
const hint = useKeyHint(); // [UI-61] priority has its own key (P)
</script>

<template>
  <button v-if="field.type === 'select' || field.type === 'multi_select' || field.type === 'date'" type="button" class="picker" :title="field.key === 'priority' ? hint(field.name, 'task.setPriority') : undefined" @click="emit('pick')">
    <span v-if="mixed">Mixed</span>
    <span v-else-if="field.display" :class="{ primary: field.key === 'priority' }">{{ field.display }}</span>
    <span v-else class="placeholder">Add {{ field.name.toLowerCase() }}</span>
  </button>
  <label v-else-if="field.type === 'boolean'" class="bool">
    <input type="checkbox" :checked="field.value === true" :indeterminate="mixed" @change="emit('set', ($event.target as HTMLInputElement).checked)" />
  </label>
  <input
    v-else
    v-model="draft"
    class="text"
    :aria-label="field.name"
    :placeholder="mixed ? 'Mixed' : `Add ${field.name.toLowerCase()}`"
    @keydown.enter.prevent="commit"
    @focus="typing = true"
    @blur="(typing = false), commit()"
  />
</template>

<style scoped>
.picker {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  cursor: pointer;
}

.primary {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--acc-soft);
  color: var(--acc);
  font-weight: 600;
  font-size: 12px;
}

.placeholder {
  color: var(--mute);
}

.text {
  width: 100%;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  padding: 4px 0;
}

.text::placeholder {
  color: var(--mute);
}
</style>
