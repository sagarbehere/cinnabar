<script setup lang="ts">
// [UI-05] 408px, collapsible: breadcrumb, serif title (26px), notes, Do date/Due/Deadline/Tags,
// Properties with "Edit fields", and a footer naming the last editor.
import { flattenTyped } from '../logic/one-line';
import type { BareCommandId, RepeatRow } from '@cinnabar/core';
import { DATE_FIELDS, FLAG_FIELDS, type DateField, type FlagField, type Status, type TaskKind } from '@cinnabar/filter';
import { ref } from 'vue';
import { useDraft } from '../logic/draft';
import { paneText } from '../logic/fields';
import { tagLinkTitle, type PaneDate } from '../logic/format';
import { useCommand } from '../logic/key-hints';
import { useEnterKey } from '../logic/keymap';
import type { MenuItem } from '../logic/menu';
import Checkbox from './Checkbox.vue';
import CommandButton from './CommandButton.vue';
import DateFieldRow from './DateFieldRow.vue';
import FieldRow from './FieldRow.vue';
import FlagSelect from './FlagSelect.vue';
import Icon from './Icon.vue';
import InheritedFrom from './InheritedFrom.vue';
import KindSelect from './KindSelect.vue';
import Pane from './Pane.vue';
import PaneHeader from './PaneHeader.vue';
import PropertyEditor, { type PropertyField } from './PropertyEditor.vue';
import RepeatFieldRow from './RepeatFieldRow.vue';

interface DetailTask {
  id: string;
  title: string;
  notes: string | null;
  status: Status;
  /** [DATA-69] A task, or a reminder ([UI-122]). */
  kind: TaskKind;
  /** [UI-98] Each date as the pane shows it (`paneDate`), or none. */
  dates: Record<DateField, PaneDate | null>;
  tags: string[];
  footer: string;
  /** [UI-44] Values the task inherits, with the title of the task they come from. */
  inherited?: Partial<Record<DateField, string>> | undefined;
  /** [DATA-28], [DATA-30] Own and effective yes/no values, and where an inherited one comes from. */
  flags?:
    | Record<FlagField, { own: boolean | null; effective: boolean; from?: string | undefined; follow: string }>
    | undefined;
  /** [UI-103] The Repeat row, as core words it (`repeatRow`). */
  repeat?: RepeatRow | undefined;
}

// `menuOpen` defaults to undefined, not false, as PaneHeader's and ContextMenu's `open` (review F1 of d50771a)
const props = withDefaults(
  defineProps<{
    task: DetailTask;
    breadcrumb: string[];
    properties: PropertyField[];
    today: string;
    /** [UI-84] On the phone, the task's screen: "‹" and its "⋯" menu (`menu`, open while `menuOpen`). */
    phone?: boolean | undefined;
    menu?: readonly MenuItem[] | undefined;
    menuOpen?: boolean | undefined;
    /** [UI-53] OQ-21: whether a task is still live (core's `isLiveTask`): text typed for one another device deleted is dropped, not saved. */
    live: (id: string) => boolean;
  }>(),
  { phone: false, menu: undefined, menuOpen: undefined },
);
const emit = defineEmits<{ 'edit-fields': []; command: [id: BareCommandId]; menu: [open: boolean] }>();
// ADR 164: each field runs its command on the task it was typed for (ADR 055), whatever is selected by then.
const { run } = useCommand();

/**
 * [UI-53] A refresh or a synced edit doesn't overwrite a field being typed in; ADR 055: what was typed is saved
 * to the task it was typed for, also when the pane moves to another task meanwhile (`useDraft`, R-79).
 */
const fieldDraft = (field: 'title' | 'notes') =>
  useDraft({
    source: () => (field === 'title' ? props.task.title : (props.task.notes ?? '')),
    key: () => props.task.id,
    live: props.live, // [UI-53] OQ-21: its task deleted on another device (the pane went with it): the text is dropped
    save: (text, id) => {
      void (field === 'title'
        ? run('task.rename', { args: { title: text }, tasks: [id] })
        : run('task.setNotes', { args: { notes: text }, tasks: [id] })); // ADR 164
    },
  });
const title = fieldDraft('title');
const notes = fieldDraft('notes');
const titleBox = ref<HTMLTextAreaElement>();
useEnterKey(
  () => titleBox.value,
  () => title.save(),
); // the title is one line: Enter saves it
</script>

<template>
  <Pane class="pane" label="Task details">
    <PaneHeader
      close-label="Close details"
      :phone="phone"
      :menu="menu"
      :menu-open="menuOpen"
      @command="(id) => emit('command', id)"
      @menu="(o) => emit('menu', o)"
    >
      <div class="crumbs">
        <template v-for="(c, i) in breadcrumb" :key="i">
          <Icon v-if="i > 0" class="sep" name="chevron-right" size="xs" :stroke="2" /><span>{{ c }}</span>
        </template>
      </div>
    </PaneHeader>
    <div class="head">
      <Checkbox :status="task.status" :kind="task.kind" :title="task.title" class="press-around" />
      <textarea
        ref="titleBox"
        :value="title.text.value"
        class="title pane-title"
        :class="{ dismissed: task.kind === 'reminder' && task.status === 'done' }"
        rows="1"
        aria-label="Title"
        @focus="title.start()"
        @blur="title.end()"
        @input="title.text.value = flattenTyped($event.target as HTMLTextAreaElement)"
      />
    </div>
    <textarea
      v-model="notes.text.value"
      class="notes"
      rows="3"
      placeholder="Notes"
      aria-label="Notes"
      @focus="notes.start()"
      @blur="notes.end()"
    />

    <div class="fields">
      <DateFieldRow
        v-for="f in DATE_FIELDS"
        :key="f"
        :field="f"
        :value="task.dates[f]"
        :today="today"
        :from="task.inherited?.[f]"
      />
      <RepeatFieldRow v-if="task.repeat" :repeat="task.repeat" />
      <FieldRow v-for="f in task.flags ? FLAG_FIELDS : []" :key="f" :label="paneText(f).row">
        <FlagSelect
          v-if="task.flags"
          :field="f"
          :own="task.flags[f].own"
          :follow="task.flags[f].follow"
          @set="(v) => run('task.setFlag', { args: { field: f, value: v }, tasks: [task.id] })"
        />
        <InheritedFrom v-if="task.flags?.[f].own === null && task.flags[f].from" :name="task.flags[f].from" />
      </FieldRow>
      <FieldRow :label="paneText('kind').row">
        <KindSelect :kind="task.kind" @set="(k) => run('task.setKind', { args: { kind: k }, tasks: [task.id] })" />
      </FieldRow>
      <FieldRow :label="paneText('tags').row">
        <!-- [UI-66] Each tag is a link to its tasks; "+" (or "Add tags") opens the tag picker. -->
        <span v-if="task.tags.length" class="tags">
          <button
            v-for="t in task.tags"
            :key="t"
            type="button"
            class="text-button tag"
            :title="tagLinkTitle(t)"
            @click="run('tag.show', { args: { tag: t } })"
          >
            #{{ t }}
          </button>
          <CommandButton
            command="task.setTags"
            label="Add or remove tags"
            icon
            class="add-tag bare-button press-around"
          >
            <Icon name="plus" size="s" />
          </CommandButton>
        </span>
        <CommandButton v-else command="task.setTags" :label="paneText('tags').title" class="text-button field-value">
          <span class="placeholder">{{ paneText('tags').empty }}</span>
        </CommandButton>
      </FieldRow>
    </div>

    <div class="section section-label">
      <span>Properties</span>
      <button type="button" class="text-button link" @click="emit('edit-fields')">Edit fields</button>
    </div>
    <div class="fields">
      <FieldRow v-for="p in properties" :key="p.id" :label="p.name">
        <PropertyEditor
          :field="p"
          :subject="[task.id]"
          :live="live"
          @set="(v, typedFor) => run('task.setProperty', { args: { id: p.id, value: v }, tasks: typedFor })"
        />
      </FieldRow>
    </div>

    <div class="footer"><Icon name="bot" size="s" />{{ task.footer }}</div>
  </Pane>
</template>

<style scoped>
.pane {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

/* [UI-05] The path reads as a line of text: it wraps where it doesn't fit, no name cut short, taking the header's room beside its buttons. */
.crumbs {
  flex: 1;
  min-width: 0;
  font-size: var(--text-hint);
  color: var(--mute);
  overflow-wrap: anywhere;
}

.crumbs > .sep {
  display: inline-block; /* the reset draws an svg as a block, which would stack the names */
  margin-inline: var(--space-2);
}

.head {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.head :deep(.checkbox) {
  margin-top: var(--space-2);
}

.title {
  flex: 1;
  min-height: var(--press-min); /* [UI-32] a finger's press under one (R-267) */
  resize: none;
  border: 0;
  background: none;
  color: var(--ink);
  line-height: var(--leading-display);
  field-sizing: content;
}

/* [UI-123] A dismissed reminder's title is muted, as its row's is. */
.title.dismissed {
  color: var(--mute);
}

.notes {
  resize: vertical;
  border: 0;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: var(--text-field-ui);
  line-height: var(--leading-reading);
  field-sizing: content;
  min-height: 3lh;
}

.fields {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--line);
}

.placeholder {
  color: var(--mute);
}

.tags {
  --tags-gap: var(--space-2);
  /* the + drawn: its icon and its padding */
  --add-tag-size: calc(var(--icon-s) * var(--icon-scale) + 2 * var(--space-half));

  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--tags-gap);
}

.tag {
  min-width: var(--press-min); /* [UI-32] a short tag too, a finger's press under one (B-70) */
}

.tag:hover {
  text-decoration: underline;
}

/* [UI-32] B-70: the +'s press area (`.press-around`, centred on it under a finger) clear of the tag before it. */
.add-tag {
  width: var(--add-tag-size);
  height: var(--add-tag-size);
  margin-inline-start: max(0px, calc((var(--press-min) - var(--add-tag-size)) / 2 - var(--tags-gap)));
  padding: var(--space-half);
  border-radius: var(--radius-control);
}

.add-tag:hover {
  color: var(--ink);
  background: var(--chip);
}

.section {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: var(--space-1);
  margin-bottom: calc(var(--space-3) - var(--space-5)); /* the label 12 over its fields, not the pane's gap */
}

.link {
  font-size: var(--text-hint);
  font-weight: var(--weight-regular);
  letter-spacing: 0;
  text-transform: none;
}

.footer {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-hint);
  color: var(--mute);
}
</style>
