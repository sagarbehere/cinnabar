# 024. Tasks are open or done; no cancelled status

- Status: accepted (by owner, 2026-09-28); its conversion of `cancelled` removed by ADR 037
- Date: 2026-09-28

## Context

The data model defined three statuses: `open`, `done` and `cancelled` ([DATA-06]). The app never offered a way to cancel a task: no command, key or detail-pane control. `cancelled` only reached the data through fixtures and imports, yet it was carried by the filter language, validation, the Logbook's filter, the checkbox's styles and the counts. When asked whether to make it usable or drop it, the owner found the distinction between "did it" and "won't do it" not useful enough to keep.

## Decision

- A task is `open` or `done`. The filter language, validation and the built-in views know only these two.
- Existing `cancelled` tasks become `done`, keeping their completion time, whenever the app loads or refreshes its data. This covers old data, imports, and changes synced from a device on an older version ([DATA-33]).
- The Logbook's filter changes from `done | cancelled` to `done` unless the user edited it (once per account).

## Consequences

- The synced schema is append-only, so `status` stays a text column; old rows are converted rather than the type narrowed.
- A user view whose filter mentions `cancelled` keeps working (that part matches nothing) and is flagged by the view editor the next time it is edited.
- One less state for the agent API (Phase 4) to handle.

## Revisit if

The owner wants to record abandoned tasks differently from completed ones (a tag or property would do that without a third status).
