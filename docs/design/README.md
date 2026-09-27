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
3. **paper-today-desktop:** a completed subtask is shown inline. The spec puts completed subtasks behind "Show N completed", collapsed by default (OQ-02); the mock represents the expanded state.
