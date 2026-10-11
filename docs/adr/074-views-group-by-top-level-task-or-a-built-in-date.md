# 074. Views group by top-level task or a built-in date

- Status: accepted (by owner, 2026-10-01, in conversation, as Q11 of `docs/reviews/2026-10-01-decisions.md`)
- Date: 2026-10-11
- Amends: ADR 008 (the view model's grouping); adds [VIEW-18]

## Context

Core's view model accepted grouping by any field, and `viewProblems` only checked that the field existed. The app kept a grouping only when it was do date, due date or deadline (a literal list in the store), and the row builder had a half-path for other fields that headed every group "No value". No screen can make such a view, but the Phase 4 agent (`create_view`), an import or a newer app version could, and the app would show it wrongly without saying so (Q11, R-15, R-18).

## Decision

1. A view's grouping is none, top-level task, or one of the built-in date fields (`do_date`, `due_date`, `deadline`, from the field catalogue's `DATE_FIELDS`). Core's `GroupBy` type narrows to it.
2. `createViewTx` and `updateViewTx` reject anything else with "Views can be grouped by top-level task, do date, due date or deadline." That covers the agent's tools in Phase 4.
3. A stored view with any other grouping (sync from a newer version, an import) needs repair with that reason ([PROP-12], [PROP-18]); it is shown ungrouped meanwhile.
4. Core says how a view is grouped: `groupingOf(view)` (the grouping, or none when it isn't allowed) and `groupFieldOf(view)` (its date field, if any). The store's literal list and the row builder's non-date path go.
5. Grouping by a property is not designed yet; it gets its own ADR when wanted (a Board layout, ADR 008, would need it).

### What makes each rule true

- Decisions 1–4: `GroupBy`, `groupingOf`, `groupFieldOf` and the check in `viewProblems` in `packages/core/src/views.ts`; the store asks `groupFieldOf`/`groupingOf` (`apps/app/src/store.ts`); `packages/ui/src/logic/rows.ts` groups by the outline's group values only.
- Tests: [VIEW-18] in `packages/core/src/views.test.ts`: creating or updating a view grouped by `priority` or `title` fails with the message; a stored one (written directly, as sync would) needs repair with that reason and is grouped by nothing; the existing Upcoming and [FILT-14] tests are unchanged.

## Sync impact

None on stored data. A view synced from a newer version with another grouping needs repair rather than showing wrongly.

## Revisit if

Grouping by a property is wanted (its headings, their order, what dragging between groups does, multi-select tasks in several groups).
