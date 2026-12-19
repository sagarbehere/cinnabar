// [CMD-63] ADR 260 decisions 12 and 13: a task's kind, a task or a reminder, set on the selected tasks: `B` toggles it as `X`
// toggles completion (a reminder when any selected is a task, a task when all are reminders); the panes' Kind rows set it
// ([UI-123]). Each writes the tasks' own kind through `updateTasks`, one undo step; a task's kind is stored as none ([DATA-69]).
import type { TaskKind } from '@cinnabar/filter';
import { liveTaskStates } from '../live-tasks';
import { hasSelection, notEditing, type Add } from './kit';
import { updateSelection } from './selection-update';
import { kindTitle, namedKind, TOGGLE_KIND_TITLE } from './task-words';

/** [CMD-63] The kind `B` makes of the tasks `kinds`: a task when every one is a reminder, else a reminder. */
export const toggledKind = (kinds: readonly TaskKind[]): TaskKind =>
  // arch-exception(kind-words-by-hand): a kind chosen, the other of the two, not a word written for one
  namedKind(kinds) === 'reminder' ? 'task' : 'reminder';

export function addKindCommands(add: Add): void {
  add({
    id: 'task.toggleKind',
    lingers: true, // a task that no longer matches a view filtered by its kind stays with its countdown ([UI-46])
    title: TOGGLE_KIND_TITLE,
    keys: [{ keys: 'B', when: notEditing }],
    when: hasSelection,
    run: async (ctx) => {
      const kind = toggledKind((await liveTaskStates(ctx.core, ctx.selection)).map((t) => t.kind));
      await updateSelection(ctx, kindTitle(kind), { kind });
    },
  });
  add({
    id: 'task.setKind',
    lingers: true,
    title: 'Set kind',
    palette: false, // [UI-123] the panes' Kind rows run it with the kind picked
    when: hasSelection,
    run: (ctx, { kind }) => updateSelection(ctx, kindTitle(kind), { kind }),
  });
}
