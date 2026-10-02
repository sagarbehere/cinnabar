# NNN. Title

- Status: proposed | accepted | superseded by NNN
- Date: YYYY-MM-DD
- Amends: ADR NNN (what) — only if it changes an earlier ADR; that ADR's status line links back

## Context

What forces are at play; what problem this decides.

## Decision

What we will do.

## Where this lives

The owners in `docs/architecture.md` this uses or changes, and any new rows for its map. Which layer each part belongs to (§2).

If it amends an earlier ADR or changes what a spec ID says: search the tests and the code for those IDs (`git grep -n '\[UI-17\]'`) and for what implemented the old behaviour, and say what happens to each (changed, retagged, deleted). A behaviour an ADR removes must not live on in code that a test keeps alive (R-42).

## Sync impact

What it writes, from which devices, and how concurrent writes merge (`docs/architecture.md` §4). "None" when it writes nothing synced.

## Consequences

What becomes easier or harder; follow-up work.

## Revisit if

The condition that would reopen this decision, or —.
