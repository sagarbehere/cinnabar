---
areas: [VIEW, DROP]
phase: 1
---

# Views, drop rules and add rules

A view is filter + layout + display + drop rules (ADR 008). There is no Project entity: a project is a task with children, and its sidebar link is a view `{ under: task.id }` (ADR 007).

## Views

- **[VIEW-01]** Built-in views are ordinary `view` rows with `is_builtin = true`, each defined only by the filter language. No view-specific behaviour exists in code.
- **[VIEW-02]** Built-in views can be edited but not deleted.
- **[VIEW-03]** "Reset to default" restores a built-in view's filter, display settings and drop rules to the seed definition below.
- **[VIEW-04]** Every view shows its filter (the filter summary pill); there are no hidden filters. (phase 2)
- **[VIEW-05]** "Pin as view" on any task creates a view with filter `{ under: task.id }`, named after the task and placed in the chosen sidebar group. (phase 3)
- **[VIEW-06]** `layout_opts` is validated against the layout: `list` requires nothing; `board` requires `column_prop`; `calendar` requires `date_field`. Invalid combinations are rejected.
- **[VIEW-11]** A view's sort orders the list: `manual` keeps sibling order (`order_key`); a field sort orders siblings in `context` mode and all matches in `flat` mode by the given fields, empty values last, ties by sibling order. (phase 3)
- **[VIEW-07]** In v1 only `layout = "list"` can be selected. Board and Calendar are shown disabled as "later" in the editor. (phase 3)

### Built-in views (seed definitions)

| View | Filter | Sort / group | Drop rules (inferred unless stated) |
|---|---|---|---|
| Inbox | `open & inbox` | created ↓ | inferred: inbox → yes |
| Today | `open & (do <= today \| due <= today \| deadline <= today)` (overdue included, marked) | group by root; manual | **explicit:** do → today (an `any` can't be inverted, [INV-14]) |
| Upcoming | `open & do > today` | group by do date | **explicit:** do → tomorrow |
| This week | `open & do in this_week` | group by do date | inferred: do → today |
| Anytime | `open & no do & !#someday & !inbox` | group by root | inferred: clear do; remove #someday; inbox → no |
| Someday | `open & #someday` | group by root | inferred: add #someday; **explicit:** clear do |
| Logbook | `done \| cancelled` | completed_at ↓ | **explicit:** status → done |

Every view's inferred rules also include status → open when its filter requires `open`.

- **[VIEW-08]** Each built-in view's seed filter, sort, grouping and drop rules match the table above.
- **[VIEW-09]** Each built-in view's filter, run against the fixture dataset, returns exactly the tasks the table's definition describes.
- **[VIEW-10]** In Today, overdue tasks (`do < today`) are included and marked as overdue. (phase 2)

### The Inbox (ADR 019)

The Inbox holds tasks that haven't been processed yet. Membership is the synced flag `inbox` ([DATA-28]), not a guess from dates, tags or the tree's shape.

- **[VIEW-12]** A task is processed, and the flag is cleared on it and its whole subtree, when it is: dropped on, or moved with "Move to…" to, a view whose filter doesn't require `inbox`; moved under a task that isn't flagged; given a do date or a tag; or marked processed ([CMD-18]). Moving it among flagged tasks (re-nesting inside the Inbox, or to the top level) and completing it keep the flag. Processing is part of the same transaction as the drop or edit, so one Undo reverts both. (phase 3)
- **[VIEW-13]** A task created outside any view is flagged: the agent's `create_task` unless told otherwise ([AGENT-10]), captures from the phone, and the palette with no view open. Import restores the flag exactly as the file holds it. (phase 3)
- **[VIEW-14]** Processing a subtask on its own (for example dragging it onto Today) clears the flag on that subtask and its descendants only; its parent stays in the Inbox. (phase 3)

## Drop and add rules

The same rules apply to (a) a task dropped onto a sidebar view, (b) a task created while that view is open, and (c) the keyboard "Move to…" command targeting a view.

A rule is `{ field, action, value }` with `action ∈ set | set_if_empty | add | remove | clear`. `value` may be relative (`end_of_week`, `{offsetDays: 3}`) and is resolved at drop time.

- **[DROP-01]** Drop, add-while-open and "Move to…" targeting a view all apply the same effective rules through one code path.
- **[DROP-02]** Relative rule values are resolved at the moment of the drop, in the local timezone.
- **[DROP-03]** Effective rules = the inverter's output ([filters.md](filters.md)), overridden or extended by the view's explicit `drop_rules`. The explicit rules are applied first and the inverter then infers what the filter still needs, so an explicit rule can settle a choice the inverter can't make: Today's `do → today` satisfies its `any`, and the inverter still adds status → open.
- **[DROP-04]** Explicit rules override inferred rules that touch the same field.
- **[DROP-05]** If the task already matches the view's filter, the drop, add or "Move to…" is a no-op: no rules (inferred or explicit) are applied, and the toast says "Already in <View>". Processing ([VIEW-12]) still applies: a flagged task dropped on a view it already matches leaves the Inbox.
- **[DROP-06]** `set` sets the field; `set_if_empty` sets it only if currently empty; `add` adds a value to a multi-value field; `remove` removes one; `clear` empties the field.
- **[DROP-07]** A view that is uninvertible and has no explicit rules is not a drop target: it is faded during drag and hidden from "Move to…".
- **[DROP-08]** Editor validation: after applying the effective rules to a blank task and to each fixture task, the result must match the view's filter; otherwise the editor shows a blocking warning. (phase 3)
- **[DROP-09]** Every applied drop shows a toast listing the changes, with Undo. Example: dropping a task with no do date onto This week on Sun 27 Sep shows `do → Sun 27 Sep · Undo`. (phase 2)
- **[DROP-10]** Undo of a drop reverts all its changes as a single transaction.
- **[DROP-11]** A multi-select drop applies the rules to each task individually and is undone in one step.

**Deviation (mock):** `docs/design/paper-drop-on-view.png` shows `do → Mon 28 Sep` for a drop onto This week on Sun 27 Sep. That contradicts the inversion rule for `within this_week` ([INV-09]) and the already-matches rule ([DROP-05]). The spec wins. See `docs/design/README.md`.
