# 157. One write per value in a step, enforced by `Tx`

- Status: **accepted (by owner, 2026-10-20, in conversation)**: Q68 of `docs/reviews/2026-10-20-decisions.md`, option (a); decision 2's provisional re-plan by the owner, 2026-10-20, in conversation, when building it found the second composition, then narrowed to forward only after its review
- Date: 2026-10-20
- Amends: ADR 081 decision 3 (`Tx.written`); ADR 084 decision 1 (a value changed and changed back in one step)

## Context

R-126 lost a multi-select option on [AGENT-16]'s path: one step wrote the same value twice, the second time planned from a read that didn't see the first. The fix (91f175e5) made a list's delta one change, written once, and `tx.ts`'s header states the rule: reads in a step see the stored rows as the step began, and an operation decides each value once and writes it once. Nothing enforced it, and the agent (Phase 6) will compose operations from outside input. `Tx` already holds each step's writes per row (`pending`) and compares every new value with them (`changed`), so it sees a second, different write the moment it is made. Working the question out found one more unplanned double write: `writeInForm` cleared a task's `task_prop.value` (through `writeOptionRows`) and then wrote the converted value to the same row.

## Decision

1. **`Tx` refuses a second write to one column of one row, in one step, with a different value**, in every build (the app, the agent's replica, tests). It throws a programming error, not a `CoreError`: nothing the person can do differently; the command fails as any fault does ("Couldn't finish …"), and nothing is written. The same value written again is no write (as before). `updated_by` is exempt: it is bookkeeping, written along with each change.
2. **A planned re-write is declared**: `tx.update(table, id, values, { replan: true })`. Its one user is `rekeyTwins`, which re-keys twin siblings in a block move (ADR 081 decision 3). A re-plan is provisional forward only: a later write may replace it (a twin the block places after the re-key: `[x, w]` dropped between twins `v` and `w`, where placing `x` re-keys `w` and `w`'s own move then places it, planned from `siblingsOf`' overlay), and the write that replaces it is firm again. A re-plan replaces no earlier, firm write: a task the block placed carries a key with its own id's suffix, so it isn't a twin when `rekeyTwins` runs (the review of the first build, F3; narrowed by the owner, 2026-10-20, in conversation).
3. **`writeInForm` writes `task_prop` once**: clearing a value's option rows no longer clears the value it is about to write.

4. *Amended by ADR 200 decision 26 (2026-11-10, unit 6, [DATA-58]):* completions are written once, at the step's end, by the one writer of completions, which sees the whole step; an operation records a completion (`tx.complete`) instead of writing it. A step that wrote a task's `status` or `completed_at` itself before the writer runs is refused with a `CoreError` naming the task (ADR 200, E-13), not decision 1's programming error: the writer, not the operation, decides those columns, and a second decision of them is refused before anything is written.

## Where this lives

`packages/core/src/tx.ts` (`write`, the `replan` option, the header); `packages/core/src/ordering.ts` (`rekeyTwins`); `packages/core/src/task-options.ts`, `packages/core/src/operations/properties.ts` (`writeInForm`).

## Sync impact

None on what is stored: it refuses only steps that would have lost one of their own writes.

## Consequences

A command whose step tripped the check fails visibly where before it could silently lose a write. The full suite runs with the check on before it lands; each trip is named in the unit's commit: the type change and its repair (`writeInForm`, fixed), three `Tx` tests that wrote a column twice on purpose (rewritten), and the block move through twins found while building it (decision 2). R-171's shape (a write that never happens because its read missed an earlier write) isn't a double write: it has its own guard.

## Revisit if

A legitimate composition needs a second re-plan: name it here.
