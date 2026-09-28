# 028. Tasks keep their own creation time, so an import restores it

- Status: accepted
- Date: 2026-09-28

## Context

A task's `created_at` (the "Created" line in the detail pane, the `created` filter field, and the Inbox's newest-first sort) was Evolu's system column `createdAt`. Evolu sets that column itself when a row is first written and offers no way to set it. So an import ([EXP-02]) gave every task the import time as its creation time, and the Inbox's order became arbitrary. This mattered once the owner decided to move to a new bundle id and database (ADR 029): the move is an export and an import, and it would have erased when every task was made.

## Decision

- `task` gets an appended synced column **`created_at`** ([DATA-35], allowed by [DATA-23]). Creating a task sets it to the current time, like `created_by`.
- `tasks_v.created_at` is the task's own `created_at`, falling back to `createdAt` for tasks made before the column existed. No backfill: the fallback covers them.
- Import writes `created_at` from the file. For a file made before this change, which has no `created_at`, it takes the row's exported `createdAt` instead, so older exports restore creation times too.
- Only tasks get the column: no other table's creation time is shown or used. `updated_at` is still Evolu's `updatedAt`, so after an import it reads as the import time; nothing sorts on it by default.

## Consequences

- Import restores what the user sees of a task's history, apart from "last updated".
- A task has two creation stamps; the spec'd one is `created_at`, and `createdAt` is Evolu's bookkeeping.
- An older app version syncing with a newer one ignores the column and still shows `createdAt`; only imported tasks would differ, by their import time.

## Revisit if

"Last updated" turns out to matter after imports (it would need the same treatment).
