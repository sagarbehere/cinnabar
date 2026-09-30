# 021. Edited tasks linger too; the countdown pauses only while editing

- Status: accepted (by owner, 2026-09-28); its countdown length amended by ADR 025 (5 seconds); amended by ADR 036 (the countdown is only for created and edited tasks)
- Date: 2026-09-28
- Amends: ADR 019 decision 7.

## Context

ADR 019 (decision 7) introduced one lingering mechanism, but only two things started it: completing a task, and creating one that doesn't match the view. A task edited so that it no longer matches (e.g. an Inbox task given a do date) vanished at once, so the user couldn't see where it went or catch a wrong date before it left.

The countdown also paused while the task was selected. After an edit the task usually stays selected, and when it is the only task in the view nothing else can be selected, so it never left until the user switched views.

## Decision

1. **Edits linger.** An existing task that stops matching the view because of a command run in that view (a field, tag, do date, Someday, E, re-nesting or moving under another task) stays in place, dimmed, with "→ <destination>" as for a new task ([UI-42]), and leaves when its countdown ends, with no toast. Subtasks that stop matching as a result are marked too, so the branch leaves together.
2. **Explicit moves and deletions don't linger.** Dropping a task on a sidebar view or "Move to…" a view already says where the task went (a toast with Undo), and a deleted task is gone. Changes that arrive by sync are not "done in the view" and never linger.
3. **The countdown pauses only while the task is being edited:** its title is being renamed, or it is selected while a picker is open or a text field has focus. Selection alone no longer pauses it.

This amends ADR 019 decision 7.

## Consequences

- One rule for every way a task leaves a view through something done there.
- A task selected after an edit leaves 10 seconds later; to keep it, undo or fix the edit while the countdown runs.
- The app, not core, decides what lingers: it compares the view's matches before and after each command.

## Revisit if

Lingering after edits feels slow when processing a long Inbox.
