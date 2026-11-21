# 020. Inherited fields; the Inbox, Anytime and Someday as plain filters; an "All tasks" view

- Status: accepted (by owner, 2026-09-27); its migration removed by ADR 037; amended by ADR 031 (no This week view, so All tasks is ⌘7; linked 2026-10-15, R-33); amended by ADR 216 (a decision takes a task out of the Inbox for good)
- Date: 2026-09-27
- Supersedes: parts of ADR 019 (the "processing" rules, and the Inbox flag as a per-task value)

## Context

ADR 019 made the Inbox an explicit flag. In daily use, dropping a parent task on the Inbox flagged only that task: its subtasks stayed unflagged, so they kept showing in Anytime, under their parent drawn as a heading. Someday, the tag `#someday` on one task, already had the same problem: a Someday task's subtasks show in Anytime.

The first fixes were one-off rules: flag the subtree on the way in; clear it on the way out ("processing"); treat a do date or a tag as processing. The owner asked for a few simple rules instead, applying equally to every view, built-in or not, and for an app that is opinionated only where it has to be.

These cases all come from one mismatch: views decide membership task by task, while people think and act in branches (a task and everything under it).

## Decision

### Four rules, none of which refers to a particular view

1. **Each task's fields describe that task. Some fields are inherited:** a task that doesn't set one takes the value of its nearest ancestor that does, and it can override that by setting its own. The nearest value always wins, even a subtask deadline later than its parent's.
2. **Views filter on the value each task ends up with,** whether its own or inherited. Views remain named filters (VIEW-01), with no hidden behaviour.
3. **A drop or "Move to…" changes only the dragged task's own values,** as the view's filter and rules require ([DROP-01]). Subtasks follow through inheritance unless they set their own value.
4. **Everything shown is a task.** Ancestors shown for context, including the top-level task that starts a "by top-level task" group, are normal task rows, dimmed when they don't match. Only date groups have headings.

### Inherited fields

- **"Inherited by subtasks" is a setting on fields,** in Settings → Properties. It is offered for `inbox`, `someday`, the do date, the due date, the deadline and every user property. It is not offered for title, notes, status or tags: title and notes are the task itself, inherited status would conflict with completion, and inheriting tags would change what every tag means.
- **Defaults:** `inbox`, `someday`, due date and deadline are inherited. The do date and user properties are not; scheduling is per task.
- **Built-in fields stay locked only where the app depends on them:** their key, their type and deletion ([PROP-04]). Whether they are inherited is the user's choice. The choice is stored in the synced `setting` table (like week start), so every device and the agent read tasks the same way.
- **Overriding:** a yes/no field can be overridden with "no". A date can be overridden only with another date; a subtask can't cancel an inherited date.
- **`#someday` becomes the yes/no field `someday`,** for the same reasons the Inbox is a field and not a tag: a tag with special meaning would show as a chip, break if renamed and interfere with tag filters.

### Built-in filters

| View | Filter | Meaning |
|---|---|---|
| Inbox | `open & inbox & no do & no tags & !someday` | captured, and nothing decided about it yet |
| Anytime | `open & no do & !someday` | no date decided (Inbox tasks show here too) |
| Someday | `open & someday` (explicit rule: clear do) | parked |
| All tasks | *(no filter)* (explicit rule: inbox → yes) | everything, completed tasks included |
| Today, This week, Upcoming, Logbook | unchanged | |

- **A task leaves the Inbox through its fields:** it gets a do date, a tag or Someday, or its own `inbox` becomes no ("Mark processed", `E`), or it moves into a branch that isn't in the Inbox (below). If you remove the only thing that took it out (its date, its last tag), it returns to the Inbox, because nothing was decided about it after all.
- **Dragging to Anytime clears the do date** (and Someday). It doesn't file an Inbox task: the task already matches Anytime.
- **Dropping a dated or tagged task on the Inbox** clears its do date and its tags, because the Inbox requires both to be empty. The toast lists this, and Undo reverts it.
- **All tasks** is last among the built-in views (⌘8) and has no count. Every task, open or not, is always somewhere visible.
  - **Correction (2026-10-15, R-33):** ⌘7 since ADR 031 removed This week ([VIEW-15]).

### Other decisions

- **A new task always gets the view's explicit add rules,** even when the blank task already matches ([DROP-12]). This is how All tasks puts new tasks in the Inbox, and any user view can use the same thing.
- **Moving into another branch** ([TREE-15]): a task moved under a new parent drops its own values for inherited yes/no fields, so it takes the new branch's values. A task moved to the top level keeps what it had: its inherited yes/no values become its own. Dates and other values are never changed by a move (OQ-17). Reordering among the same siblings changes nothing.
- **New tasks outside a view:** a top-level task created outside any view is in the Inbox ([VIEW-13]); a new subtask inherits from its parent.
- **Rows show inherited values muted:** a subtask shows its parent's deadline as a muted chip, and the detail pane names the source ("Deadline: Sat 3 Oct, from CM-Todo development").
- **Wording:** the UI says task, subtask, parent and branch; "by project" becomes "by top-level task".
- **Removed from ADR 019:**
  - the hidden processing rules (drops on other views, tags or dates clearing the flag, subtree clearing);
  - the "does this view require the Inbox?" check;
  - Anytime's `!inbox`.

## Consequences

- **Data:**
  - `task.inbox` becomes three-state: unset (inherit), yes, no. A new `task.someday` works the same way.
  - `property_def` gains `inherited`.
  - The built-in fields' inheritance lives in the setting `inherited_fields`.
  - `tasks_v` computes each inherited field's effective value down the tree, as it computes `depth`, and exposes the own value as `<name>__own`. That suffix is reserved, like `__rank`.
  - A migration normalises the flags written under ADR 019, converts `#someday` to `someday`, and moves unedited built-in views to the new filters.
- **The inverter** sets or clears the dropped task's *own* value. `clear` on an inherited field makes it inherit again.
- **When a parent's due date or deadline arrives,** each of its open subtasks matches Today (`due <= today | deadline <= today`) and shows there.
- **Scheduling or tagging an Inbox parent takes only the parent out.** Its untouched subtasks stay in the Inbox, under it as a dimmed row (OQ-16, accepted).
- **Reparenting clears overrides:** a subtask individually parked in Someday takes its new branch's value when moved (OQ-16, accepted).

## Revisit if

Branch-wide values turn out to be wanted for tags too, a date needs an explicit "none" override, or an override needs to survive a move to a new parent.
