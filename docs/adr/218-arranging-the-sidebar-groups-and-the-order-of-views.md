# 218. Arranging the sidebar: groups, and the order of views

- Status: **accepted (by owner, 2026-11-22, in conversation: "I'm accepting the ADRs as written")**; asked for by the owner before launch (B-182), revised the same day after three independent reviews (UX and UI, the implementation against the code), each finding folded in below.
- Date: 2026-11-22
- Amends: ADR 068 decisions 1 and 6–7 (Settings → Views' list gains its sidebar groups as items, and its cursor moves over them)

## Context

A sidebar group can only be made: *Pin as view* takes a new group's name ([VIEW-05], [DATA-44], `group.create` "New sidebar group", not in the palette). Nothing renames, deletes or reorders a group, moves a view into or out of one, or reorders views at all. `updateView` accepts `sidebar_group_id`, but nothing sends it (B-182). A person who pins one view into a group can't tidy the sidebar afterwards. The owner wants this before the launch.

The owner, 2026-11-22: a view is self-contained, and the view editor is about what a view shows; which group it sits in belongs to the sidebar, managed in Settings → Views and on the sidebar, never in the view editor.

What exists, and what the reviews found in the code:
- A group is a `sidebar_group` row (name, `order_key`; deleted by `isDeleted`, no Trash, never purged). A view names its group in `sidebar_group_id` and has its own `order_key`, in one key space over every view, built-in ones included (`nextViewOrder`).
- `sidebarOrder`/`viewSections` lay out built-in views, then each group in order with its views in order, then "Saved views"; a view whose group is missing or deleted reads as in "Saved views", a built-in view never in a group (`sidebar-order.ts`). A section with no views is dropped (the sidebar hides empty groups).
- Positions between neighbours are made by `keysAmong` and `rekeyTwins` (`ordering.ts`), which handle twins and unreadable keys but are written for tasks only; views and groups only ever append.
- The pin-group picker (`pickers.ts`, `picker-props.ts`) already lists the groups, "No group (Saved views)" and "New group “x”".
- Commands act on the open view (`viewCommand`) or the sidebar menu's view (`state.menuView`); `Target` has no group. Settings → Views selects a view id only.
- "Group" already means list grouping in the app (*Group by…*, *Fold group*, *Next group*), and "Move up" is a task command ([CMD-09]).

## Decision

**Principles.**
- P1. Arranging the sidebar is the sidebar's business: groups and the place of each view are managed in Settings → Views and on the sidebar itself, never in the view editor or the view header's "⋯" menu.
- P2. Every arrangement has a command, a keyboard path, and a touch path on the phone (ADR 173).
- P3. Each write is the values of one row: a group's name, a group's place, a view's group with its place. The one exception is the existing rule for twins: re-keying rows that share a key writes their keys too (as `rekeyTwins` does for tasks).
- P4. Deleting a group loses nothing: its views go to "Saved views", and Undo brings the group back with them.
- P5. Where a thing moves is decided in core from the list the person sees, never in the UI (§2).

**Settings → Views (the place that shows everything).**
1. **The list** ([UI-58]): under "Yours", each group is a selectable row above its views, an empty group included ("No views yet"), each group row showing its views' ⌘ numbers ("⌘5–7"). "Saved views" is a heading the cursor skips, styled as a heading, not as a group. *New view* and *New sidebar group* end the "Yours" part. The selection is a view or a group; the tab opens on its first item, which may now be a group. When a selected group is deleted, the selection moves as [UI-74] says: to the next item in the list as it was (the group's first view, now under "Saved views").
2. **A group's panel**: "Sidebar group", its name (a field, as Settings → Tags' Rename box, [UI-65]: Enter renames, [DATA-44]'s check), how many views it holds, *Move up* and *Move down* (disabled at the ends), and *Delete sidebar group* with the note "Its views move to Saved views." An empty group's panel says how to fill it: "No views yet. Choose this group for a view here, or use *Move to sidebar group…* on a view in the sidebar."
3. **A view's panel**: its "In sidebar" block becomes the switch, then its group (the filterable pin-group picker, generalised: the groups in order, "No group (Saved views)", "New group “x”"), replacing today's words "in the “Home” group", then its ⌘ number, then *Move up* and *Move down* within its group (disabled at the ends; hidden while the view isn't in the sidebar). For a view not in the sidebar, the group still shows and can be changed: it is where *Pin to sidebar* puts it back ([VIEW-16]).
4. **Keys**: in Settings → Views, `⌥↑` `⌥↓` move the selected item, a group among groups or a view within its group, as they move a task ([CMD-09]); `↑ ↓` and `J K` keep moving the cursor ([UI-74]); the moved item stays selected.

**The sidebar.**
5. A group's heading has a pointer and a hover state on a computer. Right-click (a long-press on touch, on the phone's views screen too, [UI-83]) opens its menu: *Rename sidebar group…* (opens Settings → Views with the group selected and its name field focused: one place to rename), *Move sidebar group up*, *Move sidebar group down*, *Delete sidebar group*. "Saved views" has no menu.
6. A view's menu ([UI-57]) gains *Move to sidebar group…* (the generalised picker), *Move view up* and *Move view down* (disabled at the ends of its group). None of these is in the view header's "⋯" ([UI-04], P1).
7. **Drag**, in its own units after the commands and menus and before the launch: on a computer, a view dragged by its row (past a threshold, so a click still opens it) and dropped between two views takes that place, in that group; dropped on a heading, it goes last in that group. A heading dragged between groups reorders them. While a view is dragged, empty groups' headings show as places to drop, and the task-drop decorations ([UI-19]) stay off. Drag is a shortcut for the commands, never the only way.

**Commands and naming.**
8. Titles say "sidebar group" and "view", so they don't collide with list grouping or the task commands: *New sidebar group* (the existing `group.create`, now in the palette too), *Rename sidebar group…*, *Move sidebar group up*/*down*, *Delete sidebar group*, *Move view to sidebar group…*, *Move view up*/*down*. In the menus, where the context is plain, the same titles. No default keys beyond decision 4. Each is one undo step, named: "Moved “Home” to Areas", "Deleted sidebar group “Areas” · 3 views moved to Saved views".
9. **Targets**: a command acts on a view or a group named by its menu or by Settings → Views' selection; from the palette, on the open view and its group. `Target` gains the group, every caller in the same unit (lesson 2).

**Core.**
10. **Positions** (P5): one position owner for tasks, views and groups: `keysAmong` and `rekeyTwins` generalised to a table and its sibling list. A move names its place relative to the list the person sees (`{ before | after: id }`, read from `sidebarOrder` for the sidebar, from the Settings layout for Settings), and core turns it into a key. *Move up*/*down* never cross into the next group; *Move to sidebar group* does that.
11. **Moving a view into a group** writes the view's `sidebar_group_id` and its `order_key` together, last in that group; a drop between two views writes the place it was dropped. `moveViewToGroup` is the one writer of a view's group after it is made: `sidebar_group_id` leaves `ViewPatch` (`updateView`), and stays on `createView` for *Pin as view*. It refuses a built-in view and a group that is deleted or unknown.
12. **Deleting a group** deletes its row only (`isDeleted`, through `lifecycle.ts`); it is not in the Trash, since nothing in it is lost. Its views are not rewritten: the reader shows them in "Saved views" on every device, and every picker ticks "No group (Saved views)" for them. Undo restores the row, and the views are back in it.
13. **Layouts**: the owner of the sidebar's order gains a Settings layout that lists empty groups; the sidebar keeps hiding them (and shows them only while a view is dragged, decision 7). Group names are cut with an ellipsis wherever they are drawn (the sidebar's headings, set in capitals, run wider).
14. **Reader tests** (`stored-readers.test.ts`) for the new write checks: a built-in view with a group id reads as built-in, a dangling group id reads as "Saved views", and a group's unreadable `order_key` reads as missing.

**Spec.** [UI-58] (the list's groups and headings, the two panels, `⌥↑ ⌥↓`; *Delete sidebar group* asks nothing, unlike *Delete view*), [UI-57] (the view menu's items, disabled at the ends), [UI-03] and a new rule for a group heading's menu and the drags, [UI-83] and [UI-87] (the phone: the long-press menus, a group's screen in Settings), [DATA-44] (a rename is checked as a new name is), [VIEW-05] (`group.create` named as in the palette), [CMD-45] unchanged (⌘1–9 follow the order that results).

## Where this lives

Core: `ordering.ts` (the generalised position owner), `operations/views.ts` (`renameSidebarGroup`, `deleteSidebarGroup`, `moveSidebarGroup`, `moveViewToGroup`, `moveView`; `ViewPatch` without the group), `sidebar-order.ts` (the Settings layout), commands in a `groups.ts` beside the view commands (the group half of the pin commands moves there). UI: `ViewSettings.vue` and its logic (the list's item kinds, the two panels), the generalised pin-group picker, `Sidebar.vue` (the heading's menu; the drags, in their own units, through the drag owner), the phone's Settings screens. App: `Target` with a group, Settings' selection as a view or a group. Tests: unit tests per operation and per layout; `tests/sync/operations.test.ts` (derived, so each new operation gets its two-replica test); the reader tests of decision 14; end-to-end tests by keyboard, by touch (`@phone`, pressing each new control, ADR 173 decision 8) and, with drag, by mouse. `docs/owners.md`: the sidebar arrangement, and positions owned once for three tables.

## Sync impact

Writes, from any device: a group's `name`, a group's `order_key`, a group's deletion (`isDeleted`), a view's `sidebar_group_id` with its `order_key`, a view's `order_key`; twins re-keyed when two rows share a key. Last writer wins per column. Concurrent cases (checked against the reader and `revert` by the implementation review):
- A view moved into a group another device deletes reads as in "Saved views", and comes back into it if that delete is undone.
- A group deleted, then renamed or moved on another device, then its delete undone: it comes back with the newer name or place.
- Two devices moving one view: the later group and the later key win, each column on its own; a mix (one device's group, the other's key) is still a valid place, shown where the key falls in that group.
- Two moves to the same spot get different keys (the id suffix).
No repair is needed: no invariant spans rows. A second start writes nothing (§4 rule 4).

## Consequences

- The sidebar becomes arrangeable by keyboard, touch and, with drag, the mouse; the website can document groups properly.
- One owner of positions for every ordered table, where tasks had their own.
- About 6–7 units: positions and the operations with their sync and reader tests; the commands, targets and picker; Settings → Views; the sidebar and phone menus; drag (one or two units).

## Revisit if

People want groups inside groups, or built-in views moved into groups.
