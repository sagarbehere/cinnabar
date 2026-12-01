# 245. The Logbook is flat

- Status: **accepted (by owner, 2026-12-01, in conversation)**: "Yes, go with that", after ADR 244's reviewed plan showed what drawing a parent above each run costs
- Date: 2026-12-01
- Amends: [VIEW-08] (the Logbook's seed)
- Relates to: ADR 244 (deferred), [FILT-14], [FILT-15], [VIEW-02]

## Context

In `context` mode a dimmed parent sorts by its own values ([VIEW-11]). In the Logbook (`completed_at ↓`) an open parent has no completion time, so it sorts after every completed task and carries a subtask completed a moment ago to the end; the owner found such a subtask only by reading the Logbook through (2026-12-01). ADR 244 fixes the class in every view sorted by fields (a parent drawn above each run of its matches), but its reviewed plan touches the cursor, selection, folds, held rows, the entry row and drag. The class bites hardest in the Logbook; elsewhere (Upcoming within a day, a person's own sorted views) it is mild.

## Decision

1. The Logbook is seeded `flat` ([FILT-15]): every completion in its place, newest first, a subtask with its "↳" hint naming its parent.
2. A Logbook made before this keeps its own setting: nothing writes it (§4 rule 4). Its owner sets *Hierarchy* to *Flat*, or *Reset view to default* ([VIEW-02]) does.
3. ADR 244 is deferred, its plan kept, until the class shows in another view in real use (B-240).

## Sync impact

None: a seed for new accounts and for a reset, written as any view's settings are.

## Consequences

- The Logbook no longer shows a parent above its completed subtasks; the "↳" hint and the detail pane's path name it.
- Views sorted by fields and drawn as a tree keep [VIEW-11]'s behaviour, with its flaw (B-240).

## Not chosen

- **ADR 244 now:** the general fix, at the cost of a task drawn several times in one list; deferred, not rejected.
- **A repair of existing Logbooks:** a setting the person may choose is not an invariant; a repair would overwrite a choice.
