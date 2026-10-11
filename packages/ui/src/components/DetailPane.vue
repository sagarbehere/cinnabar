<script setup lang="ts">
// [UI-05] 408px, collapsible: breadcrumb, serif title (26px), notes, Do date/Due/Deadline/Tags,
// Properties with "Edit fields", and a footer naming the last editor.
import { FLAG_FIELDS, type DateField, type FlagField } from '@cinnabar/filter';
import { ref, watch } from 'vue';
import { paneText } from '../logic/fields';
import { formatDayDate } from '../logic/format';
import { useKeyHint } from '../logic/key-hints';
import Checkbox from './Checkbox.vue';
import FieldRow from './FieldRow.vue';
import Icon from './Icon.vue';
import PropertyEditor, { type PropertyField } from './PropertyEditor.vue';

export interface DetailTask {
  id: string;
  title: string;
  notes: string | null;
  status: string;
  do_date: string | null;
  due_date: string | null;
  deadline: string | null;
  tags: string[];
  footer: string;
  /** [UI-44] Values the task inherits, with the title of the task they come from. */
  inherited?: Partial<Record<DateField, string>> | undefined;
  /** [DATA-28], [DATA-30] Own and effective yes/no values, and where an inherited one comes from. */
  flags?: Record<FlagField, { own: boolean | null; effective: boolean; from?: string | undefined }> | undefined;
}

const props = defineProps<{ task: DetailTask; breadcrumb: string[]; properties: PropertyField[]; today: string }>();
/** ADR 068: each date row's words, from the field catalogue. */
const text = { do_date: paneText('do_date'), due_date: paneText('due_date'), deadline: paneText('deadline') };
const emit = defineEmits<{
  /** ADR 055: with the id of the task it was typed for, so it is saved there whatever is selected by then. */
  update: [id: string, field: 'title' | 'notes', value: string];
  /** A field runs its command (the one its hint names), which opens its picker (ADR 064). */
  pick: [command: string, key?: string];
  'set-property': [key: string, value: unknown];
  'toggle-complete': [];
  /** Sets the task's own yes/no value; null inherits again. */
  'set-flag': [field: FlagField, value: boolean | null];
  'edit-fields': [];
  close: [];
  /** [UI-66] A tag was clicked: show its tasks. */
  tag: [tag: string];
}>();

const title = ref('');
const notes = ref('');
/**
 * [UI-53] The field being typed in: a refresh or a synced edit mustn't overwrite it. ADR 055: and the
 * task it is typed for, with its text when typing began, so the text is saved to that task.
 */
const typing = ref<{ field: 'title' | 'notes'; id: string; was: string } | null>(null);
const typed = (field: 'title' | 'notes') => (field === 'title' ? title.value : notes.value);
const startTyping = (field: 'title' | 'notes') => (typing.value = { field, id: props.task.id, was: typed(field) });
/** Saves what was typed, if it changed, to the task it was typed for. */
function save() {
  const t = typing.value;
  if (!t || typed(t.field) === t.was) return;
  emit('update', t.id, t.field, typed(t.field));
  t.was = typed(t.field);
}
watch(
  () => props.task.id,
  () => {
    save(); // the pane moved to another task while a field was typed in: the text stays with its own task
    title.value = props.task.title;
    notes.value = props.task.notes ?? '';
    if (typing.value) startTyping(typing.value.field);
  },
  { immediate: true },
);
watch(() => props.task.title, (t) => {
  if (typing.value?.field !== 'title') title.value = t;
});
watch(() => props.task.notes, (n) => {
  if (typing.value?.field !== 'notes') notes.value = n ?? '';
});
const when = (d: string | null) => (d === null ? null : d === props.today ? 'Today' : formatDayDate(d, props.today));
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <section class="pane" aria-label="Task details">
    <div class="crumbs">
      <template v-for="(c, i) in breadcrumb" :key="i">
        <Icon v-if="i > 0" name="chevron-right" :size="11" :stroke="2" /><span>{{ c }}</span>
      </template>
      <span class="spacer" />
      <button type="button" class="close" aria-label="Close details" :title="hint('Close details', 'detail.close')" @click="emit('close')"><Icon name="close" :size="16" /></button>
    </div>
    <div class="head">
      <Checkbox :status="task.status" :label="`Complete ${task.title}`" @toggle="emit('toggle-complete')" />
      <textarea
        v-model="title"
        class="title"
        rows="1"
        aria-label="Title"
        @keydown.enter.prevent="save()"
        @focus="startTyping('title')"
        @blur="save(), (typing = null)"
      />
    </div>
    <textarea
      v-model="notes"
      class="notes"
      rows="3"
      placeholder="Notes"
      aria-label="Notes"
      @focus="startTyping('notes')"
      @blur="save(), (typing = null)"
    />

    <div class="fields">
      <FieldRow :label="text.do_date.row">
        <button type="button" class="value" :title="hint(text.do_date.title, 'task.setDoDate')" @click="emit('pick', 'task.setDoDate')">
          <template v-if="when(task.do_date)"><Icon v-if="task.do_date === today" name="star" :size="14" filled class="star" />{{ when(task.do_date) }}</template>
          <span v-else class="placeholder">{{ text.do_date.empty }}</span>
        </button>
      </FieldRow>
      <FieldRow :label="text.due_date.row">
        <button type="button" class="value" :title="hint(text.due_date.title, 'task.setDueDate')" @click="emit('pick', 'task.setDueDate')">
          <template v-if="task.due_date">{{ when(task.due_date) }}</template><span v-else class="placeholder">{{ text.due_date.empty }}</span>
          <span v-if="task.inherited?.due_date" class="from">from {{ task.inherited.due_date }}</span>
        </button>
      </FieldRow>
      <FieldRow :label="text.deadline.row">
        <button type="button" class="value" :title="hint(text.deadline.title, 'task.setDeadline')" @click="emit('pick', 'task.setDeadline')">
          <span v-if="task.deadline" class="red">{{ when(task.deadline) }}</span><span v-else class="placeholder">{{ text.deadline.empty }}</span>
          <span v-if="task.inherited?.deadline" class="from">from {{ task.inherited.deadline }}</span>
        </button>
      </FieldRow>
      <FieldRow v-for="f in (task.flags ? FLAG_FIELDS : [])" :key="f" :label="paneText(f).row">
        <select
          v-if="task.flags"
          class="flag"
          :aria-label="f === 'inbox' ? 'In the Inbox' : 'In Someday'"
          :value="task.flags[f].own === null ? 'inherit' : task.flags[f].own ? 'yes' : 'no'"
          @change="emit('set-flag', f, ({ inherit: null, yes: true, no: false } as const)[($event.target as HTMLSelectElement).value as 'inherit' | 'yes' | 'no'])"
        >
          <option value="yes">Yes</option>
          <option value="no">No</option>
          <option value="inherit">{{ task.flags[f].from ? `As parent (${task.flags[f].effective ? 'yes' : 'no'})` : 'Not set (no)' }}</option>
        </select>
        <span v-if="task.flags?.[f].own === null && task.flags[f].from" class="from">from {{ task.flags[f].from }}</span>
      </FieldRow>
      <FieldRow label="Tags">
        <!-- [UI-66] Each tag is a link to its tasks; "+" (or "Add tags") opens the tag picker. -->
        <span v-if="task.tags.length" class="tags">
          <button v-for="t in task.tags" :key="t" type="button" class="tag" :title="`Show tasks tagged #${t}`" @click="emit('tag', t)">#{{ t }}</button>
          <button type="button" class="add-tag" aria-label="Add or remove tags" :title="hint('Add or remove tags', 'task.setTags')" @click="emit('pick', 'task.setTags')">
            <Icon name="plus" :size="14" />
          </button>
        </span>
        <button v-else type="button" class="value" :title="hint('Tags', 'task.setTags')" @click="emit('pick', 'task.setTags')">
          <span class="placeholder">Add tags</span>
        </button>
      </FieldRow>
    </div>

    <div class="section">
      <span>Properties</span>
      <button type="button" class="link" @click="emit('edit-fields')">Edit fields</button>
    </div>
    <div class="fields">
      <FieldRow v-for="p in properties" :key="p.key" :label="p.name">
        <PropertyEditor :field="p" @set="(v) => emit('set-property', p.key, v)" @pick="emit('pick', 'task.setProperty', p.key)" />
      </FieldRow>
    </div>

    <div class="footer"><Icon name="bot" :size="14" />{{ task.footer }}</div>
  </section>
</template>

<style scoped>
.from {
  margin-left: 8px;
  font-size: 12.5px;
  color: var(--mute);
}

.flag {
  height: 28px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
}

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

.crumbs {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--mute);
}

.spacer {
  flex: 1;
}

.close {
  display: flex;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.head :deep(.checkbox) {
  margin-top: 8px;
}

.title {
  flex: 1;
  resize: none;
  border: 0;
  background: none;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 26px;
  font-weight: 500;
  line-height: 1.2;
  field-sizing: content;
}

.notes {
  resize: vertical;
  border: 0;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 14.5px;
  line-height: 1.55;
  field-sizing: content;
  min-height: 3lh;
}

.fields {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--line);
}

.value {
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

.tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.tag {
  padding: 0;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  cursor: pointer;
}

.tag:hover {
  text-decoration: underline;
}

.add-tag {
  display: flex;
  padding: 2px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.add-tag:hover {
  color: var(--ink);
  background: var(--chip);
}

.section {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 4px;
  margin-bottom: -10px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  font-size: 12.5px;
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
  cursor: pointer;
}

.footer {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--mute);
}
</style>
