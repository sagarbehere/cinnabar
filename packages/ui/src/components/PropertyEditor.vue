<script setup lang="ts">
// Edits one custom property value, by type. Selects open the picker; others edit in place.
import { parseDuration } from '@cinnabar/core';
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

/** [PROP-20] Typed text that isn't a duration: kept, with a note, and nothing is saved. */
const invalid = ref(false);
const noteId = `prop-note-${Math.random().toString(36).slice(2, 8)}`;
watch(draft, () => (invalid.value = false));

function commit() {
  const t = props.field.type;
  if (t === 'duration') {
    const text = draft.value.trim();
    const v = text === '' ? null : parseDuration(text);
    if (v === undefined) invalid.value = true;
    else emit('set', v);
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
    :aria-invalid="invalid ? 'true' : undefined"
    :aria-describedby="invalid ? noteId : undefined"
    :aria-label="field.name"
    :placeholder="mixed ? 'Mixed' : `Add ${field.name.toLowerCase()}`"
    @keydown.enter.prevent="commit"
    @focus="typing = true"
    @blur="(typing = false), commit()"
  />
  <span v-if="invalid" :id="noteId" class="invalid" role="status">Not a duration: 15m, 1h 30m…</span>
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

.invalid {
  display: block;
  font-size: 12.5px;
  color: var(--red);
}

.text::placeholder {
  color: var(--mute);
}
</style>
