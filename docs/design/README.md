# Design

The "Paper" mocks are **reference**. [`docs/spec/ui.md`](../spec/ui.md) is normative. Colors, fonts, radii and spacing live only in `packages/ui/tokens.css`.

Source: [todo-app-directions.pdf](todo-app-directions.pdf) ("Todo App Directions") pages 1–6 (the owner's design canvas, row A), extracted at 144 dpi.

| Mock | PNG | Reference HTML |
|---|---|---|
| Paper — Today (desktop) | [paper-today-desktop.png](paper-today-desktop.png) | [html](reference-html/paper-today-desktop.html) |
| Paper — Today (iPhone) | [paper-today-iphone.png](paper-today-iphone.png) | [html](reference-html/paper-today-iphone.html) |
| Paper — View builder | [paper-view-editor.png](paper-view-editor.png) | [html](reference-html/paper-view-editor.html) |
| Drop a task on a view | [paper-drop-on-view.png](paper-drop-on-view.png) | [html](reference-html/paper-drop-on-view.html) |
| Drag to re-nest | [paper-drag-renest.png](paper-drag-renest.png) | [html](reference-html/paper-drag-renest.html) |
| Paper — Properties | [paper-properties.png](paper-properties.png) | [html](reference-html/paper-properties.html) |

## Known deviations

1. **paper-drop-on-view:** the callout shows `do → Mon 28 Sep`. The task already matches This week, so the spec makes the drop a no-op with the toast "Already in This week" (OQ-01).
2. **paper-properties:** Status is listed as "open / done"; the data model also has `cancelled`. The mock is shorthand.
3. **paper-today-desktop, paper-today-iphone:** a completed subtask is shown (inline on desktop, behind "Show 1 completed" on the phone), and parents show "N of M". Views show only what their filter matches, so Today shows no completed subtasks; parents show the number of open subtasks at all levels instead (ADR 023, owner's decision).
4. **paper-view-editor:** "Show on each row" lists Deadline and Tags as checkboxes. Tags, due date and deadline chips are always shown ([UI-09]); `chip_props` holds only user properties, so only those are listed.
5. **paper-view-editor:** the mock has no controls for completed subtasks ([UI-16]) or a way to type a filter row's value; the editor adds a "Completed subtasks" select and uses text inputs for values. Built-in views have no "Pin to sidebar" toggle (they are always in the sidebar).
6. **Sidebar:** a settings gear sits next to the sync status, so Settings (also ⌘,) has a mouse path ([CMD-02]). No mock shows where Settings opens from.
7. **paper-today-desktop, paper-drag-renest:** "Todo app", "Home" and "Finances" are drawn as serif group headings. They are tasks, so they are shown as normal task rows, dimmed when they don't match the view ([UI-43], ADR 020, owner's decision). Only date groups keep headings. These dimmed rows are regular weight at 14px with a lighter checkbox and plain-text chips ([UI-43]).
8. **Date pickers:** no mock shows one. The pickers add a month calendar under the shortcuts ([UI-47], ADR 022), drawn from the Paper tokens: today in the accent colour, the current date filled, a typed date outlined.
9. **paper-today-desktop, paper-today-iphone:** the button is labelled "New to-do". The app says "task" everywhere, so the button reads "New task" (owner's decision, 2026-09-29). It stays a row at the end of the list on desktop; a floating button was tried and deferred.
10. **paper-today-desktop, paper-drag-renest, paper-drop-on-view, paper-view-editor:** the sidebar (and the drop example) show a built-in This week view. It was removed (ADR 031, owner's decision): Upcoming, grouped by day, covers it. Deviation 1 still describes that mock as drawn.
