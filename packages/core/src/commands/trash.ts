// The Trash's and Help's commands ([CMD-32], ADR 033, [UI-60]), and restoring a view's task from the Trash ([VIEW-17]).
import { emptyTrash, purgeTask, restoreTask } from '../operations/trash';
import { plural } from '../plural';
import { named, notEditing, onlyWhen, stays, ui, uiCommand, viewCommand, type Add } from './kit';
import type { CommandContext } from './registry';
import { undoable } from './undoable';
import { restoredLabel } from './step-events';

/** The Trash row selected, if any. */
const trashed = (ctx: CommandContext) => ctx.trash?.selected ?? null;

/** A Trash row's title, from the schema's task lookup (R-61), which knows tasks in the Trash too. */
const titleOf = async (ctx: CommandContext, id: string) => (await ctx.schema()).taskState?.(id).title ?? '';

export function addTrashAndHelp(add: Add): void {
  add(stays(uiCommand('trash.open', 'Trash', undefined, (ctx) => ui(ctx).openTrash())));
  add({
    id: 'trash.restore',
    screen: 'stays',
    title: 'Restore',
    keys: [{ keys: 'R', when: notEditing }],
    when: (ctx) => trashed(ctx) !== null,
    run: async (ctx) => {
      const id = trashed(ctx) as string;
      await undoable(ctx, restoredLabel(await titleOf(ctx, id)), (tx) => restoreTask(tx, ctx.core, { id })); // [TREE-16]
    },
  });
  add({
    id: 'view.restoreTask',
    title: 'Restore task',
    // [VIEW-17] The open view's task is in the Trash: put it back.
    when: (ctx) => ctx.branch?.state === 'trash',
    run: async (ctx) => {
      const { id, title } = ctx.branch as { id: string; title: string };
      await undoable(ctx, restoredLabel(title), (tx) => restoreTask(tx, ctx.core, { id })); // [TREE-16]
    },
  });
  add({
    id: 'trash.purge',
    danger: true,
    screen: 'stays',
    title: 'Delete forever',
    keys: [
      { keys: 'Backspace', when: notEditing },
      { keys: 'Delete', when: notEditing },
    ],
    when: (ctx) => trashed(ctx) !== null,
    run: async (ctx) => {
      const id = trashed(ctx) as string;
      await undoable(ctx, `${named('Deleted', await titleOf(ctx, id))} forever`, (tx) =>
        purgeTask(tx, ctx.core, { id }),
      ); // [TREE-17]
    },
  });
  add({
    id: 'trash.empty',
    danger: true, // it deletes every row in the Trash forever (Q53, ADR 132)
    screen: 'stays',
    title: 'Empty trash',
    when: (ctx) => ctx.trash !== undefined,
    run: (ctx) => undoable(ctx, 'Emptied the Trash', (tx) => emptyTrash(tx, ctx.core)), // [TREE-17]
  });
  addHelpCommands(add);
}

/** [UI-60] Help, the keyboard shortcuts and the filter syntax. */
function addHelpCommands(add: Add): void {
  add(stays(uiCommand('help.open', 'Help', undefined, (ctx) => ui(ctx).openHelp()))); // [UI-60]
  // [UI-86] not in the phone's arrangement, which no keyboard comes with (the iPhone); the iPad keeps it
  add(
    onlyWhen(
      (ctx) => !ctx.phone,
      stays(
        uiCommand('help.shortcuts', 'Keyboard shortcuts', [{ keys: '?', when: notEditing }], (ctx) =>
          ui(ctx).showShortcuts(),
        ),
      ),
    ),
  );
  add(
    stays(viewCommand({ id: 'help.filterSyntax', title: 'Filter syntax', run: (ctx) => ui(ctx).showFilterSyntax() })),
  ); // [UI-60]
  // [UI-117] Help → About's rows, their titles the rows' labels; run by the page, which shows a link's row only where the
  // project has the link (`project-links.json`), so not in the palette
  const about = [
    uiCommand('help.licence', 'License', undefined, (ctx) => ui(ctx).openLicence()),
    uiCommand('help.source', 'Source code', undefined, (ctx) => ui(ctx).openProjectLink('source')),
    uiCommand('help.support', 'Support', undefined, (ctx) => ui(ctx).openProjectLink('support')),
    uiCommand('help.website', 'Website', undefined, (ctx) => ui(ctx).openProjectLink('website')),
    uiCommand('help.openSource', 'All open-source licenses', undefined, (ctx) => ui(ctx).openOpenSource()),
  ];
  for (const command of about) add({ ...stays(command), palette: false });
}

/** [UI-63] How many rows the Trash holds: "3 items" (its header, and the sidebar's Trash button). */
export const trashCountText = (rows: number): string => plural(rows, 'item', 'items');

/** [UI-63] A deleted branch's subtasks, after its title: "and 4 subtasks", or nothing when it has none. */
export const trashSubtasksText = (subtasks: number): string =>
  subtasks ? `and ${plural(subtasks, 'subtask', 'subtasks')}` : '';
