<script setup lang="ts">
// [UI-51] The detail pane for several selected tasks: the fields they can share, "Mixed" where
// they differ, and actions for all of them. Choosing a value applies it to every one ([CMD-25]).
import { completeTasksTitle, deleteTasksTitle, selectedTasksText } from '@cinnabar/core';
import type { DateField } from '@cinnabar/filter';
import { paneText } from '../logic/fields';
import CommandButton from './CommandButton.vue';
import DateFieldRow from './DateFieldRow.vue';
import FieldRow from './FieldRow.vue';
import Icon from './Icon.vue';
import Pane from './Pane.vue';
import PropertyEditor, { type PropertyField } from './PropertyEditor.vue';

/** A date the selected tasks share (or null when none has one), or "Mixed". */
interface BulkDate {
  field: DateField;
  value: string | null;
  mixed: boolean;
}
/** Their tags as shown, or null when none has one, or "Mixed". */
interface BulkTags {
  text: string | null;
  mixed: boolean;
}

defineProps<{
  count: number;
  /** The tasks shown: a property typed here is set on them (ADR 055). */
  ids: readonly string[];
  dates: readonly BulkDate[];
  tags: BulkTags;
  today: string;
  properties: readonly (PropertyField & { mixed: boolean })[];
  allDone: boolean;
}>();
const emit = defineEmits<{
  'set-property': [ids: readonly string[], key: string, value: unknown];
}>();
// [UI-61] Each control runs the command its tooltip names (ADR 101); the tags' opens the tag picker (ADR 064); the dates' are `DateFieldRow`'s.
</script>

<template>
  <Pane class="pane" label="Task details">
    <div class="top">
      <h2 class="count">{{ selectedTasksText(count) }}</h2>
      <CommandButton command="pane.close" label="Close" class="close" aria-label="Close details"><Icon name="close" :size="16" /></CommandButton>
    </div>

    <div class="fields">
      <DateFieldRow v-for="d in dates" :key="d.field" :field="d.field" :value="d.value" :mixed="d.mixed" :today="today" />
      <FieldRow :label="paneText('tags').row">
        <CommandButton command="task.setTags" :label="paneText('tags').title" class="value" :class="{ empty: !tags.text && !tags.mixed }">
          {{ tags.mixed ? 'Mixed' : (tags.text ?? paneText('tags').empty) }}
        </CommandButton>
      </FieldRow>
    </div>

    <div v-if="properties.length" class="section">Properties</div>
    <div class="fields">
      <FieldRow v-for="p in properties" :key="p.key" :label="p.name">
        <PropertyEditor
          :field="p.mixed ? { ...p, value: null, display: null } : p"
          :mixed="p.mixed"
          :subject="ids"
          @set="(v, typedFor) => emit('set-property', typedFor, p.key, v)"
        />
      </FieldRow>
    </div>

    <div class="actions">
      <CommandButton command="task.toggleComplete" :label="allDone ? 'Reopen' : 'Complete'" class="action">{{ completeTasksTitle(count, allDone) }}</CommandButton>
      <CommandButton command="task.moveTo" label="Move to…" class="action">Move to…</CommandButton>
      <CommandButton command="task.delete" label="Delete tasks" class="action">{{ deleteTasksTitle(count) }}</CommandButton>
    </div>
  </Pane>
</template>

<style scoped>
.pane {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.count {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-pane-title);
  font-weight: 500;
}

.close {
  display: flex;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.value {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.value.empty {
  color: var(--mute);
}

.section {
  font-size: var(--text-label);
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
}

.action {
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-ui);
  cursor: pointer;
}

.action.danger {
  color: var(--red);
}
</style>
