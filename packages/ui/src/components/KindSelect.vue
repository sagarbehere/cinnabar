<script setup lang="ts">
// [UI-123] ADR 260 decision 12: a task's kind, a task or a reminder, as a menu in the detail pane and the pane for several
// tasks, beside Inbox and Someday's (`PaneSelect`).
import { TASK_KINDS, type TaskKind } from '@cinnabar/filter';
import PaneSelect from './PaneSelect.vue';

defineProps<{ kind: TaskKind; mixed?: boolean | undefined }>();
const emit = defineEmits<{ set: [kind: TaskKind] }>();
/** Each kind's word in the menu. */
const WORDS: Readonly<Record<TaskKind, string>> = { task: 'Task', reminder: 'Reminder' };
const CHOICES = TASK_KINDS.map((k) => ({ value: k, label: WORDS[k] }));
</script>

<template>
  <PaneSelect field="kind" :choices="CHOICES" :value="kind" :mixed="mixed" @set="(k) => emit('set', k)" />
</template>
