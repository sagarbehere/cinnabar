---
areas: [CMD]
phase: 1
---

# Commands and keyboard

A single command registry drives shortcuts, the ⌘K palette, menus and context menus (ADR 013). This file holds the hand-written semantics. The keymap generated from the registry lives in `docs/generated/keyboard.md`.

## Registry

Every user action is a `Command { id, title, keys?, when(ctx), run(ctx, args) }` in `packages/core/commands`.

- **[CMD-01]** Every user action is registered as a command. The palette, menus, context menus and keyboard shortcuts are all built from the registry.
- **[CMD-02]** No UI element calls a mutation directly; it dispatches a command. (manual: enforced by lint/dependency rules; review any new UI mutation path)
- **[CMD-03]** A command is only offered and runnable when its `when(ctx)` returns true.
- **[CMD-04]** Command ids are unique; registering a duplicate id fails.
- **[CMD-05]** `docs/generated/keyboard.md` is generated from the registry, and `npm run docs:check` fails if it is stale.
- **[CMD-06]** Every action is reachable by keyboard alone. Nothing is mouse-only. (phase 2)
- **[CMD-32]** Trash commands (ADR 033): "Trash" opens the Trash; in it, "Restore" (`R`) and "Delete forever" (`⌫` or `Delete`) act on the selected row, and "Empty trash" on all of them. `↑ ↓` move the selection there, and `Esc` goes back to the view you came from. (phase 3)
- **[CMD-31]** The command palette (`⌘K`) shows, with nothing typed, only the commands that can run from it as they are, each with its key. It leaves out commands that need input the palette can't give (a view's filter, a property's settings, the week start, "Inherited by subtasks", importing a file, dragging, naming a new sidebar group: the screens that ask for that input run them), the plain navigation keys (moving or extending the selection, expand, collapse, `Esc`) and the nine "jump to pinned view" commands (views are found by name instead). Typing narrows the commands and adds matching views and tasks below them, in three sections in this order: Commands, Views, Tasks. A section with nothing matching isn't shown. A pinned view shows its `⌘` number. Each section shows at most 50 items, so one can't crowd out another. Choosing a view opens it; choosing a task selects it and opens its details ([UI-48]). (phase 3)

## Default keymap

Seed; replaced by the generated `docs/generated/keyboard.md` once the registry exists in Phase 1. macOS shown; `Ctrl` replaces `⌘` on Linux and Windows.

| Keys | Command |
|---|---|
| `⌘K` | Command palette / quick find (tasks, views, commands) |
| `N` | New task at this level: under the same parent as the selected task (in the current view if nothing is selected) |
| `⌘N` | New top-level task in the current view |
| `⇧N` | New subtask of the selected task |
| `⏎` / `⇧⏎` (in the entry row) | Create the task and finish / create it and add another below |
| `⌫` or `Delete` | Delete task: the selected tasks (Undo in the toast) |
| `⌘A` | Select every task in the view |
| `↑ ↓` or `J K` | Move selection |
| `⇧↑ ⇧↓` | Extend selection |
| `Enter` | Rename title inline |
| `Space` or `⌘↓` | Open detail pane |
| `Esc` | Close the picker, the rename, then the detail pane; then clear the selection |
| `⌘]` / `⌘[` or `Tab` / `⇧Tab` (when not editing) | Indent / outdent |
| `⌥↑ ⌥↓` | Move among siblings (manual sort only) |
| `→ ←` | Expand / collapse |
| `X` or `⌘.` | Complete / reopen |
| `M` | Move to… (fuzzy: tasks = reparent, views = apply drop rules) |
| `D` | Set do date (natural language, chrono-node) |
| `⇧D` / `⇧L` | Due date / deadline |
| `#` | Tags |
| `P` | Priority (or any property marked with a hotkey in its def) |
| `.` | Set any property… |
| `/` | Edit current view's filter (text mode) |
| `F` | Quick filter: narrow the view while you type ([UI-59]) |
| `⌘1…9` | Jump to pinned views |
| `⌘Z / ⇧⌘Z` | Undo / redo |
| `E` | Mark processed (leave the Inbox) |
| `?` | Keyboard shortcuts (Help, [UI-60]) |
| `R` (in the Trash) | Restore ([CMD-32]) |
| `⌫` or `Delete` (in the Trash) | Delete forever ([CMD-32]) |

- **[CMD-07]** The default keymap binds the commands in the table above. On Linux and Windows, `Ctrl` replaces `⌘`.
- **[CMD-08]** Indent makes the task the last child of its previous sibling; outdent makes it the next sibling of its parent. Both move the whole subtree.
- **[CMD-09]** "Move among siblings" (`⌥↑ ⌥↓`) is only available when the view's sort is `manual` and exactly one task is selected.
- **[CMD-10]** New task (`N` / `⌘N`) in a view applies that view's add rules ([views.md](views.md)).
- **[CMD-22]** `N` ("New task at this level") with one task selected opens a new task under the same parent, right below it where the view orders that level by hand and where the sort puts it otherwise ([CMD-27], [CMD-29]), and applies the view's add rules except the parent (as [CMD-19]). With no task or several selected, it behaves like `⌘N`, which always creates a top-level task in the view. (phase 3)
- **[CMD-19]** New subtask (`⇧N`) applies the view's add rules too, except that it never changes the parent: a subtask created in Today gets do → today, and one created in the Inbox inherits `inbox` from its parent. Its entry row opens directly below the parent, and the new task becomes the parent's first subtask ([CMD-27]). A collapsed parent expands to show the new subtask. (phase 3)
- **[CMD-20]** New task in a view that isn't a drop target ([DROP-07]), such as a view filtering on title text or raw SQL, creates the task in the Inbox instead, with the toast "Added to Inbox: <View> can't hold new tasks". (The Logbook is a drop target: a task created there is created completed.) (phase 3)
- **[CMD-11]** "Move to…" lists tasks (choosing one reparents) and views (choosing one applies its drop rules). Views that can't be drop targets are hidden.
- **[CMD-12]** `Tab` / `⇧Tab` indent and outdent only when no text field is being edited.
- **[CMD-18]** "Mark processed" (`E`, when not editing) sets the selected tasks' own `inbox` to no ([VIEW-12]); their subtasks follow by inheritance unless they set their own. Undoable. (phase 3)
- **[CMD-23]** `⌫` or `Delete` (when not editing) deletes the selected tasks and their subtasks ([TREE-13]) as one undo step. The toast names what went, e.g. "Deleted “Plan trip” and 4 subtasks · Undo" or "Deleted 3 tasks · Undo". (phase 3)
- **[CMD-33]** Completing or reopening tasks that the view then no longer shows removes them at once, with no countdown (ADR 036). The Undo toast names what happened: "Completed “Plan trip”", "Completed “Plan trip” and 4 subtasks" (the open subtasks it completed too), "Completed 3 tasks", "Reopened “Plan trip”", "Reopened 3 tasks". The selection moves on as [UI-48] says. A click on a row's checkbox at the same spot as the previous one, within half a second (`CLICK_GUARD_MS`) of a row leaving the list, is ignored, so a quick double-click can't complete the task that slid under the pointer; a click elsewhere, and keys, aren't affected. (phase 3)
- **[CMD-30]** Creating a task shows an Undo toast that names it: "New task “Buy milk” · Undo", or "New subtask “Buy milk” · Undo". (A task that goes to the Inbox instead shows the [CMD-20] toast.) (phase 3)
- **[CMD-24]** `⌘A` (when not editing) selects every task the view shows. `Esc` closes, in order, an open picker, an inline rename and the detail pane; when none is open, it clears the selection and keeps the keyboard cursor where it is. (phase 3)
- **[CMD-25]** With several tasks selected, choosing a tag, or an option of a multi-select property, adds it to all of them, or removes it from all when every one already has it; their other tags and options are left alone. The picker shows it checked only when all of them have it. (phase 3)
- **[CMD-26]** Complete / reopen (`X`, `⌘.`, the checkbox, the bulk pane's button) on several tasks: if any of them is open, the open ones are completed and the done ones are left alone; only when all are done are they reopened. (phase 3)
- **[CMD-27]** Creating tasks happens in the list. `N`, `⇧N`, `⌘N` and the "New task" button at the end of the list open an entry row in the list where the task will go ([UI-52]); there is no dialog. Enter creates the task and ends the entry; `⇧Enter` creates it and opens the next entry row right below it, at the same level, for adding several in a row (ADR 026). While typing, `Tab` makes the row a subtask of the task entered just before it at that level (in a level sorted newest first that task is just below the row), or, if none was entered there yet, of the task above it at the same level; and `⇧Tab` moves it out one level, below its parent. `Esc`, or Enter or `⇧Enter` on an empty row, ends the entry; so does clicking elsewhere, which keeps a typed title as a task. The selection stays where it was before the entry started, and each new task follows the view's rules as in [CMD-10], [CMD-19] and [CMD-22]. (phase 3)
- **[CMD-29]** The entry row always sits where its task will appear, so nothing moves after Enter or `⇧Enter`. Where the view orders that level by hand, the row is placed as [CMD-22] and [CMD-19] say, and after `⇧Enter` the next row opens below the task just created. Where the view's sort orders that level ([VIEW-11]), the row goes where the sort will put a new task, and stays there for the next one: at the top of the level when the sort's first field is creation or update time, newest first; otherwise at the end. (phase 3)
- **[CMD-28]** Keys typed into a text field (a title, notes, a property, the entry row, a picker, the view editor) only edit that text: the list's shortcuts, `⌫`, `Delete`, `⌘A`, `N`, `X` and `E` included, apply only when no text field has focus. `Esc` acts on the innermost thing only: it cancels an inline rename without saving it, closes a picker without closing the pane behind it, ends the entry row, and otherwise follows [CMD-24]. (phase 3)

## Pickers

- **[CMD-13]** The date, tag, property and move pickers are comboboxes that are fully operable by keyboard. (phase 2)
- **[CMD-34]** The tag picker (`#`, ADR 038). A space or a comma separates tags, and a leading `#` is ignored. With one word typed, the list shows the existing tags that contain it, best first: the tag spelt exactly so, then those starting with it, then the rest, alphabetically within each; "Create #word" comes last, and only when no tag is spelt exactly so. Enter picks the highlighted item, which is the first, so a prefix completes to an existing tag; `↓` reaches "Create". Picking a tag adds or removes it as [CMD-25] says. With several words typed (`work home`, `#work, #home`), the only item is "Add #work #home", naming what Enter adds: each word that is a tag as typed, otherwise the first existing tag it completes to, otherwise the word as a new tag; they are added to every selected task, never removed. A word that breaks [DATA-38] shows "A tag can’t contain “&”" instead, and Enter does nothing. A tag made before [DATA-38] that breaks it is listed with what's wrong ("contains a space"). The picker stays open for more until `Esc`. (phase 3)
- **[CMD-35]** "Show tag…" (in `⌘K`, ADR 038) opens a picker of every tag; choosing one does what clicking that tag does ([UI-66]). (phase 3)
- **[CMD-14]** The do-date picker accepts natural language (chrono-node), e.g. "tmrw", "next fri". (phase 2)
- **[CMD-21]** Typed dates are all-or-nothing. If any word of the input isn't part of the date, the picker shows no date rather than a guess ("first monday of nov" → no match, not this Monday). The only extra words allowed are a leading "on", "by", "at" or "due", and a time, which is dropped. "day after tomorrow" and "day before yesterday" work with or without "the". Input that points back in time ("last fri", "2 days ago", "last week") gives the past date; everything else gives the next matching date ("sep 1" → next 1 September). (phase 3)

## Undo and redo

- **[CMD-15]** Undo/redo is a command-level stack of inverse operations, kept locally and never synced.
- **[CMD-16]** One command is one undo step, however many rows it changes.
- **[CMD-17]** Redo re-applies the last undone command; running a new command clears the redo stack.
