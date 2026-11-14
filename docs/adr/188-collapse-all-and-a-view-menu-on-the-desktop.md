# 188. Collapse all and expand all, kept per view; the desktop's view menu; the drop rules beside the filter

- Status: accepted (by owner, 2026-11-01, in conversation: points 1–5, per view)
- Date: 2026-11-01

## Context

At 10,000 tasks on the iPhone, a view of thousands of tasks, every parent expanded, left the owner lost (2026-11-01). Today a task is collapsed or expanded one at a time (`tree.collapse`, `tree.expand`, the chevron), and what is collapsed is kept on the device as one list of task ids for the whole app (`COLLAPSED`, [DATA-13]): a task collapsed in one view is collapsed in every view. "Collapse all" on that model would store thousands of ids.

Where it would go: the phone's view has a "⋯" menu ([UI-24], [UI-85]); the desktop's header has *Quick filter* and *View options*, which opens the view editor (`view.edit`), and the view's other commands are in the sidebar's right-click menu ([UI-57]) and the palette, so the desktop has no visible place for it.

The owner also asked why the view editor's "When a task is added or dropped here" card sits under the live preview in its side column, and on the phone below the preview, rather than with the other settings ([UI-21]). It has been there since the editor was built (00fb483), with no reason recorded. Its first rules are worked out from the filter ("inferred"), and its warning, that a new task can't match, is about the filter.

## Decision

1. **Per view, collapsed unless opened, or opened unless collapsed:** each view keeps, on this device, a mode (`expanded` or `collapsed`) and the tasks that differ from it. *Collapse all* sets the view's mode to `collapsed` and clears its exceptions; *Expand all* sets `expanded` and clears them; a chevron or `←` `→` adds or removes one exception. What is kept is two values and the exceptions, however many tasks the view holds. Today's list becomes each view's exceptions to `expanded`, read once (a reader that tolerates the old value, §4 rule 3). Kept on the device, never synced, as now ([DATA-13]).
2. **Commands** `view.collapseAll` and `view.expandAll`, in the palette, with keys (proposed `⌥⌘←` and `⌥⌘→`, checked against the registry's keys), in the phone's "⋯" and the desktop's view menu (point 3). A selected task that collapse all hides gives its selection to its nearest shown ancestor; a new task made under a collapsed parent opens that parent, as now.
3. **The desktop's view menu:** the header's *View options* becomes a "⋯" menu with the phone's items in the same order: *Edit view…* first, *Collapse all*, *Expand all*, then *Reset view to default* (a built-in view), *Unpin from sidebar*, *Delete view*. One menu on every device, built from the registry as the others are.
4. **The view editor's drop rules beside the filter:** "When a task is added or dropped here" moves into the main column, right after the Filter section; the side column holds only the live preview. On the phone it follows the filter, above the other sections.
5. **No slower, even as felt** (the owner, 2026-11-01): every view's state is read once at the start into memory, as the one list is today, and a view opened reads nothing more; whether a task is shown open stays one lookup a row (the mode, unless the task is an exception: a `Set`); a chevron or *Collapse all* changes memory and the list at once, and the kept value is written after, under the lock, smaller than today's list. *Expand all* at 10,000 draws a screenful, as a view's opening does (the list draws only what is in view). Guards: both commands are the palette's, so `perf:sweep` times them at 10,000 in both arrangements (over its limit fails, ADR 186), and ADR 186's ceilings fail a view switch that reads storage per view.

## Consequences

- Spec first: [UI-21], [UI-24], [UI-57] (the desktop's menu), a line for the two commands, and [DATA-13] for the kept value's new shape.
- Medium work: the kept value and its reader with tests (the old list read as exceptions), the outline's expanded test reading the view's mode, two commands, the menu, the editor's sections moved; snapshots for the header, the menu and the editor.
- One more click to the view editor on the desktop (the menu, then *Edit view…*); the palette and the menu's key reach it at once.

## As built (2026-11-01)

The keys are `⇧←` and `⇧→` (D93: `⌥⌘←` `⌥⌘→` switch a browser's tabs on macOS). Point 5's guard for a view switch is a store test counting the kept values read (`apps/app/src/state/folds.test.ts`): ADR 186's ceilings count storage queries, not `LocalState` reads.

Point 4: the drop rules follow the filter's *As text* line, when the Builder shows it: that line is the filter, written out, so it stays beside the filter card.

## The owner's answer

Per view (2026-11-01).

## Sync impact

None: kept on this device only.
