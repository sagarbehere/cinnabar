<script setup lang="ts">
// Edits one custom property value, by type. Selects open the picker; others edit in place.
import { takeCheckboxTap } from '../logic/checkbox-tap';
import { formatValue, notAValueNote, parseValue } from '@cinnabar/core';
import type { PropId, PropertyType } from '@cinnabar/filter';
import { computed, ref, useId, watch } from 'vue';
import { useDraft } from '../logic/draft';
import { isMultiline, paneText } from '../logic/fields';
import { REMOVED_OPTION_TEXT } from '../logic/format';
import { useEnterKey } from '../logic/keymap';
import CommandButton from './CommandButton.vue';

export interface PropertyField {
  /** The property, by id: what its value is set on (ADR 125 decision 5). */
  id: PropId;
  name: string;
  type: PropertyType;
  value: unknown;
  /** The value as shown (option labels resolved). */
  display: string | null;
  /** [UI-98] D149: a date property's zone line, where its fixed time was set at another wall clock ("17:00 in Kolkata"). */
  elsewhere?: string | undefined;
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
  /** [UI-53] OQ-21, R-358: whether a task is still live: a value typed for tasks one of which another device deleted is dropped, not saved. */
  live: (id: string) => boolean;
}>();
const emit = defineEmits<{ set: [value: unknown, subject: readonly string[]] }>();

/** [PROP-20] Typed text that isn't a duration: kept, with a note, and nothing is saved. */
const invalid = ref(false);
const noteId = useId();
/**
 * [UI-53] A refresh or synced edit doesn't overwrite the text being typed; ADR 055: it is saved to the tasks it
 * was typed for, also when the pane moves to others meanwhile (`useDraft`, R-79). [PROP-20] The one reader for
 * every type: empty clears; text that isn't a value of the type is kept, with a note.
 */
const draft = useDraft({
  source: () => formatValue(props.field, props.field.value, 'edit') ?? '',
  key: () => props.subject,
  sameKey: (a, b) => a.join(' ') === b.join(' '),
  live: (subject) => subject.every(props.live),
  save: (typed, subject) => {
    const v = typed.trim() === '' ? null : parseValue(props.field, typed);
    if (v === undefined) {
      invalid.value = true;
      return false;
    }
    emit('set', v, subject);
  },
});
watch(draft.text, () => (invalid.value = false));

// [UI-61] A select, multi-select or date opens its picker; the property `P` sets has its own command and key.
const box = ref<HTMLInputElement>();
useEnterKey(() => box.value, draft.save);
const isPriority = computed(() => props.field.setWithP === true);
const text = computed(() => paneText(props.field));
</script>

<template>
  <CommandButton
    v-if="field.type === 'select' || field.type === 'multi_select' || field.type === 'date'"
    class="text-button field-value picker"
    :label="field.name"
    :hide-key="!isPriority"
    :command="isPriority ? 'task.setPriority' : 'task.setProperty'"
    :args="isPriority ? undefined : { id: field.id }"
  >
    <span v-if="mixed">{{ text.mixed }}</span>
    <template v-else-if="field.display">
      <span v-if="field.elsewhere" class="when">
        <span class="day">{{ field.display }}</span>
        <span class="elsewhere">{{ field.elsewhere }}</span>
      </span>
      <span v-else :class="{ placeholder: field.unknown }">{{ field.display }}</span>
      <span v-if="field.unknown" class="removed">{{
        REMOVED_OPTION_TEXT
      }}</span><!-- [UI-86] the chip's tooltip, as text -->
    </template>
    <span v-else class="placeholder">{{ text.empty }}</span>
  </CommandButton>
  <label v-else-if="field.type === 'boolean'" class="bool">
    <input
      type="checkbox"
      :aria-label="field.name"
      :checked="field.value === true"
      :indeterminate="mixed"
      @change="emit('set', takeCheckboxTap($event.target as HTMLInputElement, field.value === true, mixed), subject)"
    />
  </label>
  <!-- [UI-05] Enter is a new line here, as in Notes; leaving the box saves -->
  <textarea
    v-else-if="isMultiline(field.type)"
    v-model="draft.text.value"
    class="text long"
    rows="1"
    :aria-label="field.name"
    :placeholder="mixed ? text.mixed : text.empty"
    @focus="draft.start()"
    @blur="draft.end()"
  />
  <input
    v-else
    ref="box"
    v-model="draft.text.value"
    class="text"
    :aria-invalid="invalid ? 'true' : undefined"
    :aria-describedby="invalid ? noteId : undefined"
    :aria-label="field.name"
    :placeholder="mixed ? text.mixed : text.empty"
    @focus="draft.start()"
    @blur="draft.end()"
  />
  <span v-if="invalid" :id="noteId" class="invalid" role="status">{{ notAValueNote(field.type) }}</span>
</template>

<style scoped>
.picker {
  min-width: var(--press-min); /* [UI-32] a short value ("P1") too, read from its start */
}

/* [UI-32] B-70: the box keeps its drawing; its label is a finger's press around it under a finger */
.bool {
  display: flex;
  align-items: center;
  min-height: var(--press-min); /* [UI-32] a finger's press under one (B-70) */
  min-width: var(--press-min);
}

.removed {
  font-size: var(--text-note);
  color: var(--mute);
}

.placeholder {
  color: var(--mute);
}

/* [UI-98] D149: a date property's value on one line, the zone line under it, as a built-in date's (DateFieldRow) */
.when {
  display: flex;
  flex-direction: column;
}

.day {
  white-space: nowrap;
}

.elsewhere {
  font-size: var(--text-note);
  color: var(--mute);
}

.text {
  width: 100%;
  min-height: var(--press-min); /* [UI-32] a finger's press under one (R-267) */
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-field-ui);
  padding: var(--space-1) 0;
}

/* As Notes: it grows with its text, three lines at least, typed in or not: a box that shrank as it is left would move what is pressed below it */
.long {
  resize: vertical;
  line-height: var(--leading-reading);
  field-sizing: content;
  min-height: 3lh;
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
