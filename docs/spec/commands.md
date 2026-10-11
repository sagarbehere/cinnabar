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
- **[CMD-47]** Keys, clicks and commands take effect one after another, in the order they were made (ADR 053): a key pressed right after switching views (from the sidebar, its menu or the palette) acts on the new view, and keys typed during a slow command apply after it. A command that fails says so ([UI-73]) and doesn't stop the ones after it; one that hasn't finished after 10 seconds shows the storage banner, and the ones after it run. (phase 3)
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
| `Enter` | Edit the task in its row ([UI-69]) |
| `Space` or `⌘↓` | Open detail pane |
| `Esc` | Close the picker, the row editor, then the detail pane; then clear the selection |
| `⌘]` / `⌘[` or `Tab` / `⇧Tab` (when not editing) | Indent / outdent |
| `⌥↑ ⌥↓` | Move among siblings (manual sort only) |
| `→ ←` | Expand / collapse |
| `X` or `⌘.` | Complete / reopen |
| `M` | Move to… (fuzzy: tasks = reparent, views = apply drop rules) |
| `D` | Set do date (natural language, chrono-node) |
| `⇧D` / `⇧L` | Due date / deadline |
| `#` | Tags |
| `P` | Priority (or any property marked with a hotkey in its def) |
| `.` | Set property… |
| `/` | Edit current view's filter (text mode) |
| `F` | Quick filter: narrow the view while you type ([UI-59]) |
| `⌘1…9` | Jump to pinned views |
| `⌘Z / ⇧⌘Z` | Undo / redo |
| `E` | Mark processed (leave the Inbox) |
| `?` | Keyboard shortcuts (Help, [UI-60]) |
| `R` (in the Trash) | Restore ([CMD-32]) |
| `⌫` or `Delete` (in the Trash) | Delete forever ([CMD-32]) |

- **[CMD-07]** The default keymap binds the commands in the table above. On Linux and Windows, `Ctrl` replaces `⌘`.
- **[CMD-08]** Indent makes the task the last child of its previous sibling; outdent makes it the next sibling of its parent. Both move the whole subtree. With several tasks selected, they move as one block, in the order the list draws them, and a selected subtask of a selected task moves with it: indent puts each under the nearest task above it at its level that isn't selected (indenting B and C under A gives A with B and C, in that order), and if one of them has no task above it, nothing moves and the reason is shown; outdent puts them after their parent, in order (ADR 081).
- **[CMD-09]** "Move among siblings" (`⌥↑ ⌥↓`) is only available when the view's sort is `manual` and exactly one task is selected.
- **[CMD-10]** New task (`N` / `⌘N`) in a view applies that view's add rules ([views.md](views.md)).
- **[CMD-22]** `N` ("New task at this level") with one task selected opens a new task under the same parent, right below it where the view orders that level by hand and where the sort puts it otherwise ([CMD-27], [CMD-29]), and applies the view's add rules except the parent (as [CMD-19]). With no task or several selected, it behaves like `⌘N`, which always creates a top-level task in the view. (phase 3)
- **[CMD-19]** New subtask (`⇧N`) applies the view's add rules too, except that it never changes the parent: a subtask created in Today gets do → today, and one created in the Inbox inherits `inbox` from its parent. Its entry row opens directly below the parent, and the new task becomes the parent's first subtask ([CMD-27]). A collapsed parent expands to show the new subtask. (phase 3)
- **[CMD-20]** New task in a view that isn't a drop target ([DROP-07]), such as a view filtering on title text or raw SQL, creates the task in the Inbox instead, with the toast "Added to Inbox: <View> can't hold new tasks". This holds for `⌘N` and for `N` alike; a subtask created there keeps its parent and inherits from it. (The Logbook is a drop target: a task created there is created completed.) (phase 3)
- **[CMD-11]** "Move to…" lists tasks (choosing one reparents) and views (choosing one applies its drop rules). Views that can't be drop targets are hidden. Several tasks moved to a task become its last subtasks in the order the list draws them (ADR 081).
- **[CMD-12]** `Tab` / `⇧Tab` indent and outdent only when no text field is being edited.
- **[CMD-18]** "Mark processed" (`E`, when not editing) sets the selected tasks' own `inbox` to no ([VIEW-12]); their subtasks follow by inheritance unless they set their own. Undoable. (phase 3)
- **[CMD-23]** `⌫` or `Delete` (when not editing) deletes the selected tasks and their subtasks ([TREE-13]) as one undo step. The toast names what went, e.g. "Deleted “Plan trip” and 4 subtasks · Undo" or "Deleted 3 tasks · Undo". (phase 3)
- **[CMD-33]** Completing or reopening tasks that the view then no longer shows removes them at once, with no countdown (ADR 036). This includes a task whose countdown is running ([UI-17]): its countdown ends and it leaves at once. The Undo toast names what happened: "Completed “Plan trip”", "Completed “Plan trip” and 4 subtasks" (the open subtasks it completed too), "Completed 3 tasks", "Reopened “Plan trip”", "Reopened 3 tasks". The selection moves on as [UI-48] says. A click on a row's checkbox at the same spot as the previous one, within half a second (`CLICK_GUARD_MS`) of a row leaving the list, is ignored, so a quick double-click can't complete the task that slid under the pointer; a click elsewhere, and keys, aren't affected. (phase 3)
- **[CMD-30]** Creating a task shows an Undo toast that names it: "New task “Buy milk” · Undo", or "New subtask “Buy milk” · Undo". (A task that goes to the Inbox instead shows the [CMD-20] toast.) (phase 3)
- **[CMD-24]** `⌘A` (when not editing) selects every task the view shows. `Esc` closes, in order, an open picker, the row editor ([UI-69]) and the detail pane; when none is open, it clears the selection and keeps the keyboard cursor where it is. (phase 3)
- **[CMD-25]** With several tasks selected, choosing a tag, or an option of a multi-select property, adds it to all of them, or removes it from all when every one already has it; their other tags and options are left alone. The picker shows it checked only when all of them have it. (phase 3)
- **[CMD-26]** Complete / reopen (`X`, `⌘.`, the checkbox, the bulk pane's button) on several tasks: if any of them is open, the open ones are completed and the done ones are left alone; only when all are done are they reopened. (phase 3)
- **[CMD-27]** Creating tasks happens in the list. `N`, `⇧N`, `⌘N` and the "New task" button at the end of the list open an entry row in the list where the task will go ([UI-52]); there is no dialog. Enter creates the task and ends the entry; `⇧Enter` creates it and opens the next entry row right below it, at the same level, for adding several in a row (ADR 026). While typing, `Tab` makes the row a subtask of the task entered just before it at that level (in a level sorted newest first that task is just below the row), or, if none was entered there yet, of the task above it at the same level; and `⇧Tab` moves it out one level, below its parent. `Esc`, or Enter or `⇧Enter` on an empty row, ends the entry; so does clicking elsewhere, which keeps a typed title as a task. The selection stays where it was before the entry started, and each new task follows the view's rules as in [CMD-10], [CMD-19] and [CMD-22]. The text can also set tags, dates and properties (quick entry, [CMD-36]). (phase 3)
- **[CMD-29]** The entry row always sits where its task will appear, so nothing moves after Enter or `⇧Enter`. Where the view orders that level by hand, the row is placed as [CMD-22] and [CMD-19] say, and after `⇧Enter` the next row opens below the task just created. Where the view's sort orders that level ([VIEW-11]), the row goes where the sort will put a new task, and stays there for the next one: at the top of the level when the sort's first field is creation or update time, newest first; otherwise at the end. (phase 3)
- **[CMD-28]** Keys typed into a text field (a title, notes, a property, the entry row, a picker, the view editor) only edit that text: the list's shortcuts, `⌫`, `Delete`, `⌘A`, `N`, `X` and `E` included, apply only when no text field has focus. `Esc` acts on the innermost thing only: it cancels the row editor without saving anything, closes a picker without closing the pane behind it, ends the entry row, and otherwise follows [CMD-24]. (phase 3)

## Quick entry (ADR 039)

- **[CMD-36]** Quick entry. When the entry row creates a task ([CMD-27]), a task or a subtask, its text is read for fields as [CMD-37] to [CMD-40] say. The task's title is the text without the recognised parts (the words left, joined by single spaces), and the recognised fields are set on it. If nothing is left for the title, Enter and `⇧Enter` create nothing and the summary line says "Needs a title" ([UI-68]). Editing a task in its row reads only what's typed during the edit ([CMD-44]). The rules live in one parser in core, the same for every device. (phase 3)
- **[CMD-44]** Editing in the row (ADR 040, [UI-69], [UI-70]). The saved title is never read for fields: its words stay title text while they're unchanged, and a word changed during the edit counts as typed. Text typed during the edit is read as quick entry ([CMD-37] to [CMD-41]). A typed value replaces the field's current value; typed tags and multi-select options are added to the task's own. A removed tint clears its field when saved: the tag, the date, the property, or for Someday the task's own value, so it follows its parent again. Enter, or clicking elsewhere, saves the title and every field change as one undoable step ([CMD-16]); if nothing changed, nothing is saved. If nothing is left for the title, Enter saves nothing and the summary line says "Needs a title", and clicking elsewhere cancels. `Esc` cancels all of it. A task that then stops matching the view lingers like any edited task ([UI-46]). While the editor is open, a refresh or a synced change never changes its text or its tints ([UI-53]). Every edit and every command from a button, menu, pane or the palette applies to the tasks it was made on, even if the selection changes before it runs; a key applies to the selection the keys before it left (ADR 055). (phase 3)
- **[CMD-37]** Markers work anywhere in the text. `#word` at the start of a word is a tag ([DATA-08], [DATA-38]); several are fine. `/field` at the start of a word names a field by its name or key, ignoring case: Do date (`do`), Due date (`due`), Deadline, Tags (`tag`), Inbox, Someday, or any custom property ("/waiting on", "/waiting_on"). The value follows after a space, as [CMD-39] says; Inbox and Someday take no value, and a yes/no property with no value means yes. A marker without a valid value isn't recognised and stays title text. (phase 3)
- **[CMD-38]** Words at the end of the text work too, for typing and dictation alike. Working back from the end, piece by piece, while each piece is recognised: a date phrase, which is the do date; `due <date>`; `deadline <date>`; `<property name> <value>`, with the property's whole name (names of several words too: "waiting on Ravi"); `tag <word>`; `inbox`; `someday`. Markers ([CMD-37]) are passed over. The first piece that isn't recognised stops it: everything before it is title text, even words that would count at the end. Case doesn't matter, and a full stop or comma after a piece (as dictation adds) is ignored. A time right after a date phrase ("tomorrow 5pm", "fri at 9:30") stays in the title and the date before it still counts ("Call mum 5pm", do tomorrow); a time alone sets nothing. Times of day come with ADR 035, repeats with Phase 6. (phase 3)
- **[CMD-39]** Values. A date is a date phrase, all or nothing as in [CMD-21], without a time; the longest phrase that parses counts. A select or multi-select takes one of its options by label (labels of several words too). A number is a number; a duration is minutes or hours written as `15m`, `1h30m`, `90`, "1 hour", "30 minutes" or "1 hour 30 minutes". A text property takes one word, or text in double quotes. A yes/no property takes yes, no, true or false. Tags (`/tags`, `tag`) take one tag. Anything else isn't a value, and the piece isn't recognised. (phase 3)
- **[CMD-40]** A field written twice counts once: the rightmost counts and the others stay title text. Tags and multi-select options add up instead. (phase 3)
- **[CMD-41]** Keeping a part as text. Clicking a tinted part ([UI-68]), or pressing Backspace right after a part was recognised (the caret at its end, before anything else was typed), turns it back into title text for this entry, without deleting anything. It stays text while its words are unchanged. At the end of the text, a part kept as text stops the reading there like any other title word ([CMD-38]). (phase 3)
- **[CMD-42]** Typed fields win over the view's add rules ([CMD-10], [CMD-19], [DROP-12]): a rule for a field the text sets is skipped, and a rule never removes a typed tag; the view's other rules still apply. A task that then doesn't match the view is marked with its destination ([UI-42]). The toast names the title as usual ([CMD-30]). (phase 3)
- **[CMD-43]** Completion in the entry row. `/` at the start of a word opens a list of fields: Do date, Due date, Deadline, Tags, Inbox, Someday, then "Your properties" in Settings order, each with its kind on the right (date, tags, yes, select, duration, …); what's typed after the `/` narrows it by name or key. Choosing one replaces the typed `/…` with `/<name> `. For Tags and a select or multi-select property, a list of values follows: the options containing what's typed, or the tags ranked as the tag picker ranks them ([CMD-34], "Create #word" last). For a date field (Do date, Due date, Deadline, a date property), a list of dates follows: Today, Tomorrow, each day of the next five after tomorrow by its weekday, and Next week (the first day of next week, by the week-start setting, [DATA-27]), each with its date on the right, narrowed by what's typed; choosing one inserts words that read as that date (`tomorrow `, `sat `, `next week `), and any other date can still be typed (ADR 040). `#` at the start of a word opens the tag list too; choosing replaces the word with `#tag `. While a list is open it takes Enter and Tab (choose), `↑ ↓` (move) and `Esc` (close the list, keeping the entry); otherwise those keys do what [CMD-27] says. The list closes when the word ends or the caret leaves it. A list only inserts text: the result is the same as typing it. (phase 3)

## Pickers

- **[CMD-13]** The date, tag, property and move pickers are comboboxes that are fully operable by keyboard. (phase 2)
- **[CMD-34]** The tag picker (`#`, ADR 038). A space or a comma separates tags, and a leading `#` is ignored. With one word typed, the list shows the existing tags that contain it, best first: the tag spelt exactly so, then those starting with it, then the rest, alphabetically within each; "Create #word" comes last, and only when no tag is spelt exactly so. Enter picks the highlighted item, which is the first, so a prefix completes to an existing tag; `↓` reaches "Create". Picking a tag adds or removes it as [CMD-25] says. With several words typed (`work home`, `#work, #home`), the only item is "Add #work #home", naming what Enter adds: each word that is a tag as typed, otherwise the first existing tag it completes to, otherwise the word as a new tag; they are added to every selected task, never removed. A word that breaks [DATA-38] shows "A tag can’t contain “&”" instead, and Enter does nothing. A tag made before [DATA-38] that breaks it is listed with what's wrong ("contains a space"). The picker stays open for more until `Esc`. (phase 3)
- **[CMD-35]** "Show tag…" (in `⌘K`, ADR 038) opens a picker of every tag; choosing one does what clicking that tag does ([UI-66]). (phase 3)
- **[CMD-14]** The do-date picker accepts natural language (chrono-node), e.g. "tmrw", "next fri". (phase 2)
- **[CMD-21]** Typed dates are all-or-nothing. If any word of the input isn't part of the date, the picker shows no date rather than a guess ("first monday of nov" → no match, not this Monday). The only extra words allowed are a leading "on", "by", "at" or "due", and a time, which is dropped. "day after tomorrow" and "day before yesterday" work with or without "the". Input that points back in time ("last fri", "2 days ago") gives the past date; everything else gives the next matching date ("sep 1" → next 1 September). "next week" gives the first day of next week, by the week-start setting ([DATA-27]), as the filter's `next_week` does; "last week" gives the first day of last week. Other phrases ("next month", "in 3 days") keep their usual reading. (phase 3) (ADR 072)

## Undo and redo

- **[CMD-15]** Undo/redo is a command-level stack of inverse operations, kept locally and never synced. Undoing the creation of a task removes it for good: it never appears in the Trash or an export ([UI-63], [DATA-37]) (ADR 080).
- **[CMD-16]** One command is one undo step, however many rows it changes.
- **[CMD-17]** Redo re-applies the last undone command; running a new command clears the redo stack. Redoing a creation brings the task back as it was made (ADR 080).
