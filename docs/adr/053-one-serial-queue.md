# 053. Input and commands run through one serial queue

- Status: accepted (by owner, 2026-10-02, in conversation); corrections of decisions 2 and 3 proposed (2026-10-02; until accepted, the code follows the corrections)
- Date: 2026-10-02

## Context

Work that reads or changes the list runs in order on one shared promise in the store, but it is queued six different ways (R-21 of `docs/reviews/2026-10-01-architecture-review.md`): `run`, `saveRowEdit`, `runKey`, `runOrThrow`, the entry row's functions, the quick filter and `runOnView`, each writing `queue = queue.then(…)` by hand. That has three faults:
- **One failure stops everything.** Every path but one chains on the previous job's promise, so a job that rejects makes every later job skip, for the rest of the session. A `when` predicate that throws inside `runKey` is enough.
- **A job that waits on the queue waits for itself.** One place works around it with a comment; it happened once (bug pattern D).
- **A write that never settles hangs the queue for good.** Evolu's `mutate` resolves through `onComplete`, and the store already notes that Evolu "doesn't always report completion".

And some state changes don't go through the queue at all: switching views (`selectView`, from the sidebar, the editor's "discard", the palette) and closing the quick filter. So a key pressed just after a view switch can act on the old view.

## Decision

1. **One `enqueue(job)`** in the app (`apps/app/src/runner.ts`, the "Running work in order" row of `docs/architecture.md`), returning the job's result. Nothing else chains on the queue.
2. **A failed job never stops the queue.** The queue chains on the settled previous job; a job that throws goes to `report()` (ADR 052), and the next one runs. A caller that needs the error (a form showing a field error) gets it from `enqueue`'s promise as well.
3. **A job runs its own follow-up work inline, explicitly.** A job is given an `inline` function and calls it for work that must happen inside it (a refresh, a nested command). Calling `enqueue` from inside a job would wait for itself, so that is refused with an error rather than deadlocking. **This departs from R-21**, which asked for a re-entrant queue (a nested `enqueue` runs inline): a "currently running" flag can't tell a nested call from a key pressed during an `await`, which must wait its turn, and the browser has no async context to tell them apart. Passing `inline` makes the nesting explicit.
   - **Correction (2026-10-02, proposed, found while building):** the refusal can't be built. It needs to know that a call comes from inside a job, which is the very thing the paragraph above says can't be told. Nor does `inline` add anything: inside a job, running something inline is calling it. So: **only the store's entry points (what the UI calls) enqueue; code inside a job calls the internal functions directly** (the split `selectView` and the command actions already have). A job that awaits a nested `enqueue` anyway waits for itself until the watchdog (decision 4) reports it and releases the queue; a unit test shows that case. So the protection is the rule (in `docs/architecture.md` §3, checked in review) plus, if it is broken, a 10-second freeze that the banner reports; nothing refuses the call.
   - **Also found while building (proposed):** decision 2's "a caller that needs the error gets it from `enqueue`'s promise as well" would leave an unhandled rejection at every caller that doesn't wait (most are clicks and keys), and a form would see its error twice. So `enqueue` resolves to `undefined` after reporting a failure, and a caller that needs the error (a form's field) catches it inside its own job. `post(job, name)` queues a job nobody waits for.
4. **A watchdog releases a job that hasn't settled after 10 seconds.** It is reported as a storage fault, with the [UI-73] banner of ADR 052 ("Something went wrong saving your data…"), since only storage can leave a job hanging that long, and the queue moves on. If the job settles later, its result is dropped.
5. **Everything that reads or changes list state goes through it:** commands (by key, menu, palette, button), the entry row, saving a row edit, view switches, and the quick filter. Each job pins what it acts on (task ids, view) when it is queued; reading the live selection later is R-22's fix and comes next.
6. **Bug pattern D becomes a rule:** `docs/architecture.md` §3 already names `enqueue()` as the one way; an ownership signature counts `queue = queue.then` / `.then(` on a shared queue outside `runner.ts`.

## Where this lives

- `apps/app/src/runner.ts`: `createRunner({ report, timeoutMs })` → `{ enqueue }`, with unit tests (a throwing job doesn't block the next one; a job that never settles, or awaits a nested `enqueue`, is released after the timeout and reported; order is kept).
- The store uses it for every entry point above; the workaround comment goes.
- The timeout is a named constant in `packages/ui/src/logic/timing.ts`.

## Sync impact

None directly. It orders this device's own writes; it doesn't change what is written.

## Consequences

- One bad command, or a hung write, can no longer freeze the app until restart.
- A key pressed during a view switch acts on the new view.
- R-22 (pinned targets), R-23 (one refresh path) and R-28 (undo bookkeeping) build on it.
- A write that takes longer than 10 s on a healthy database would be reported wrongly. Opening a view on 10,000 tasks takes ~82 ms, but an import hasn't been timed on Evolu (seeding through core costs ~21 ms a task, ADR 050). Before building: time an import of a real export on Evolu; if it comes near the limit, the import job gets its own. Measured 2026-10-02 (Node, Evolu): importing 2,000 tasks takes 0.6 s (import writes in batches of 500), so the import needs no limit of its own.

## Revisit if

A legitimate job (a large import) needs longer than the timeout: give that job its own, longer limit.
