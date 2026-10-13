<script setup lang="ts">
// Edits one custom property value, by type. Selects open the picker; others edit in place.
import { formatValue, parseValue } from '@cinnabar/core';
import { computed, ref, watch } from 'vue';
import CommandButton from './CommandButton.vue';

export interface PropertyField {
  key: string;
  name: string;
  type: string;
  value: unknown;
  /** The value as shown (option labels resolved). */
  display: string | null;
  /** [DATA-12] The value names an option removed on another device: shown muted. */
  unknown?: boolean | undefined;
}

const props = defineProps<{
  field: PropertyField;
  /** [UI-51] Several tasks with different values: say "Mixed" instead of "Add …". */
  mixed?: boolean | undefined;
}>();
const emit = defineEmits<{ set: [value: unknown] }>();

const draft = ref('');
/** [UI-53] While typing, a refresh or synced edit doesn't overwrite the text. */
const typing = ref(false);
watch(
  () => props.field.value,
  (v) => {
    if (typing.value) return;
    draft.value = formatValue(props.field, v, 'edit') ?? '';
  },
  { immediate: true },
);

/** [PROP-20] Typed text that isn't a duration: kept, with a note, and nothing is saved. */
const invalid = ref(false);
const noteId = `prop-note-${Math.random().toString(36).slice(2, 8)}`;
watch(draft, () => (invalid.value = false));

/** [PROP-20] The one reader for every type: empty clears; text that isn't a value of the type is kept, with a note. */
function commit() {
  const text = draft.value.trim();
  const v = text === '' ? null : parseValue(props.field, draft.value);
  if (v === undefined) invalid.value = true;
  else emit('set', v);
}
// [UI-61] A select, multi-select or date opens its picker; priority has its own command and key (P).
const isPriority = computed(() => props.field.key === 'priority');
</script>

<template>
  <CommandButton
    v-if="field.type === 'select' || field.type === 'multi_select' || field.type === 'date'"
    class="picker" :label="field.name" :hide-key="!isPriority"
    :command="isPriority ? 'task.setPriority' : 'task.setProperty'" :args="isPriority ? undefined : { key: field.key }"
  >
    <span v-if="mixed">Mixed</span>
    <span v-else-if="field.display" :class="{ primary: isPriority && !field.unknown, placeholder: field.unknown }">{{ field.display }}</span>
    <span v-else class="placeholder">Add {{ field.name.toLowerCase() }}</span>
  </CommandButton>
  <label v-else-if="field.type === 'boolean'" class="bool">
    <input type="checkbox" :aria-label="field.name" :checked="field.value === true" :indeterminate="mixed" @change="emit('set', ($event.target as HTMLInputElement).checked)" />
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
  <span v-if="invalid" :id="noteId" class="invalid" role="status">{{ field.type === 'duration' ? 'Not a duration: 15m, 1h 30m…' : 'Not a number' }}</span>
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
