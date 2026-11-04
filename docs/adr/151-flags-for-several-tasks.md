# 151. Inbox and Someday for several tasks; "As parent" says what the parent gives; flags in the palette and the menu

- Status: **accepted (by owner, 2026-10-19, in conversation)**: found taking a pinned branch out of the Inbox; the bulk pane gets Inbox and Someday rows as menus, of three rendered (menus as the single pane's; three buttons; a value opening a picker); *Mark processed* also in the right-click menu, of three (the menu; a bulk-pane button, then dropped by the owner since the Inbox row does it; nowhere else); palette commands, a value per command with "Inbox: no" beside *Mark processed*, of three (without "Inbox: no"; two commands opening a picker); and the "As parent" label fixed; amended by ADR 195 (decision 3: *Mark processed* offered only for a selection holding a task in the Inbox)
- Date: 2026-10-19

## Context

The bulk pane ([UI-51]) lists the dates, tags and properties, not the two flags, so several tasks couldn't be taken out of the Inbox or put in Someday from it; *Mark processed* (`E`, [CMD-18]) had no button or menu item; and *Set Inbox or Someday* is not in the palette, so Someday had no keyboard path for a selection. In the single pane, a flag's third choice was labelled from the task's own value: after setting No, it read "Not set (no)", and choosing it gave "As parent (yes)".

## Decision

1. **The bulk pane has Inbox and Someday rows**, after Tags, each a menu as the single pane's: *Yes*, *No*, *As parent (…)*; while the selected tasks differ it shows *Mixed* until a choice sets all of them ([UI-51]).
2. **"As parent (yes|no)" names what following the parent would give**: the value of the nearest ancestor that holds one, even while the task holds its own; "Not set (no)" when no ancestor holds one ([UI-44]). `tasks_v` carries it per flag (`__parent`, and its source `__pfrom`), from the same tree walk that carries inheritance. With several tasks, *As parent* has no value in its label (each follows its own parent).
3. ***Mark processed* is in the right-click menu** of a task or a selection, with its key ([CMD-18]).
4. **The palette has a command per value**, each for the selected tasks: "Inbox: yes", "Inbox: no" (the same operation as *Mark processed*), "Inbox: as parent", "Someday: yes", "Someday: no", "Someday: as parent" ([CMD-52]).

## Where this lives

- What following the parent gives: core's projection (`packages/core/src/tasks-view.ts`), the column names `parentColumn`/`parentFromColumn` (`packages/filter/src/fields.ts`), read by `parentFlags` and worded by `followParentText` (`packages/core/src/own-values.ts`).
- The commands: `packages/core/src/commands/flags.ts`; the menu: `apps/app/src/state/menus.ts`; the rows: `packages/ui/src/components/BulkPane.vue`, the single pane's in `DetailPane.vue`, the shared menu `packages/ui/src/components/FlagSelect.vue`.

## Sync impact

None: the rows and commands write each task's own flag, as the single pane does (a `Tx` per task, only what changed).

## Consequences

`tasks_v` has two more columns per flag. Like every `tasks_v` column, a raw SQL filter may name them, so they are part of the language a stored view can use ([DATA-31] documents them); renaming them later would break such a view.

## Revisit if

A third flag appears (the menu would want a general form).
