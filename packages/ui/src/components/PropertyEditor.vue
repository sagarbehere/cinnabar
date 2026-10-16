<script setup lang="ts">
// Edits one custom property value, by type. Selects open the picker; others edit in place.
import { formatValue, parseValue } from '@cinnabar/core';
import { computed, ref, watch } from 'vue';
import { useEnterKey } from '../logic/keymap';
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
  /** [CMD-07] The property `P` sets (core's `propertyForP`): its control runs `P`'s command and shows the key. */
  setWithP?: boolean | undefined;
}

const props = defineProps<{
  field: PropertyField;
  /** The task, or tasks, the value is shown for: every `set` names the ones it was typed for (ADR 055). */
  subject: readonly string[];
  /** [UI-51] Several tasks with different values: say "Mixed" instead of "Add …". */
  mixed?: boolean | undefined;
}>();
const emit = defineEmits<{ set: [value: unknown, subject: readonly string[]] }>();

const shown = () => formatValue(props.field, props.field.value, 'edit') ?? '';
const draft = ref('');
/**
 * [UI-53] While typing, a refresh or synced edit doesn't overwrite the text. ADR 055: the tasks it is
 * typed for, with the text when typing began, so it is saved to them whatever the pane shows by then.
 */
const typing = ref<{ subject: readonly string[]; was: string } | null>(null);
watch(
  () => props.field.value,
  () => {
    if (!typing.value) draft.value = shown();
  },
  { immediate: true },
);
// The pane moved to other tasks while the field was typed in: the text goes to the ones it was typed for.
watch(
  () => props.subject.join(' '),
  () => {
    if (!typing.value) return;
    commit();
    draft.value = shown();
    typing.value = { subject: props.subject, was: draft.value };
  },
);

/** [PROP-20] Typed text that isn't a duration: kept, with a note, and nothing is saved. */
const invalid = ref(false);
const noteId = `prop-note-${Math.random().toString(36).slice(2, 8)}`;
watch(draft, () => (invalid.value = false));

/** [PROP-20] The one reader for every type: empty clears; text that isn't a value of the type is kept, with a note. */
function commit() {
  const t = typing.value;
  if (!t || draft.value === t.was) return;
  const text = draft.value.trim();
  const v = text === '' ? null : parseValue(props.field, draft.value);
  if (v === undefined) invalid.value = true;
  else {
    emit('set', v, t.subject);
    t.was = draft.value;
  }
}
// [UI-61] A select, multi-select or date opens its picker; the property `P` sets has its own command and key.
const box = ref<HTMLInputElement>();
useEnterKey(() => box.value, commit);
const isPriority = computed(() => props.field.setWithP === true);
</script>

<template>
  <CommandButton
    v-if="field.type === 'select' || field.type === 'multi_select' || field.type === 'date'"
    class="picker" :label="field.name" :hide-key="!isPriority"
    :command="isPriority ? 'task.setPriority' : 'task.setProperty'" :args="isPriority ? undefined : { key: field.key }"
  >
    <span v-if="mixed">Mixed</span>
    <span v-else-if="field.display" :class="{ placeholder: field.unknown }">{{ field.display }}</span>
    <span v-else class="placeholder">Add {{ field.name.toLowerCase() }}</span>
  </CommandButton>
  <label v-else-if="field.type === 'boolean'" class="bool">
    <input type="checkbox" :aria-label="field.name" :checked="field.value === true" :indeterminate="mixed" @change="emit('set', ($event.target as HTMLInputElement).checked, subject)" />
  </label>
  <input
    v-else
    ref="box"
    v-model="draft"
    class="text"
    :aria-invalid="invalid ? 'true' : undefined"
    :aria-describedby="invalid ? noteId : undefined"
    :aria-label="field.name"
    :placeholder="mixed ? 'Mixed' : `Add ${field.name.toLowerCase()}`"
    @focus="typing = { subject, was: draft }"
    @blur="commit(), (typing = null)"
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
  font-size: var(--text-hint);
  color: var(--red);
}

.text::placeholder {
  color: var(--mute);
}
</style>
