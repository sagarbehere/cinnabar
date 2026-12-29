// What the entry row's quick entry needs ([CMD-36]): the completion lists, and core's askers for a typed repeat and the group's option.
import {
  newTaskInputAt,
  previewNewTaskGroup,
  previewNewTaskRepeat,
  previewRowEditRepeat,
  type NewTaskAt,
} from '@cinnabar/core';
import { entryGroupOf, type GroupValuer, type RepeatPreviewer } from '@cinnabar/ui/logic';
import { computed, type ComputedRef } from 'vue';
import { entryAt, type EntryDeps } from './entry-place';

/**
 * [UI-68] [UI-70] [CMD-60] What a typed repeat will do, as core plans the write: a row edit's (`id`), or the entry row's new
 * task, with the input its command sends where the row is (`newTaskInputAt`, B-138: below a task, its parent as stored now).
 * `_shown`, the list the last refresh drew, isn't read: a new one makes a new previewer, so the line is asked again from what
 * is stored now (another device's move of the task above, its parent's dates edited; review F2 of fb8a2e2).
 */
function entryRepeatPreview(d: EntryDeps, at: NewTaskAt, group: string | undefined, _shown: unknown): RepeatPreviewer {
  return async ({ title, values, clear, id }) => {
    const schema = d.schema.value;
    if (!schema) return null;
    if (id !== undefined) return previewRowEditRepeat(d.core, schema, { id, edit: { values, clear } });
    const input = await newTaskInputAt(d.core, schema, at, { title, values, group }); // as its command sends it, its group too (ADR 266)
    return previewNewTaskRepeat(d.core, schema, { ...input, viewId: d.view.value?.id });
  };
}

/**
 * [CMD-29] ADR 212's amendment, point 7: the option the entry row's group gives its new task, as its command's plan works it
 * out (`previewNewTaskGroup` over the input `newTaskInputAt` makes, R-501), for the summary line. `_shown` isn't read: a refresh makes a new valuer, so it is asked again (a
 * parent's value changed meanwhile), as `entryRepeatPreview`'s.
 */
function entryGroupValuer(d: EntryDeps, at: NewTaskAt, group: string | undefined, _shown: unknown): GroupValuer {
  const ask: GroupValuer['ask'] = async (typed) => {
    const schema = d.schema.value;
    if (!schema) return undefined;
    const input = await newTaskInputAt(d.core, schema, at, { title: '', values: { tags: [], props: typed }, group }); // as its command sends it
    return previewNewTaskGroup(d.core, schema, { ...input, viewId: d.view.value?.id });
  };
  return { place: JSON.stringify([at, group ?? null]), ask };
}

/** [CMD-36] What the entry row's quick entry needs, with core's askers for where the row is now (a repeat's plan, the group's option). */
export function quickEntryOf(d: EntryDeps, entryRow: ComputedRef<{ anchorKey: string | null } | null>) {
  const { state } = d;
  /** [CMD-60] The previewer for where the entry row is: a new one when Tab or ⇧Tab moves it, or a refresh lands, so the line is worked out again. */
  const repeatPreview = computed(() =>
    entryRepeatPreview(
      d,
      state.entry ? entryAt(state.entry) : { kind: 'top' },
      entryGroupOf(state.entry, entryRow.value, d.listRows.value),
      state.outline,
    ),
  );

  /** [CMD-29] The asker of the entry row's group's option: a new one when the row moves, its group changes or a refresh lands. */
  const groupValue = computed(() =>
    entryGroupValuer(
      d,
      state.entry ? entryAt(state.entry) : { kind: 'top' },
      entryGroupOf(state.entry, entryRow.value, d.listRows.value),
      state.outline,
    ),
  );
  return computed(() => ({
    properties: d.schema.value?.properties ?? [],
    tags: d.tagNames.value,
    today: state.today,
    weekStart: d.weekStart.value,
    workdays: d.workdays.value,
    timeFormat: d.timeFormat.value,
    repeatPreview: repeatPreview.value,
    groupValue: groupValue.value,
  }));
}
