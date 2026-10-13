<script setup lang="ts">
// [UI-51] The detail pane for several selected tasks: the fields they can share, "Mixed" where
// they differ, and actions for all of them. Choosing a value applies it to every one ([CMD-25]).
import { completeTasksTitle, deleteTasksTitle, selectedTasksText } from '@cinnabar/core';
import type { DateField } from '@cinnabar/filter';
import { paneText } from '../logic/fields';
import CommandButton from './CommandButton.vue';
import FieldRow from './FieldRow.vue';
import Icon from './Icon.vue';
import PropertyEditor, { type PropertyField } from './PropertyEditor.vue';

export interface BulkField {
  kind: DateField | 'tags';
  /** The shared value as shown, or null when none of them has one. */
  text: string | null;
  mixed: boolean;
}

defineProps<{ count: number; fields: readonly BulkField[]; properties: readonly (PropertyField & { mixed: boolean })[]; allDone: boolean }>();
const emit = defineEmits<{
  'set-property': [key: string, value: unknown];
}>();
// [UI-61] Each control runs the command its tooltip names (ADR 101); a field's opens its picker (ADR 064).
const FIELD_COMMAND = { do_date: 'task.setDoDate', due_date: 'task.setDueDate', deadline: 'task.setDeadline', tags: 'task.setTags' } as const;
</script>

<template>
  <aside class="pane" aria-label="Task details">
    <div class="top">
      <h2 class="count">{{ selectedTasksText(count) }}</h2>
      <CommandButton command="pane.close" label="Close" class="close" aria-label="Close details"><Icon name="close" :size="16" /></CommandButton>
    </div>

    <div class="fields">
      <FieldRow v-for="f in fields" :key="f.kind" :label="paneText(f.kind).row">
        <CommandButton :command="FIELD_COMMAND[f.kind]" :label="paneText(f.kind).title" class="value" :class="{ empty: !f.text && !f.mixed }">
          {{ f.mixed ? 'Mixed' : (f.text ?? paneText(f.kind).empty) }}
        </CommandButton>
      </FieldRow>
    </div>

    <div v-if="properties.length" class="section">Properties</div>
    <div class="fields">
      <FieldRow v-for="p in properties" :key="p.key" :label="p.name">
        <PropertyEditor
          :field="p.mixed ? { ...p, value: null, display: null } : p"
          :mixed="p.mixed"
          @set="(v) => emit('set-property', p.key, v)"
        />
      </FieldRow>
    </div>

    <div class="actions">
      <CommandButton command="task.toggleComplete" :label="allDone ? 'Reopen' : 'Complete'" class="action">{{ completeTasksTitle(count, allDone) }}</CommandButton>
      <CommandButton command="task.moveTo" label="Move to…" class="action">Move to…</CommandButton>
      <CommandButton command="task.delete" label="Delete tasks" class="action danger">{{ deleteTasksTitle(count) }}</CommandButton>
    </div>
  </aside>
</template>

<style scoped>
.pane {
  width: 408px;
  flex-shrink: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 28px 32px;
  background: var(--pane);
  border-left: 1px solid var(--line);
  overflow-y: auto;
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.count {
  margin: 0;
  font-family: var(--font-display);
  font-size: 26px;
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
  font-size: 11px;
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
  font-size: 14px;
  cursor: pointer;
}

.action.danger {
  color: var(--red);
}
</style>
