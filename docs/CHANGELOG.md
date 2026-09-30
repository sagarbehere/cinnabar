# Changelog

All notable user-visible changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- A Trash. Deleted tasks go there instead of disappearing: open it from the trash icon at the bottom of the sidebar (a small number on it says how many things it holds) or ⌘K "Trash". Each deleted task is one row, with its subtasks ("Plan trip and 4 subtasks") and when it was deleted, newest first. Restore (`R`) puts it back where it was (or in the Inbox if its parent is gone too); Delete forever (`⌫`) removes it for good; both are also buttons on the row and in its right-click menu, and "Empty trash" clears it. All of them can be undone. Tasks you deleted before today are in it too, as "Deleted earlier".
- Help has its own screen, opened from the new ? icon at the bottom of the sidebar (or `?`), with a tab for each page: Filter syntax and Keyboard shortcuts. Settings now holds only settings.
- Built-in views can be unpinned and deleted like any other view (right-click menu, ⌘K, Settings → Views), with Undo. Deleting one deletes no tasks. "Restore built-in views" in Settings → Views (and ⌘K) brings back any you deleted, as they first were.
- Settings → Help (replacing Shortcuts) has two read-only pages. Filter syntax explains how filters are written, with examples (`priority = P1`, `deadline within next 7d`, `under:"…"`, …); the quick filter's "Syntax" link and ⌘K "Filter syntax" open it beside the list, so you can read it while you type. Keyboard shortcuts lists every key, grouped, including the entry row's; `?` opens it.
- Buttons, fields and other controls show their key in their tooltip: "Complete (X)", "Do date (D)", "Delete tasks (⌫)", "Today (⌘2)", "Save view (⌘⏎)", and so on.
- Quick filter: press `F` (or the list-filter button in the header) and type to narrow the open view. A filter such as `#calls` or `priority = P1` works as in view filters; plain words search task titles ("invoice"). A tinted bar under the header shows "3 of 11 tasks", "Save as view" (a new view with both filters) and ×. `↓` moves into the list; `Esc`, × or leaving the view clears it. It's never saved. While the text isn't a filter yet, hovering "Not a filter yet" says why, and "Syntax" next to it opens the filter syntax help beside the list.
- Settings → Views lists every view with its filter: yours first, by sidebar group and including ones not in the sidebar, each with an "In sidebar" switch, Edit and Delete; then the built-in views with Edit and Reset. Edit opens the view and its editor; the rest can be undone.
- Right-clicking a view in the sidebar opens it and shows a menu: Edit view…, Unpin from sidebar and Delete view for views you made; Edit view… and Reset view to default for built-in views. "Unpin from sidebar" keeps the view (find it with ⌘K); "Pin to sidebar" in the palette puts it back. Both can be undone.
- Double-clicking a task inside a selection of several opens the detail pane for all of them, keeping the selection (a single click still selects just that task).
- Views sorted by a field have a "Sort subtasks too" option (in the view editor, next to the sort). When it's off, the sort orders only top-level tasks and subtasks keep their own order. It's off for the Inbox, so captures are newest first but a task's subtasks read in the order you wrote them.
- With several tasks selected, the detail pane (Space, or "N selected" in the header) edits them together: When, Due, Deadline, Tags and properties show the shared value or "Mixed", and a new value applies to all. It also has Complete, Move to… and Delete for all of them.
- Right-clicking a task opens a small menu: New subtask, Move to…, Pin as view and Delete (each shows its key if it has one). With several tasks selected it offers Move to… and Delete for all of them.
- Keyboard: `⌫` (or Delete) deletes the selected tasks and their subtasks, with Undo in the toast ("Deleted “Plan trip” and 4 subtasks"). `⌘A` selects every task in the view, and `Esc` clears the selection once nothing else is open. With several tasks selected, the header says how many.
- Date pickers (do date, due date, deadline and date properties) have a month calendar. Click a day, or press Tab to move into the calendar and use the arrow keys, PageUp/PageDown (month) and Home/End (week), then Enter. A date you type shows in the calendar. Weeks start on the day set in Settings.

### Changed
- The view editor has two tabs, Builder and Text; the SQL tab is gone, because editing a view's SQL froze its dates (Upcoming's “after today” became a fixed date). Raw SQL now goes in the text as `sql:"…"`, beside ordinary conditions, and can use `:today`, `:tomorrow`, `:start_of_week` and the other date names, worked out each time the view is shown. “Show SQL” under the Text tab shows any filter as SQL, and Help → Filter syntax has a section on writing it. The line of explanation beside the tabs is gone.
- The number on a parent (its open subtasks, at all levels) now explains itself when the view shows fewer of them: hovering it says, for example, "12 open subtasks, at all levels · 10 in this view". The number itself is unchanged.
- "Edit view…" and "New view" in Settings → Views come back to Settings → Views when you save or cancel, instead of to the task list.
- Settings → Views is now a list and a panel, like Settings → Properties: the list shows the views by name ("not in sidebar" marks hidden ones), and the panel shows the selected view's filter, its "In sidebar" switch, "Edit view…", and Reset (built-in views) and Delete, which ask once more. ↑ ↓ move through the list.
- The tabs in Settings no longer jump sideways when you switch sections: the title always says "Settings" (it used to name the section, and its width moved the tabs), and the tabs sit on their own line under it.
- Settings → Properties lists your properties first and the built-in fields below them, like Settings → Views. Both now use the same two headings, "Yours" and "Built-in"; in Views, your sidebar groups are subheadings under "Yours".
- Settings → Data: the two imports have real "Choose file…" buttons instead of the browser's plain file fields, which didn't look or act like buttons.
- The do date is labelled "Do date" instead of "When" in the task details, the panel for several tasks and its date picker, like its tooltip, the "Set do date" command and `do` in filters.
- The ⌘K palette is tidier. With nothing typed it shows only commands, each one something you can run from there ("Jump to pinned view 1–9", the arrow-key commands and internal ones such as "Inherited by subtasks" are gone; their keys and settings still work). As you type, matching views and tasks appear below the commands; pinned views show their ⌘ number. Each section has its own room, so a long list of commands no longer pushes your tasks out of it.
- The quick filter's placeholder says any filter works: "Any filter (#calls, do <= today, priority >= P2, …) or words from a title".
- "Delete" is now called "Delete task" in the command palette and the right-click menu, next to "Delete view" and "Delete property".
- Clicking the filter pill in a view's header no longer opens the view editor; the pill just shows the filter. The view options button next to it (or `/`) opens the editor.
- "Pin as view" now makes a view of the task's open subtasks (`open & under:"<task>"`), like the built-in views, instead of all of them including done ones. Remove `open` from its filter to see the done ones too. Views you already pinned keep their filter.
- The "New to-do" button at the end of the list is now called "New task", like everywhere else in the app.
- After an import, the toast says what came in: "Imported 42 tasks, 9 views and 3 properties" into an empty account, or "Merged: 3 added, 2 updated, 40 already up to date" for a merge. It no longer counts the new account's own built-in views, replaced by the file's, as "updated".
- The app is now called **Cinnabar** (it was "CM Todo"): the app, its window and the export file (`cinnabar-export-<date>.json`). The app's identity changed too (bundle id `com.codemastery.cinnabar`, a new database), so it starts empty: export from the old app and import into Cinnabar once. Exports made before the rename still import.
- In the entry row, Enter now adds the task and finishes, so there is no empty row left to dismiss with Esc. To add several in a row, press ⇧Enter after each one (Tab / ⇧Tab still nest the next one), and Enter after the last. Once you've typed a title, a faint "⏎ done · ⇧⏎ add another" at the end of the row says so.
- The toast after creating a task names it: "New task “Buy milk” · Undo" (or "New subtask …"), like the toast after deleting one.
- Long task titles wrap onto more lines in the list instead of being cut off with "…". The checkbox and chips stay level with the first line; one-line rows look as before. In a narrow list (a small window with the detail pane open), each task's chips move to a line under its title, so titles are never squeezed.
- Creating tasks happens in the list, with no dialog: `N`, `⇧N`, `⌘N` or "New task" open an entry row where the task will go. Type a title and press Enter, and the next row opens right below it, so you can add several in a row; `Tab` makes the next one a subtask of the task above, `⇧Tab` moves it back out. `Esc` (or Enter on an empty row) finishes, and the selection stays where it was.
- `N` ("New task at this level") now adds a task at the same level as the selected one, under the same parent: right below it in a view ordered by hand, or where the view's sort puts it. `⌘N` adds a top-level task to the view, as `N` did before. A new subtask (`⇧N`) opens its collapsed parent.
- Tasks are either open or done; the unused "cancelled" state is gone. Any cancelled tasks (from older data or an import) become done, keeping when they were closed, and the Logbook's filter is simply `done`.
- A view shows only the tasks its filter matches. The "Show N completed" row under parents is gone, along with the "Completed subtasks" view option; a task you complete leaves after its countdown. To see completed tasks, use the Logbook or All tasks, or a view whose filter includes them (e.g. `open | completed >= today`).
- A parent's "N of M" chip is replaced by a plain number: how many tasks below it are still open, at every level. It's the same in every view; hover it for "N open subtasks, at all levels".
- The date under each view's title is followed by how many tasks the view has ("Monday, 28 September · 12 tasks").
- Muted parent rows are quieter: regular weight, slightly smaller, a lighter checkbox, and plain "4 of 23" text instead of a pill.
- Views set to "Flat list" show no parents at all; a subtask shows a small "↳" whose tooltip names its parent.
- A task you edit so that it no longer belongs in the view (e.g. an Inbox task given a do date) now stays in place for 5 seconds, dimmed, showing where it's going, instead of vanishing at once. Selecting a leaving task no longer pauses its countdown; only editing it does, so a task that is the only one in a view leaves too.
- Inherited fields (ADR 020): a subtask takes its parent's Inbox, Someday, due date and deadline unless it sets its own, so a branch moves together. Dropping a parent on the Inbox brings its subtasks along. Any property can be marked "Inherited by subtasks" in Settings → Properties, and the built-in fields' inheritance can be switched off there too. Inherited values show as muted chips, and the detail pane says where they come from.
- The Inbox is `open & inbox & no do & no tags & !someday`: giving a task a do date, a tag or Someday takes it out (and removing them brings it back); E files it. Anytime is simply "no do date" (it now includes Inbox tasks), and Someday is a field rather than the #someday tag (converted automatically).
- A new "All tasks" view (⌘8) shows every task, completed ones included.
- Top-level tasks that group a view are ordinary rows now, not headings: you can select, open, complete and drag them. The grouping is called "by top-level task".
- The Inbox is now an explicit list: tasks created there (and their subtasks) stay until you process them, by giving one a do date or a tag, filing it under a project, dragging it to another view, or pressing E ("Mark processed"). Adding a subtask no longer makes a task vanish from the Inbox. Tasks Hermes creates will land in the Inbox by default.
- Anytime no longer shows unprocessed Inbox tasks.
- Today also shows tasks due today or with a deadline today (or earlier).
- A task you complete, or a new task that belongs in another view, stays in place for 5 seconds after you move off it, with a countdown ring, and then leaves. A new task shows where it's going (e.g. "→ Upcoming · Tue 29 Sep").
- New subtasks follow the view's rules too (a subtask created in Today gets today's date). A new task in a view that can't hold tasks goes to the Inbox, with a note.
- Existing data is migrated once: the tasks the old Inbox showed are marked as in the Inbox.

### Removed
- The built-in This week view: Upcoming, grouped by day, covers it (with Today for today and earlier). An existing This week becomes an ordinary view of yours, which you can keep or delete; no task changes. The views after it move up one ⌘ number: Anytime ⌘4, Someday ⌘5, Logbook ⌘6, All tasks ⌘7. You can still make a view of your own with `open & do in this_week`.

### Fixed
- In the view editor of a view made with "Pin as view", the drop rule showed the task's internal id, which ran out of its box, and the editor wrongly said "nothing can be inferred". It now reads "Parent · set to · <task title>", a long title ends in "…", and the pinned task itself (which can't be moved into its own branch) no longer counts as a problem with the rules.
- Importing into a new, empty account kept the new account's own built-in views instead of the ones in the file, so edits to them (a renamed view, a changed sort) were lost. The file's versions now win.
- Importing an export gave every task the import time as its creation time (so the Inbox, sorted newest first, lost its order). Tasks now keep when they were created, also when imported from an export made before this fix.
- Clicking a task inside a selection and then quickly ⇧-clicking another selected the range for a moment, then dropped back to the one task. The range now counts from the clicked task and stays.
- Typing Enter, Tab and the next title quickly in the entry row sometimes made a top-level task instead of a subtask.
- After the first edit that took a task out of a view, the next ones (e.g. a second do date change) made the task vanish at once and closed its detail pane, instead of showing the countdown. Every such edit now lingers.
- A task whose date you clear in Upcoming or This week now stays under its day heading while it counts down, instead of jumping to a "No value" group.
- A saved view that refers to a deleted property (marked "needs repair" in the sidebar) froze the task list: new tasks, completions and other changes stopped showing, with an "Unknown field" message. Such a view is now simply skipped (no count, not a drop target), and opening it shows an empty list.
- Dark mode: the highlight of selected tasks is a little brighter, so a selection stands out against the background (text on it stays at least 4.5:1).
- Selecting several tasks looks like one selection of separate tasks: each selected row has its own highlight, 2px apart from the next, with only slightly rounded corners where they meet, titles in the list no longer get text-highlighted by shift-clicks or drags (so nothing is left highlighted after Esc), and the keyboard cursor's outline only shows while you use the keyboard.
- View editor: custom properties appear in the filter and sort field lists by their name (they showed their key); the "Sort" label lines up with the first sort, and a focused dropdown's ring no longer runs into the button next to it.
- A task added at the top of a list of subtasks (`⇧N` on a parent that already has some) was drawn at the bottom, even though it was stored first. The list now draws tasks in the stored order.
- Creating subtasks no longer makes rows jump: the entry row sits where the new task will appear. A new subtask (`⇧N`) opens directly below its parent and the ones you add keep the order you typed; in a view sorted newest first, the row stays at the top and each new task appears right under it.
- Text you were typing could be replaced by the saved text when the app refreshed (e.g. after a save, or a change from another device): the detail pane's title and notes, property fields, property names and option labels in Settings. A pending "Delete property" confirmation could also vanish.
- Pressing Esc while renaming a task inline could save the new name instead of cancelling.
- "Move up/down among siblings" (⌥↑/⌥↓) with nothing selected showed an error; it now needs exactly one selected task.
- With several tasks selected, choosing a tag (or a multi-select option) replaced each task's whole list; it now adds it to all, or removes it from all when every one has it.
- Completing a selection that mixed open and done tasks reopened the done ones; it now completes the open ones.
- Closing a picker with Esc could also close the detail pane behind it, and after clicking an item in a multi-select picker Esc did nothing.
- In a picker (Move to…, dates, tags, the palette), pressing Enter right after typing sometimes did nothing or picked an old match, because the top item wasn't highlighted yet. Enter now always picks the top match.
- This week and Upcoming now show a task's parent, muted, above its subtasks in each day. Grouping by date used to switch the view to a flat list silently, whatever its Hierarchy setting said; the setting is now respected.
- In a narrow window, the filter pill no longer overlaps the date under a view's title: it moves to its own line and is shortened with an ellipsis.
- When the selected task leaves the list (its countdown ends, it's moved to another view or deleted), the detail pane closes and the next row is selected, so ↑/↓ carry on from where you were. Before, the pane kept showing the task and ↓ jumped to the top of the list.
- Typed dates no longer guess from part of what you typed: "first monday of nov" shows no match instead of this Monday. "day after tomorrow" works without "the", and "last fri" means the Friday just gone instead of the coming one.
- Reopening a task you just completed (clicking its checkbox again, or Undo) now removes the strikethrough straight away, instead of only after leaving the view.

### Added
- The macOS app (Tauri): sidebar with the built-in views (Inbox, Today, Upcoming, This week, Anytime, Someday, Logbook) and counts, the task list grouped by project with nesting, chips (progress, tags, priority, estimate, due, deadline, overdue) and "Show N completed", and a detail pane for notes, dates, tags and properties.
- Keyboard-first operation: every action is a command in the ⌘K palette, with the default shortcuts (N, ⇧N, X, Tab/⇧Tab, D, ⇧D, ⇧L, #, P, ., M, /, ⌘1–9, ⌘Z/⇧⌘Z, ?), keyboard pickers and natural-language dates ("tmrw", "next fri").
- Undo for every change, with a toast.
- Light and dark themes following the system.
- Data is stored locally on the device (sync arrives in Phase 4).
- View editor: build a filter row by row, as text, or as SQL; choose grouping, sort, hierarchy, row chips and how completed subtasks show; see which changes a dropped task gets, with a check that they work, and a live preview. Open it from the filter pill, the view options button, / or "New view".
- Settings (⌘, or the gear in the sidebar): week start and theme; create, rename, retype and delete properties; export all data as JSON and import it back; the shortcut list.
- "Pin as view" turns a project into a sidebar view, in a group you pick or create.
- Drag and drop: drag a task to re-nest it (a drop line and the new parent show where it lands; move left or right to change depth), or onto a sidebar view to make it match that view, with a callout listing the changes. Views that can't take the task fade. Esc cancels; Undo reverts.
- Repository bootstrap: docs tree, ADRs, tooling.
