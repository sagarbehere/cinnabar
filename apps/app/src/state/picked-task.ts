// [CMD-31] ADR 238, ADR 239 decision 4: a task opened from outside the list (the palette's pick, a reminder, Open its
// series), shown in a list that holds it, so it can be worked on in place (a subtask under it, an indent, a drag): the
// open view when its list as drawn holds it, else All tasks, its collapsed ancestors there expanded, then selected alone
// with its details, placed as a jump ([UI-55]). The one way to open a task from outside the list.
import { builtinViewId, type CoreContext } from '@cinnabar/core';
import type { AppState } from './app-state';

export interface PickedTaskDeps {
  state: AppState;
  core: CoreContext;
  loadRows: (ids: readonly string[]) => Promise<void>;
  openView: (id: string) => Promise<void>;
  /** Selects the task alone and opens its details, its screen on the phone (`selection.ts`). */
  openTaskNow: (id: string) => Promise<void>;
  /** Expands a parent's rows in the open view, every copy drawn (`folding.ts`). */
  openParent: (id: string) => Promise<void>;
  /** [UI-55] ADR 239: asks the list to place a row as a jump (`selection.ts`). */
  jumpList: (to: string | null) => void;
}

/** Whether the open view's list holds the task: its outline, which the quick filter narrows ([UI-59]), folded or not. */
const listHolds = (state: AppState, id: string) => state.outline.some((item) => item.id === id);

export function createPickedTask(d: PickedTaskDeps) {
  /** [CMD-31] ADR 238 decisions 1, 2, 4–6, ADR 239: inside the opener's job (the editor and a screen in its place left first). */
  async function openPicked(id: string): Promise<void> {
    await d.loadRows([id]);
    if (!listHolds(d.state, id)) {
      const all = builtinViewId(d.core, 'all');
      // decision 5: All tasks hidden from the sidebar still opens; deleted, the open view stays
      if (d.state.views.some((v) => v.id === all)) await d.openView(all);
    }
    if (listHolds(d.state, id)) {
      // decision 2: its collapsed ancestors expanded, so its row is drawn and the selection scrolls to it
      for (const ancestor of d.state.rows.get(id)?.ancestor_ids ?? []) await d.openParent(ancestor);
    }
    await d.openTaskNow(id);
    d.jumpList(d.state.activeId); // ADR 239 decision 1: placed a quarter down the list, room below it
  }
  return { openPicked };
}
