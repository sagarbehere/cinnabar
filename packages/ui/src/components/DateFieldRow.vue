<script setup lang="ts">
// [UI-05] [UI-51] A date field's row in a pane (Q12, ADR 068 decision 4; R-34): the field's short name,
// its value as the panes show dates ("Today" with the star for the do date, a deadline in red; its time, [UI-98]), or
// "Mixed", or "Add …"; where an inherited one comes from. Its click runs the field's command, whose
// picker sets it; the single-task pane and the several-tasks pane both draw it.
import { DATE_FIELD_COMMANDS } from '@cinnabar/core';
import type { DateField } from '@cinnabar/filter';
import { computed } from 'vue';
import { paneText } from '../logic/fields';
import { dateLook, type PaneDate } from '../logic/format';
import CommandButton from './CommandButton.vue';
import FieldRow from './FieldRow.vue';
import Icon from './Icon.vue';
import InheritedFrom from './InheritedFrom.vue';

const props = defineProps<{
  field: DateField;
  /** [UI-98] Its day and text (`paneDate`), or none. */
  value: PaneDate | null;
  today: string;
  /** Several tasks with different values ([UI-51]). */
  mixed?: boolean | undefined;
  /** The ancestor an inherited value comes from ([UI-44]). */
  from?: string | null | undefined;
}>();
// [UI-61] Each field runs the command its tooltip names (ADR 101).
const text = computed(() => paneText(props.field));
</script>

<template>
  <FieldRow :label="text.row">
    <CommandButton :command="DATE_FIELD_COMMANDS[field].command" :label="text.title" class="text-button field-value">
      <template v-if="mixed">{{ text.mixed }}</template>
      <!-- the star and the date kept together: only the source below wraps under them ([UI-44]) -->
      <span v-else-if="value" class="date">
        <Icon v-if="dateLook(field, value.day, today).star" name="star" size="s" filled class="star" />
        <span class="when">
          <span class="day" :class="{ red: dateLook(field, value.day, today).red }">{{ value.text }}</span>
          <span v-if="value.elsewhere" class="elsewhere">{{ value.elsewhere }}</span>
        </span>
      </span>
      <span v-else class="placeholder">{{ text.empty }}</span>
      <InheritedFrom v-if="from" :name="from" />
    </CommandButton>
  </FieldRow>
</template>

<style scoped>
.date {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.star {
  color: var(--star);
}

.placeholder {
  color: var(--mute);
}

.red {
  color: var(--red);
}

/* [UI-98] D108: the date with its time on one line, the zone line under it: where it was set, at that wall clock */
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
</style>
