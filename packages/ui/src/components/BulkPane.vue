<script setup lang="ts">
// [UI-51] The detail pane for several selected tasks: the fields they can share, "Mixed" where
// they differ, and actions for all of them. Choosing a value applies it to every one ([CMD-25]).
import { type RepeatRow, completeTasksTitle, completeVerb, deleteTasksTitle, selectedTasksText } from '@cinnabar/core';
import type { DateField, FlagField, TaskKind } from '@cinnabar/filter';
import { paneText } from '../logic/fields';
import type { PaneDate } from '../logic/format';
import { useCommand } from '../logic/key-hints';
import CommandButton from './CommandButton.vue';
import DateFieldRow from './DateFieldRow.vue';
import FieldRow from './FieldRow.vue';
import FlagSelect from './FlagSelect.vue';
import KindSelect from './KindSelect.vue';
import Pane from './Pane.vue';
import PaneHeader from './PaneHeader.vue';
import PropertyEditor, { type PropertyField } from './PropertyEditor.vue';
import RepeatFieldRow from './RepeatFieldRow.vue';

/** A date the selected tasks share (or null when none has one), or "Mixed". */
interface BulkDate {
  field: DateField;
  value: PaneDate | null;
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
  /** [UI-53] OQ-21, R-358: whether a task is still live: a value typed for tasks one of which another device deleted is dropped. */
  live: (id: string) => boolean;
  dates: readonly BulkDate[];
  tags: BulkTags;
  today: string;
  properties: readonly (PropertyField & { mixed: boolean })[];
  /** [UI-51] ADR 151: Inbox and Someday: their shared own setting, or Mixed; `follow` names the choice to inherit. */
  flags: readonly { field: FlagField; own: boolean | null; mixed: boolean; follow: string }[];
  allDone: boolean;
  /** [UI-122] What the selection's words name: reminders are dismissed; [UI-123] the kind they share, unless `kindMixed`. */
  kind: TaskKind;
  /** [UI-123] Some are reminders and some tasks: the Kind row says Mixed. */
  kindMixed: boolean;
  /** [UI-51] [UI-103] The repeat they share (`bulkRepeatRow`). */
  repeat?: RepeatRow | undefined;
  /** [UI-84] On the phone, a screen with "‹". */
  phone?: boolean | undefined;
}>();
// ADR 164: a field runs its command on the tasks it was typed for (ADR 055), not on the selection.
const { run } = useCommand();
// [UI-61] Each control runs the command its tooltip names (ADR 101); the tags' opens the tag picker (ADR 064); the dates' are `DateFieldRow`'s.
</script>

<template>
  <Pane class="pane" label="Task details">
    <PaneHeader close-label="Close details" :phone="phone">
      <h2 class="count pane-title">{{ selectedTasksText(count) }}</h2>
    </PaneHeader>

    <div class="fields">
      <DateFieldRow
        v-for="d in dates"
        :key="d.field"
        :field="d.field"
        :value="d.value"
        :mixed="d.mixed"
        :today="today"
      />
      <RepeatFieldRow v-if="repeat" :repeat="repeat" />
      <FieldRow :label="paneText('tags').row">
        <CommandButton
          command="task.setTags"
          :label="paneText('tags').title"
          class="text-button field-value"
          :class="{ empty: !tags.text && !tags.mixed }"
        >
          {{ tags.mixed ? paneText('tags').mixed : (tags.text ?? paneText('tags').empty) }}
        </CommandButton>
      </FieldRow>
      <FieldRow v-for="f in flags" :key="f.field" :label="paneText(f.field).row">
        <FlagSelect
          :field="f.field"
          :own="f.own"
          :mixed="f.mixed"
          :follow="f.follow"
          @set="(v) => run('task.setFlag', { args: { field: f.field, value: v }, tasks: ids })"
        />
      </FieldRow>
      <FieldRow :label="paneText('kind').row">
        <KindSelect
          :kind="kind"
          :mixed="kindMixed"
          @set="(k) => run('task.setKind', { args: { kind: k }, tasks: ids })"
        />
      </FieldRow>
    </div>

    <div v-if="properties.length" class="section section-label">Properties</div>
    <div class="fields">
      <FieldRow v-for="p in properties" :key="p.id" :label="p.name">
        <PropertyEditor
          :field="p.mixed ? { ...p, value: null, display: null, elsewhere: undefined } : p"
          :mixed="p.mixed"
          :subject="ids"
          :live="live"
          @set="(v, typedFor) => run('task.setProperty', { args: { id: p.id, value: v }, tasks: typedFor })"
        />
      </FieldRow>
    </div>

    <div class="actions">
      <CommandButton command="task.toggleComplete" :label="completeVerb(allDone, kind)" class="action">{{
        completeTasksTitle(count, allDone, kind)
      }}</CommandButton>
      <CommandButton v-slot="{ label }" command="task.moveTo" class="action">{{ label }}</CommandButton>
      <CommandButton command="task.delete" label="Delete tasks" class="action">{{
        deleteTasksTitle(count)
      }}</CommandButton>
    </div>
  </Pane>
</template>

<style scoped>
.pane {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.count {
  margin: 0;
}

.field-value.empty {
  color: var(--mute);
}

.actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.action {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-ui);
  cursor: pointer;
}
</style>
