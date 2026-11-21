// The commands that move around the app without changing data ([CMD-07]): the selection, the panes, the
// tree's keys, the list's own commands and the pinned views' numbers (R-155).
import {
  goes,
  hasList,
  hasSelection,
  keyOnly,
  notEditing,
  onlyWhen,
  viewCommand,
  stays,
  ui,
  uiCommand,
  type Add,
} from './kit';
import { touchFirst, type CommandContext } from './registry';

/** [CMD-02] ⌘1–⌘9: the pinned views' numbers, each a command `view.jump.<n>`. */
export const JUMP_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** [UI-74] ↑ ↓ (J K) and ⇧↑ ⇧↓. */
export function addSelectionKeys(add: Add): void {
  add(
    stays(
      keyOnly(
        onlyWhen(
          hasList,
          uiCommand(
            'selection.down',
            'Move selection down',
            [{ keys: 'ArrowDown' }, { keys: 'J', when: notEditing }],
            (ctx) => ui(ctx).moveSelection(1, false),
          ),
        ),
      ),
    ),
  );
  add(
    stays(
      keyOnly(
        onlyWhen(
          hasList,
          uiCommand(
            'selection.up',
            'Move selection up',
            [{ keys: 'ArrowUp' }, { keys: 'K', when: notEditing }],
            (ctx) => ui(ctx).moveSelection(-1, false),
          ),
        ),
      ),
    ),
  );
  add(
    keyOnly(
      onlyWhen(
        hasList,
        uiCommand('selection.extendDown', 'Extend selection down', [{ keys: 'Shift+ArrowDown' }], (ctx) =>
          ui(ctx).moveSelection(1, true),
        ),
      ),
    ),
  );
  add(
    keyOnly(
      onlyWhen(
        hasList,
        uiCommand('selection.extendUp', 'Extend selection up', [{ keys: 'Shift+ArrowUp' }], (ctx) =>
          ui(ctx).moveSelection(-1, true),
        ),
      ),
    ),
  );
}

/** [CMD-24] [CMD-50] The detail pane and the side pane. */
export function addPaneCommands(add: Add): void {
  add(
    onlyWhen(
      hasSelection,
      uiCommand(
        'detail.open',
        'Open detail pane',
        [{ keys: 'Space', when: notEditing }, { keys: 'Mod+ArrowDown' }],
        (ctx) => ui(ctx).openDetail(),
      ),
    ),
  );
  // [CMD-24] Esc closes the innermost open thing; with nothing open it clears the selection.
  add(
    stays(
      keyOnly(
        uiCommand('detail.close', 'Close, or clear the selection', [{ keys: 'Escape' }], (ctx) =>
          ui(ctx).closeDetail(),
        ),
      ),
    ),
  );
  add(
    onlyWhen(
      (ctx) => ctx.pane === true,
      uiCommand('pane.close', 'Close side pane', undefined, (ctx) => ui(ctx).closePane()),
    ),
  ); // [CMD-50] the panes' ×: the pane only
  // [UI-87] ADR 172 decision 3, D67: Back, the "‹" of a task's screen: the innermost thing open closes, where it is
  add(onlyWhen((ctx) => ctx.phone === true, stays(uiCommand('app.back', 'Back', undefined, (ctx) => ui(ctx).back()))));
  // [UI-83] [UI-87] ADR 172: on the phone, back from a view's list to the views screen (its header's "‹", ADR 193)
  add(
    onlyWhen(
      (ctx) => ctx.phone === true,
      goes(uiCommand('view.showViews', 'Show views', undefined, (ctx) => ui(ctx).showViews())),
    ),
  ); // it leaves the list and any screen: an editor with changes asks first ([UI-67])
}

/** → ←: expand and collapse. */
export function addTreeKeys(add: Add): void {
  add(
    keyOnly(
      onlyWhen(
        hasSelection,
        uiCommand('tree.expand', 'Expand', [{ keys: 'ArrowRight', when: notEditing }], (ctx) =>
          ui(ctx).setExpanded(true),
        ),
      ),
    ),
  );
  add(
    keyOnly(
      onlyWhen(
        hasSelection,
        uiCommand('tree.collapse', 'Collapse', [{ keys: 'ArrowLeft', when: notEditing }], (ctx) =>
          ui(ctx).setExpanded(false),
        ),
      ),
    ),
  );
  // [CMD-55] ADR 188, D93: every task of the open view, kept per view on this device; ⇧← ⇧→ beside ← → (⌥⌘← ⌥⌘→ switch a browser's tabs)
  add(
    onlyWhen(
      hasList,
      uiCommand('view.collapseAll', 'Collapse all', [{ keys: 'Shift+ArrowLeft', when: notEditing }], (ctx) =>
        ui(ctx).foldAll('collapsed'),
      ),
    ),
  );
  add(
    onlyWhen(
      hasList,
      uiCommand('view.expandAll', 'Expand all', [{ keys: 'Shift+ArrowRight', when: notEditing }], (ctx) =>
        ui(ctx).foldAll('expanded'),
      ),
    ),
  );
  addGroupKeys(add);
}

/** [CMD-55] A view's groups: folding one, and moving the selection to the next or previous. */
function addGroupKeys(add: Add): void {
  // [CMD-55] ADR 212's amendment (b), A4: a view's groups, ⌥⇧ beside ⇧← ⇧→; a heading's click names its own group
  const foldGroup = (id: 'view.foldGroup' | 'view.unfoldGroup', title: string, keys: string, folded: boolean) =>
    add(
      onlyWhen(hasGroups, {
        id,
        title,
        keys: [{ keys, when: notEditing }],
        run: async (ctx: CommandContext, args?: { group: string }) => {
          await ui(ctx).foldGroup(folded, args?.group);
        },
      }),
    );
  foldGroup('view.foldGroup', 'Fold group', 'Shift+Alt+ArrowLeft', true);
  foldGroup('view.unfoldGroup', 'Unfold group', 'Shift+Alt+ArrowRight', false);
  add(
    stays(
      onlyWhen(
        hasGroups,
        uiCommand('selection.nextGroup', 'Next group', [{ keys: 'Shift+Alt+ArrowDown', when: notEditing }], (ctx) =>
          ui(ctx).toGroup(1),
        ),
      ),
    ),
  );
  add(
    stays(
      onlyWhen(
        hasGroups,
        uiCommand(
          'selection.previousGroup',
          'Previous group',
          [{ keys: 'Shift+Alt+ArrowUp', when: notEditing }],
          (ctx) => ui(ctx).toGroup(-1),
        ),
      ),
    ),
  );
}

/** [CMD-55] ADR 212's amendment (b): a list whose view is grouped by a date or a choice property as core reads it, so it has group headings. */
const hasGroups = (ctx: CommandContext): boolean => hasList(ctx) && ctx.grouped === true;

/** [CMD-24] [UI-59] Select all, the view's filter, the quick filter. */
export function addListCommands(add: Add): void {
  add(
    onlyWhen(
      hasList,
      uiCommand('selection.all', 'Select all', [{ keys: 'Mod+A', when: notEditing }], (ctx) => ui(ctx).selectAll()),
    ),
  ); // not offered without a list
  // [UI-85] ADR 173 decision 4, D96: the selection mode, on the phone or under a finger, entered from a view's "⋯" or the palette; Done (or Back) leaves it
  add(
    onlyWhen(
      (ctx) => touchFirst(ctx) && ctx.listShown === true && ctx.selecting !== true,
      stays(uiCommand('selection.start', 'Select', undefined, (ctx) => ui(ctx).startSelecting())),
    ),
  );
  add(
    onlyWhen(
      (ctx) => ctx.selecting === true,
      stays(uiCommand('selection.done', 'Done selecting', undefined, (ctx) => ui(ctx).stopSelecting())),
    ),
  );

  add(
    viewCommand({
      id: 'view.editFilter',
      title: 'Edit view filter',
      keys: [{ keys: '/', when: notEditing }],
      run: (ctx) => ui(ctx).openViewEditor(ctx.view.id, 'text'),
    }),
  ); // its pinned view (ADR 055), as `view.edit`
  add(
    viewCommand({
      id: 'view.quickFilter',
      title: 'Quick filter',
      keys: [{ keys: 'F', when: notEditing }],
      run: (ctx) => ui(ctx).openQuickFilter(),
    }),
  ); // [UI-59]
}

/** [CMD-02] ⌘1–⌘9. */
export function addJumpKeys(add: Add): void {
  for (const n of JUMP_NUMBERS) {
    add(
      goes(
        keyOnly(
          uiCommand(`view.jump.${n}` as const, `Jump to pinned view ${n}`, [{ keys: `Mod+${n}` }], (ctx) =>
            ui(ctx).jumpToPinnedView(n),
          ),
        ),
      ),
    );
  }
}
