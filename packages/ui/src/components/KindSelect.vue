<script setup lang="ts">
// [UI-123] ADR 260 decision 12: a task's kind, a task or a reminder, as a menu in the detail pane and the pane for several
// tasks, beside Inbox and Someday's; "Mixed" while the selected tasks differ, until a choice sets all of them.
import { TASK_KINDS, type TaskKind } from '@cinnabar/filter';
import { paneText } from '../logic/fields';

defineProps<{ kind: TaskKind; mixed?: boolean | undefined }>();
const emit = defineEmits<{ set: [kind: TaskKind] }>();
const text = paneText('kind');
/** Each kind's word in the menu. */
const WORDS: Readonly<Record<TaskKind, string>> = { task: 'Task', reminder: 'Reminder' };

/** The menu's own choice, read back through the kinds (no cast of the value itself). */
function onChange(e: Event) {
  const kind = TASK_KINDS.find((k) => k === (e.target as HTMLSelectElement).value);
  if (kind) emit('set', kind);
}
</script>

<template>
  <select class="kind form-control" :aria-label="text.title" :value="mixed ? 'mixed' : kind" @change="onChange">
    <option v-if="mixed" value="mixed" disabled>{{ text.mixed }}</option>
    <option v-for="k in TASK_KINDS" :key="k" :value="k">{{ WORDS[k] }}</option>
  </select>
</template>

<style scoped>
.kind {
  background: var(--pane);
}
</style>
