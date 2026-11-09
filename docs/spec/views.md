---
areas: [VIEW, DROP]
phase: 1
---

# Views, drop rules and add rules

A view is filter + layout + display + drop rules (ADR 008). There is no project entity: a task with subtasks is just a task, and a branch (a task and everything under it) gets a sidebar link as a view `{ under: task.id }` (ADR 007).

## Views

- **[VIEW-01]** Built-in views are ordinary `view` rows with `is_builtin = true`, each defined only by the filter language. No view-specific behaviour exists in code.
- **[VIEW-02]** Built-in views are views like any other: they can be edited, unpinned and deleted, with Undo (ADR 032). "Reset view to default" is offered for a built-in view this version knows; one a later version added can't be reset here, and core refuses it as "made by a newer version". "Restore built-in views" (Settings → Views, and the command palette) brings back every deleted built-in view as the app first made it, pinned, and adds any built-in view this account never had (a later version's). The built-in views are written once, when this device creates a new account; opening an existing account, or restoring one on a new device, never writes them (ADR 083). A built-in view this version doesn't know (made by a newer one) is left as it is. (phase 3)
- **[VIEW-03]** "Reset to default" restores a built-in view's filter, display settings and drop rules to the seed definition below.
- **[VIEW-04]** Every view shows its filter (the filter summary pill); there are no hidden filters. On the phone the header has no pill (ADR 193): the filter is shown whole in *Edit view…*, and a view that needs repair says so in the header's date line ([UI-24]). The pill writes `&` as ` · ` and `<=`, `>=`, `!=` as `≤`, `≥`, `≠`, never inside quoted text, which it shows as written (ADR 119). (phase 2)
- **[VIEW-05]** "Pin as view" on any task creates a view with the filter `open & under:<task>` (only the open tasks of that branch, like the built-in views), named after the task and placed in the chosen sidebar group. A new group typed there is made first by *New sidebar group* ([DATA-44]), then the view is pinned into it: two changes, so Undo takes the view away and a second Undo the group (the owner, 2026-10-30, B-39). The filter is an ordinary one: removing `open` shows the done tasks too. Once the task is done or deleted, the view says so ([VIEW-17]). (phase 3)
- **[VIEW-06]** `layout_opts` is validated against the layout: `list` requires nothing. Each later layout brings its options' check with it ([VIEW-07]): `board` will require `column_prop`, `calendar` `date_field`.
- **[VIEW-11]** A view's sort orders the list: `manual` keeps sibling order (`order_key`); a field sort orders siblings in `context` mode and all matches in `flat` mode by the given fields, empty values last, ties by sibling order; a built-in date by its day, timed tasks first within it ([UI-101]). A field sort has the option "Sort subtasks too", on by default: when it's off, the sort orders only top-level tasks in `context` mode, and subtasks keep their manual order. A stored sort this version can't read (a kind it doesn't know, or fields that aren't a list of a field and a direction; synced from a newer version, imported) needs repair with the reason "Views are sorted by hand or by fields." ([PROP-12], [PROP-18]); it reads as manual everywhere it is used, so the view editor opens it sorted by hand and saving it repairs it, as [VIEW-18] does for a grouping (Q45, ADR 124). (phase 3)
- **[VIEW-19]** A view needs a name, not empty or only spaces: saving one, or an import ([EXP-09]), refuses it with "A view needs a name." (phase 3)
- **[VIEW-07]** In v1 only `layout = "list"` can be selected. Board and Calendar are shown disabled as "later" in the editor. (phase 3)

### Built-in views (seed definitions)

| View | Filter | Sort / group | Drop rules (inferred unless stated) |
|---|---|---|---|
| Inbox | `open & inbox & no do & no tags & !someday` | created ↓, top-level tasks only ("Sort subtasks too" off) | inferred: inbox → yes; clear do; clear tags; someday → no |
| Today | `open & (do <= today \| due <= today \| deadline <= today)` (overdue included, marked) | group by top-level task; manual | **explicit:** do → today (an `any` can't be inverted, [INV-14]) |
| Upcoming | `open & do > today` | do ↑; group by do date | **explicit:** do → tomorrow |
| Anytime | `open & no do & !someday` | group by top-level task; manual | inferred: clear do; someday → no |
| Someday | `open & someday` | group by top-level task; manual | inferred: someday → yes; **explicit:** clear do |
| Logbook | `done` | completed_at ↓ | **explicit:** status → done |
| All tasks | *(no filter: every task, completed included)* | group by top-level task; manual | **explicit:** inbox → yes (applies to new tasks, [DROP-12]) |

Every view's inferred rules also include status → open when its filter requires `open`.

- **[VIEW-08]** Each built-in view's seed filter, sort, grouping and drop rules match the table above.
- **[VIEW-09]** Each built-in view's filter, run against the fixture dataset, returns exactly the tasks the table's definition describes.
- **[VIEW-10]** In Today, overdue tasks (`do < today`) are included and marked as overdue. (phase 2)

### The Inbox and Someday (ADR 019, ADR 020)

The Inbox holds tasks you haven't dealt with yet; Someday holds parked ones. Both are ordinary inherited fields, `inbox` and `someday` ([DATA-28], [DATA-30], [DATA-31]): a subtask is in the Inbox or Someday when it or its nearest ancestor that says so is. The views are plain filters on those fields; nothing in code refers to them.

- **[VIEW-12]** A task leaves the Inbox only through its fields, as the Inbox's filter says: it gets a do date, a tag or Someday; its own `inbox` is set to no ("Mark processed", [CMD-18]); or it is moved into a branch that isn't in the Inbox ([TREE-15]). If the only thing that took it out is removed (its do date, its last tag), it is back in the Inbox. Dragging an Inbox task to Anytime doesn't file it: it already matches Anytime ([DROP-05]). (phase 3)
- **[VIEW-13]** A top-level task created outside any view is in the Inbox: the agent's `create_task` unless told otherwise ([AGENT-10]), captures from the phone, and the palette with no view open. A new subtask inherits from its parent. Import restores the fields exactly as the file holds them. (phase 3)
- **[VIEW-14]** "Mark processed" on a subtask sets that subtask's own `inbox` to no: its parent stays in the Inbox, and the subtask's own subtasks follow it by inheritance. Dropping a parent on the Inbox sets only the parent's own value, and every subtask that doesn't set its own follows. Giving an Inbox parent a do date or a tag takes only the parent out; its untouched subtasks stay, under it as a dimmed row (OQ-16). (phase 3)
- **[VIEW-15]** "All tasks" is the last built-in view (⌘7; there is no This week view, ADR 031) and shows every task, completed included, grouped by top-level task, without a count. (phase 3)
- **[VIEW-16]** "Unpin from sidebar" takes a view out of the sidebar without deleting it; "Pin to sidebar" puts it back in its place. Both are commands for the open view and can be undone; the view editor's "Pin to sidebar" switch does the same. This applies to built-in views too ([VIEW-02]). A view made in the app (New view, Save as view, Pin as view) starts in the sidebar: the new view's editor has its switch on, and the view is saved as the switch says; core needs every new view's choice, and the agent's are not pinned unless asked ([AGENT-13]). (phase 3)
- **[VIEW-17]** A view whose filter names one task with `under:` or `under_or_self:` (as "Pin as view" makes, [VIEW-05]) follows that task (ADR 044). When the task is done, the sidebar shows the view muted with a small ✓ ("“Plan trip” is done" in its tooltip), and opening it shows a notice above the list, "“Plan trip” is done.", with **Unpin from sidebar** and **Delete view**. When the task is in the Trash, the view is muted with a small trash icon, and the notice says "“Plan trip” is in the Trash." with **Restore**, **Unpin from sidebar** and **Delete view**; Restore is also the palette command "Restore task" ([TREE-16]). When the task was deleted forever ([TREE-17]), the view needs repair ([PROP-12]), and the notice says "The task this view showed was deleted forever." with **Delete view**. The view is never deleted or unpinned on its own: reopening or restoring the task makes it look as before. A view whose filter names several tasks with `under:` follows none of them. (phase 3)
- **[VIEW-18]** A view is grouped by nothing, by top-level task, or by one of the built-in dates: do date, due date or deadline (ADR 074). Creating or saving a view with any other grouping fails with "Views can be grouped by top-level task, do date, due date or deadline." A stored view with another grouping (synced from a newer version, imported) needs repair with that reason ([PROP-12], [PROP-18]); its grouping reads as none everywhere it is shown, so the view editor opens it ungrouped and saving it repairs it. Grouped by a date, the groups come in date order, the tasks with no value first under "No value", in context and flat mode alike. (phase 3)

## Drop and add rules

The same rules apply to (a) a task dropped onto a sidebar view, (b) a task created while that view is open, and (c) the keyboard "Move to…" command targeting a view.

A rule is `{ field, action, value }` with `action ∈ set | set_if_empty | add | remove | clear`. `value` may be relative (`end_of_week`, `{offsetDays: 3}`) and is resolved at drop time.

- **[DROP-01]** Drop, add-while-open and "Move to…" targeting a view all apply the same effective rules through one code path. A rule that completes tasks completes them as completing does: with open subtasks below, it asks first ([TREE-11]) and the answer drops them again with the choice; a rule that reopens them reopens, never asking (ADR 131).
- **[DROP-02]** Relative rule values are resolved at the moment of the drop, in the clock's zone: the device's own, or the home time zone for a replica with no device of its own ([DATA-42], phase 8).
- **[DROP-03]** Effective rules = the inverter's output ([filters.md](filters.md)), overridden or extended by the view's explicit `drop_rules`. The explicit rules are applied first and the inverter then infers what the filter still needs, so an explicit rule can settle a choice the inverter can't make: Today's `do → today` satisfies its `any`, and the inverter still adds status → open.
- **[DROP-04]** Explicit rules override inferred rules that touch the same field.
- **[DROP-05]** If the task already matches the view's filter, the drop, add or "Move to…" is a no-op: no rules (inferred or explicit) are applied, and the toast says "Already in <View>".
- **[DROP-06]** `set` sets the field; `set_if_empty` sets it only if currently empty (not offered for a yes/no field, which is never empty, ADR 071); `add` adds a value to a multi-value field; `remove` removes one; `clear` empties the field. A rule must fit its field: an action its type takes and a value the field can hold (ADR 076). A view with a rule that doesn't can't be created or saved, from the editor or anywhere else, and a stored one (synced from another version, imported) needs repair with the rule's problem ([PROP-12]).
- **[DROP-07]** A view that is uninvertible and has no explicit rules is not a drop target: it is faded during drag and hidden from "Move to…".
- **[DROP-08]** Editor validation: after applying the effective rules to a blank task and to each of a sample of up to 20 open tasks, the result must match the view's filter; otherwise the editor shows a blocking warning, and a save that writes the filter or the rules of a view whose rules fail it (rules written, the warning that blocks) is refused wherever it comes from, the editor's Save or the agent's `create_view` and `update_view` ([AGENT-13]); a save of the view's other fields isn't, nor is an import, which keeps a view as stored (D99). A sample task that the tree itself keeps out (the task a `under:` filter names, or one above it, can't move into its own branch) is left out of the check: that isn't a fault of the rules. The editor says "nothing can be inferred" only when no rule can be inferred; any other problem is shown as it is. Inferred rules read like the rest of the app: `parent_id` shows as "Parent" and its value as the task's title, and a value too long for its box ends in "…". Under "When a task is added or dropped here", the editor lists exactly what a new task added here gets, from the same plan creating a task uses (ADR 068, Q10): when the rules can't make a new task match, it lists no inferred rules, only the view's own rules and the problem. (phase 3)
- **[DROP-09]** Every applied drop shows a toast listing the changes, with Undo. Example: dropping a task with no do date onto Upcoming on Sun 27 Sep shows `do → Mon 28 Sep · Undo`. (phase 2)
- **[DROP-10]** Undo of a drop reverts all its changes as a single transaction.
- **[DROP-11]** A multi-select drop applies the rules to each task individually and is undone in one step. A dropped task whose ancestor is dropped with it keeps its place under that ancestor: only the topmost take a rule that sets the parent (ADR 081 decision 5, D94).
- **[DROP-12]** A task created in a view always gets the view's explicit add rules, even when the blank task already matches its filter (so a view that matches everything can still fill in new tasks). Drops onto a view the task already matches stay a no-op ([DROP-05]). (phase 3)

**Deviation (mock):** `docs/design/paper-drop-on-view.png` shows `do → Mon 28 Sep` for a drop onto This week on Sun 27 Sep. That contradicts the inversion rule for `within this_week` ([INV-09]) and the already-matches rule ([DROP-05]). The spec wins. See `docs/design/README.md`.
