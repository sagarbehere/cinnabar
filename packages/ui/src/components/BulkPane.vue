<script setup lang="ts">
// [UI-51] The detail pane for several selected tasks: the fields they can share, "Mixed" where
// they differ, and actions for all of them. Choosing a value applies it to every one ([CMD-25]).
import { completeTasksTitle, deleteTasksTitle, selectedTasksText } from '@cinnabar/core';
import type { DateField } from '@cinnabar/filter';
import { paneText } from '../logic/fields';
import { useKeyHint } from '../logic/key-hints';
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
  /** A field runs its command (the one its hint names), which opens its picker (ADR 064). */
  pick: [command: string, key?: string];
  'set-property': [key: string, value: unknown];
  complete: [];
  move: [];
  delete: [];
  close: [];
}>();
const hint = useKeyHint(); // [UI-61]
const FIELD_COMMAND = { do_date: 'task.setDoDate', due_date: 'task.setDueDate', deadline: 'task.setDeadline', tags: 'task.setTags' } as const;
</script>

<template>
  <aside class="pane" aria-label="Task details">
    <div class="top">
      <h2 class="count">{{ selectedTasksText(count) }}</h2>
      <button type="button" class="close" aria-label="Close details" :title="hint('Close details', 'detail.close')" @click="emit('close')"><Icon name="close" :size="16" /></button>
    </div>

    <div class="fields">
      <FieldRow v-for="f in fields" :key="f.kind" :label="paneText(f.kind).row">
        <button type="button" class="value" :class="{ empty: !f.text && !f.mixed }" :title="hint(paneText(f.kind).title, FIELD_COMMAND[f.kind])" @click="emit('pick', FIELD_COMMAND[f.kind])">
          {{ f.mixed ? 'Mixed' : (f.text ?? paneText(f.kind).empty) }}
        </button>
      </FieldRow>
    </div>

    <div v-if="properties.length" class="section">Properties</div>
    <div class="fields">
      <FieldRow v-for="p in properties" :key="p.key" :label="p.name">
        <PropertyEditor
          :field="p.mixed ? { ...p, value: null, display: null } : p"
          :mixed="p.mixed"
          @set="(v) => emit('set-property', p.key, v)"
          @pick="emit('pick', 'task.setProperty', p.key)"
        />
      </FieldRow>
    </div>

    <div class="actions">
      <button type="button" class="action" :title="hint(allDone ? 'Reopen' : 'Complete', 'task.toggleComplete')" @click="emit('complete')">{{ completeTasksTitle(count, allDone) }}</button>
      <button type="button" class="action" :title="hint('Move to…', 'task.moveTo')" @click="emit('move')">Move to…</button>
      <button type="button" class="action danger" :title="hint('Delete tasks', 'task.delete')" @click="emit('delete')">{{ deleteTasksTitle(count) }}</button>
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
