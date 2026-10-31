// The row editor ([UI-69]): opening it on a task, with the task's own fields as tints ([UI-70]), and
// closing it (R-86). What Enter saves, the list runs as `task.rename` on the edited task (ADR 164).
import type { Schema } from '@cinnabar/core';
import { rowOwn } from '@cinnabar/ui/logic';
import { computed, type ShallowRef } from 'vue';
import type { AppState } from './app-state';

export interface RowEditorDeps {
  state: AppState;
  schema: ShallowRef<Schema | null>;
  /** [CMD-43] The tag list, for completing `#`. */
  loadTags: () => Promise<void>;
}

export function createRowEditor(d: RowEditorDeps) {
  const { state } = d;
  /** [UI-69] Opens the row editor on `id` (null: none), with the task's own fields as tints ([UI-70]); `text` in place of its title ([UI-90]). */
  async function startRename(id: string | null, text?: string) {
    const row = id ? state.rows.get(id) : undefined;
    state.editOwn = row && d.schema.value ? rowOwn(row, d.schema.value, state.today) : undefined;
    state.editText = text;
    state.editingId = id;
    await d.loadTags();
  }
  return {
    startRename,
    /** Closes the row editor. */
    endRename: () => void ((state.editingId = null), (state.editText = undefined)),
    /** The edited task's own fields, as the editor opened on them. */
    editOwn: computed(() => state.editOwn),
  };
}
