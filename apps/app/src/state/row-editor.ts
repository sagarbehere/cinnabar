// The row editor ([UI-69]): opening it on a task, with the task's own fields as tints ([UI-70]), and
// closing it (R-86). What Enter saves, the list runs as `task.rename` on the edited task (ADR 164).
import type { Schema } from '@cinnabar/core';
import { rowOwn } from '@cinnabar/ui/logic';
import { computed, type ShallowRef } from 'vue';
import type { AppState } from './app-state';

/** [UI-90] The row editor closed: no task edited, no text it was opened with (R-308): its own close, Esc's and a screen's, one way. */
export function closeRowEditor(s: { editingId: string | null; editText?: string | undefined }) {
  s.editingId = null;
  s.editText = undefined;
}

export interface RowEditorDeps {
  state: AppState;
  schema: ShallowRef<Schema | null>;
  /** [CMD-43] The tag list, for completing `#`. */
  loadTags: () => Promise<void>;
  /** D110: this device's zone, so an own fixed time set elsewhere names its zone. */
  timeZone: () => string;
}

export function createRowEditor(d: RowEditorDeps) {
  const { state } = d;
  /** [UI-69] Opens the row editor on `id` (null: none), with the task's own fields as tints ([UI-70]); `text` in place of its title ([UI-90]). */
  async function startRename(id: string | null, text?: string) {
    const row = id ? state.rows.get(id) : undefined;
    state.editOwn =
      row && d.schema.value ? rowOwn(row, d.schema.value, { today: state.today, timeZone: d.timeZone() }) : undefined;
    state.editText = text;
    state.editingId = id;
    await d.loadTags();
  }
  return {
    startRename,
    /** Closes the row editor. */
    endRename: () => closeRowEditor(state),
    /** The edited task's own fields, as the editor opened on them. */
    editOwn: computed(() => state.editOwn),
  };
}
