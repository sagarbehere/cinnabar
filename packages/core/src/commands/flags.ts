// Inbox and Someday on the selected tasks: [CMD-18] Mark processed, the panes' menus ([UI-44], [UI-51]) and, ADR 151,
// a palette command per value ([CMD-52]). Each writes the tasks' own value; `null` inherits from the parent again.
import { builtinName, type FlagField } from '@cinnabar/filter';
import { hasSelection, notEditing, type Add } from './kit';
import { updateSelection } from './selection-update';
import { fieldStepLabel } from './step-events';

/** [CMD-52] The palette's commands: a field, a value, and the words its title gives the value. */
const PALETTE_FLAGS = [
  ['task.inboxYes', 'inbox', true],
  ['task.inboxNo', 'inbox', false],
  ['task.inboxFollow', 'inbox', null],
  ['task.somedayYes', 'someday', true],
  ['task.somedayNo', 'someday', false],
  ['task.somedayFollow', 'someday', null],
] as const satisfies readonly (readonly [string, FlagField, boolean | null])[];
const VALUE_WORDS = { true: 'yes', false: 'no', null: 'as parent' } as const;

/**
 * [CMD-18] ADR 195: whether a selected task is in the Inbox by its field (its effective `inbox`, [DATA-31]), from the
 * rows loaded (`rowOf`): yes when one is, no when every one isn't, unknown (undefined) when one isn't loaded.
 */
export function selectionInInbox(
  selection: readonly string[],
  rowOf: (id: string) => { inbox: boolean } | undefined,
): boolean | undefined {
  let unknown = false;
  for (const id of selection) {
    const row = rowOf(id);
    if (row?.inbox) return true;
    if (!row) unknown = true;
  }
  return unknown ? undefined : false;
}

export function addFlagCommands(add: Add): void {
  add({
    id: 'task.markProcessed',
    lingers: true,
    title: 'Mark processed',
    keys: [{ keys: 'E', when: notEditing }],
    when: (ctx) => hasSelection(ctx) && ctx.inboxSelected !== false, // ADR 195: only where it would take a task out
    // [CMD-18] Its own inbox → no; subtasks that don't set their own follow ([DATA-31]).
    run: (ctx) => updateSelection(ctx, 'Mark processed', { inbox: false }),
  });
  add({
    id: 'task.setFlag',
    lingers: true,
    title: 'Set Inbox or Someday',
    palette: false,
    when: hasSelection,
    // [DATA-31] The task's own value; null inherits from the parent again ([UI-44]).
    run: (ctx, { field, value }) => updateSelection(ctx, fieldStepLabel(field, builtinName), { [field]: value }),
  });
  for (const [id, field, value] of PALETTE_FLAGS) {
    const title = `${builtinName(field)}: ${VALUE_WORDS[`${value}`]}`;
    add({
      id,
      lingers: true,
      title,
      when: hasSelection,
      run: (ctx) => updateSelection(ctx, title, { [field]: value }),
    });
  }
}
