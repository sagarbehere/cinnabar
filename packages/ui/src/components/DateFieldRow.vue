<script setup lang="ts">
// [UI-05] [UI-51] A date field's row in a pane (Q12, ADR 068 decision 4; R-34): the field's short name,
// its value as the panes show dates ("Today" with the star for the do date, a deadline in red), or
// "Mixed", or "Add …"; where an inherited one comes from. Its click runs the field's command, whose
// picker sets it; the single-task pane and the several-tasks pane both draw it.
import type { DateField } from '@cinnabar/filter';
import { computed } from 'vue';
import { paneText } from '../logic/fields';
import { formatPaneDate } from '../logic/format';
import CommandButton from './CommandButton.vue';
import FieldRow from './FieldRow.vue';
import Icon from './Icon.vue';
import InheritedFrom from './InheritedFrom.vue';

const props = defineProps<{
  field: DateField;
  value: string | null;
  today: string;
  /** Several tasks with different values ([UI-51]). */
  mixed?: boolean | undefined;
  /** The ancestor an inherited value comes from ([UI-44]). */
  from?: string | null | undefined;
}>();
// [UI-61] Each field runs the command its tooltip names (ADR 101).
const COMMAND = { do_date: 'task.setDoDate', due_date: 'task.setDueDate', deadline: 'task.setDeadline' } as const;
const text = computed(() => paneText(props.field));
</script>

<template>
  <FieldRow :label="text.row">
    <CommandButton :command="COMMAND[field]" :label="text.title" class="date">
      <template v-if="mixed">Mixed</template>
      <template v-else-if="value">
        <Icon v-if="field === 'do_date' && value === today" name="star" :size="14" filled class="star" />
        <span :class="{ red: field === 'deadline' }">{{ formatPaneDate(value, today) }}</span>
      </template>
      <span v-else class="placeholder">{{ text.empty }}</span>
      <InheritedFrom v-if="from" :name="from" />
    </CommandButton>
  </FieldRow>
</template>

<style scoped>
.date {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  cursor: pointer;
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

</style>
