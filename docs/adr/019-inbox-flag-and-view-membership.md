# 019. The Inbox is an explicit flag; Today includes due and deadline; tasks that stop matching linger with a countdown

- Status: accepted (by owner, 2026-09-27); partly superseded by ADR 020 (processing rules, Inbox and Anytime filters, per-task flag); decision 7 amended by ADR 021 (edits linger; the countdown pauses only while editing) and ADR 025 (5-second countdown); completed tasks' lingering amended by ADR 036 (completing is instant); its migration (decision 8) removed by ADR 037
- Date: 2026-09-27

## Context

Since OQ-13 the Inbox has been `open & no parent & no do & no tags & child_count = 0`. The last condition kept project roots out of the Inbox (ADR 007: a project is just a task with children), but it guesses "project" from the tree's shape. In daily use that guess is wrong: adding a subtask to a fresh Inbox item made it a "project", so it and its subtask vanished from the Inbox. The subtask was never shown anyway, because the filter requires `no parent`. Every Inbox item also showed in Anytime.

Separately:
- Today showed only `do <= today`, so a task due or with a deadline today, but with no do date, was missing.
- A new task created in a view it doesn't match silently vanished. So did a subtask (⇧N ignored the view's rules) and a task created in a view that can't take tasks.
- Completed tasks lingered, struck through, until the user left the view, with no path for other tasks that stop matching.

## Decision

1. **The Inbox is an explicit flag.** Tasks get a synced boolean field `inbox` (text syntax `inbox` / `!inbox`), set by the Inbox's add rules. The Inbox is `open & inbox`. Subtasks created there get the flag too, so they stay with their parent, nested. The owner chose a flag over a special `#inbox` tag: tags are the user's own categories, and a tag with special meaning would show as a chip, clutter the tag picker, break if renamed and interfere with tag filters.
2. **A task leaves the Inbox when it is processed.** That means:
   - it is dropped on, or moved with "Move to…" to, any view whose filter doesn't require `inbox`;
   - it is moved under a task that isn't flagged;
   - it is given a do date or a tag;
   - it is marked processed with a command.

   Processing clears the flag on the task and its subtree. Moving within the Inbox, among flagged tasks, doesn't. Completing keeps the flag, so a task reopened later returns to the Inbox.
3. **Tasks created without a view go to the Inbox.** That covers the agent's `create_task` (unless told otherwise), phone captures, and the palette with no view open. Imports restore exactly what the file holds.
4. **Anytime excludes the Inbox:** `open & no do & !#someday & !inbox`. Unprocessed captures no longer clutter it, and the two views don't overlap.
5. **Today is `open & (do <= today | due <= today | deadline <= today)`,** with an explicit drop rule `do → today`, since an `any` can't be inverted ([INV-14]).
6. **Creating a task always applies the view's rules.** ⇧N applies them like N, but never changes the parent. N in a view that can't take tasks creates the task in the Inbox instead, and says so.
7. **One lingering mechanism with a countdown.** A task that stops matching the view because of something done there stays in place, marked:
   - completed: struck through;
   - created with values that don't match: dimmed, with "→ <where it's going>".

   A ring empties over 10 seconds. The countdown pauses while the task is selected or being edited, stops if the task matches again, and ends for all tasks when the user leaves the view. When it ends, the task goes where it belongs. A new task that went elsewhere also gets a toast saying where. This replaces "linger until you leave the view" for completed tasks, so there is one mechanism, one component and one set of rules.
8. **Migration:** the first time the new version opens an account, it flags the open tasks that the old Inbox filter showed. A synced setting records that this was done, so it runs once per account, not once per device.

This supersedes the `child_count = 0` part of OQ-13 and the "confirmed" Inbox definition in docs/product.md (decision 5), and replaces the "pinned" proposal discussed before it.

## Consequences

- The data model gains one column, `task.inbox` (the schema is append-only, so this is allowed). The filter language gains the field `inbox`, and the inverter learns to set it.
- The Inbox no longer depends on tags or dates. A flagged task can have a due date or a deadline and then show in both the Inbox and Today, until it is processed.
- Processing is a rule that isn't written in any view's filter: placing a task in another view clears the flag. It's specified once ([VIEW-12]) and applied in the one drop/add path ([DROP-01]).
- The completed-task behaviour changes: a struck-through task now leaves 10 seconds after the user moves off it, not when they leave the view.
- Tests: the built-in view fixtures, the Inbox examples, UI-17, and new tests for the flag, processing, creation paths and the countdown.

## Revisit if

The owner finds the Inbox needs to catch tasks by rule rather than by flag, or the countdown feels wrong in daily use (length, or pausing while selected).
