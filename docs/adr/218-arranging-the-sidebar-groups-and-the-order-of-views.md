# 218. Arranging the sidebar: groups, and the order of views

- Status: **proposed** (the owner asked for sidebar groups to be manageable before launch, 2026-11-22, in conversation; B-182)
- Date: 2026-11-22

## Context

A sidebar group can only be made: *Pin as view* takes a new group's name ([VIEW-05], [DATA-44]). Nothing renames, deletes or reorders a group, moves a view into or out of one, or reorders views at all; `updateView` accepts `sidebar_group_id`, but nothing sends it (B-182). A person who pins one view into a group can't tidy the sidebar afterwards. The owner wants this before the launch.

The owner, 2026-11-22: a view is self-contained, and the view editor is about what a view shows; which group it sits in belongs to the sidebar, managed in Settings → Views and the sidebar, never in the view editor.

What exists: a group is a `sidebar_group` row (name, `order_key`); a view names its group in `sidebar_group_id` and has its own `order_key`; `sidebarOrder` lays out built-in views, then each group in order with its views in order, then "Saved views", and already reads a view whose group is gone as in "Saved views" ([CMD-45], ADR 068 decision 1). A group with no view in the sidebar is drawn nowhere.

## Decision

**Principles.**
- P1. Arranging the sidebar is the sidebar's business: groups and the place of each view are managed in Settings → Views and on the sidebar itself, never in the view editor.
- P2. Every arrangement has a command, a keyboard path, and a touch path on the phone (ADR 173), as every action does.
- P3. Each write is one value on one row: a group's name, a group's place, a view's group, a view's place. Nothing reads a list, changes it and writes it back (§4 rule 2).
- P4. Deleting a group loses nothing: its views go to "Saved views", and Undo brings the group back with them.

**Decisions.**
1. **Groups are items in Settings → Views' list** (once accepted, this amends ADR 068 decision 2, and its header and ADR 068 link to each other). Under "Yours", each group is a selectable row above its views, an empty group included, then "Saved views" and *New view*. A selected group's panel: its name (a field, as a tag's Rename box, [UI-65]: Enter renames), how many views it holds, *Move up* and *Move down*, and *Delete group* ("Its views move to Saved views"). *New group* sits beside *New view*: it asks for a name ([DATA-44]: "A group needs a name.") and selects the new group.
2. **A view's panel in Settings → Views gains "Sidebar group"** beside its "In sidebar" switch: a menu of the groups in order, then "Saved views", then *New group…* (named, then the view moved into it, as [VIEW-05] does: two undo steps). It also gains *Move up* and *Move down*, moving the view among the views of its group (or of "Saved views").
3. **The sidebar itself.** Right-click (a long-press on touch) on a group's heading opens a menu: *Rename group…*, *Move group up*, *Move group down*, *Delete group*. A view's menu ([UI-57]) gains *Move to group…*, *Move up* and *Move down*. On a computer, dragging a view onto a group's heading moves it into that group, and dragging it between two views places it there; dragging a heading between two groups reorders the groups. Drag is a shortcut for the commands, never the only way.
4. **Commands.** `view.moveToGroup` (*Move to group…*, a picker as *Move to…* is for tasks: the groups, "Saved views", "New group…"), `view.moveUp`, `view.moveDown`, `group.new`, `group.rename`, `group.moveUp`, `group.moveDown`, `group.delete`. In the palette for the open view and its group; no default keys (sidebar arrangement is rare; the palette and the menus reach them). Each is one undo step, named ("Moved “Home” to Areas", "Deleted group “Areas”").
5. **Deleting a group** deletes its row only. Its views are not rewritten: `sidebarOrder` already shows a view whose group is gone in "Saved views", on every device. Undo restores the row, and the views are back in it. *Delete group* asks nothing: nothing is lost, and Undo is a key away.
6. **Empty groups** show in Settings → Views (decision 1), where they can be renamed, filled or deleted, and not in the sidebar, as today: a heading with nothing under it would be a click that does nothing.
7. **Places** use `keyBetween` with the row's id suffix (§4 rule 7): moving a group or a view writes its own `order_key` only. Built-in views keep their own order and are never in a group.
8. **The spec**: [UI-58] (the groups in the list, the two panels), [UI-57] (the view menu's items), [UI-03] and a new rule for the group heading's menu and the drags, [DATA-44] (renaming refuses an empty name too), [CMD-45] unchanged (⌘1–9 follow whatever order results). [VIEW-05] unchanged.

## Where this lives

Core: `operations/views.ts` (the owner of views and groups: `renameSidebarGroup`, `deleteSidebarGroup`, `moveSidebarGroup`, `moveViewToGroup`, `moveView`), `sidebar-order.ts` (unchanged reader), commands in `packages/core/src/commands` (a `groups.ts` beside the view commands). UI: `ViewSettings.vue` and its logic module (the group rows and panel), `Sidebar.vue` (the heading's menu, the drags through the drag logic's owner), the phone's views screen ([UI-83]). Tests: core unit tests per operation; `tests/sync/operations.test.ts` covers each new operation on two replicas (§4 rule 10); one end-to-end test by keyboard and one by drag. `docs/owners.md`: the sidebar arrangement under the views row.

## Sync impact

Writes, from any device: a group's `name`, a group's `order_key`, a group's deletion (`isDeleted` through `lifecycle.ts`), a view's `sidebar_group_id`, a view's `order_key`; each one column of one row, last writer wins per column. Concurrent cases: a view moved into a group another device deletes reads as in "Saved views" (the reader, decision 5), and comes back if that delete is undone; two devices renaming one group keep the later name; two moving one view keep the later group; two moves of different views or groups to the same spot get different keys (the id suffix). No repair is needed: no invariant spans rows. A second start writes nothing (§4 rule 4).

## Consequences

- The sidebar becomes arrangeable by keyboard, mouse and touch, and the website can document groups properly.
- Settings → Views' list grows a kind of item; its cursor ([UI-74]) moves over groups and views alike.
- About 4–5 units: the operations and their sync tests; the commands; Settings → Views; the sidebar's menus and drags; the phone.

## Open for the owner

- Drag in the sidebar (decision 3) in this ADR's units, or the commands and menus first and drag after.
- Empty groups shown in the sidebar too (dimmed, as a place to drag into), or only in Settings (decision 6, recommended).

## Revisit if

People want groups inside groups, or built-in views moved into groups.
