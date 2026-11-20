# 053. Input and commands run through one serial queue

- Status: accepted (by owner, 2026-10-02, in conversation); decisions 2 and 3 corrected while building and accepted by the owner the same day (the original wording is in the notes under them); decision 5 amended by [055](055-pinned-targets.md); what follows a command inside its job amended by [057](057-one-change-signal-one-refresh.md); decision 5 amended by ADR 127 (screen switches and the reads behind them are list state, queued); decision 5 amended by [159](159-the-store-is-built-in-layers-and-starts-as-a-job.md) (start-up is the queue's first job); decisions 3 and 4 amended by [177](177-a-slow-job-holds-the-queue.md) (no watchdog: a slow job holds the next, and time is never a storage fault); decision 3 amended 2026-11-20 (B-160, `within`; accepted by owner's delegation, 2026-10-20, D174)
- Date: 2026-10-02

## Context

Work that reads or changes the list runs in order on one shared promise in the store, but it is queued six different ways (R-21 of `docs/reviews/2026-10-01-architecture-review.md`): `run`, `saveRowEdit`, `runKey`, `runOrThrow`, the entry row's functions, the quick filter and `runOnView`, each writing `queue = queue.then(…)` by hand. That has three faults:
- **One failure stops everything.** Every path but one chains on the previous job's promise, so a job that rejects makes every later job skip, for the rest of the session. A `when` predicate that throws inside `runKey` is enough.
- **A job that waits on the queue waits for itself.** One place works around it with a comment; it happened once (bug pattern D).
- **A write that never settles hangs the queue for good.** Evolu's `mutate` resolves through `onComplete`, and the store already notes that Evolu "doesn't always report completion".

And some state changes don't go through the queue at all: switching views (`selectView`, from the sidebar, the editor's "discard", the palette) and closing the quick filter. So a key pressed just after a view switch can act on the old view.

## Decision

1. **One `enqueue(job, name)`** in the app (`apps/app/src/runner.ts`, the "Running work in order" row of `docs/architecture.md`), returning the job's result, and **`post(job, name)`** for a caller that doesn't wait (a click, a timer). Nothing else chains on the queue.
2. **A failed job never stops the queue.** A job that throws is reported (a toast, ADR 052) and the next one runs. Its promise resolves to `undefined`, so a caller that doesn't wait leaves no unhandled rejection. A caller that needs the error (a form's field) takes it inside its own job: `commandJob` runs a command, its follow-up on success and an `always` step as one job, and gives the form its field error instead of a toast.
   - *Originally (2026-10-02):* "a caller that needs the error gets it from `enqueue`'s promise as well". Building showed that would leave an unhandled rejection at every click and key, and a form would see its error twice.
3. **Only the store's entry points (what the UI calls) enqueue; code inside a job calls the internal functions directly.** A nested `enqueue` can't be detected: a "currently running" flag can't tell a nested call from a key pressed during an `await`, which must wait its turn, and the browser has no async context to tell them apart. A job that awaits a nested `enqueue` anyway waits for itself until the watchdog (decision 4) reports it and releases the queue; a unit test shows that case. So the protection is the rule (`docs/architecture.md` §3, checked in review) plus, if it is broken, a 10-second freeze that the banner reports. **This departs from R-21**, which asked for a re-entrant queue.
   - *Originally (2026-10-02):* a job got an `inline` function, and a nested `enqueue` was "refused with an error". The refusal can't be built (it needs the detection above), and `inline` added nothing: inside a job, running something inline is calling it.
4. **A watchdog releases a job that hasn't settled after 10 seconds.** It is reported as a storage fault, with the [UI-73] banner of ADR 052 ("Something went wrong saving your data…"), since only storage can leave a job hanging that long, and the queue moves on. If the job settles later, its result is dropped.
5. **Everything that reads or changes list state goes through it:** commands (by key, menu, palette, button), the entry row, saving a row edit, view switches, and the quick filter. Each job pins what it acts on (task ids, view) when it is queued; reading the live selection later is R-22's fix and comes next.
6. **Bug pattern D becomes a rule:** `docs/architecture.md` §3 already names `enqueue()` as the one way; an ownership signature counts `queue = queue.then` / `.then(` on a shared queue outside `runner.ts`.

## Where this lives

- `apps/app/src/runner.ts`: `createRunner({ report, timeoutMs })` → `{ enqueue, post }`, and `commandJob`, with unit tests (a throwing job doesn't block the next one; a job that never settles, or awaits a nested `enqueue`, is released after the timeout and reported; order is kept; a command and its follow-up as one job).
- The store uses it for every entry point above; the workaround comment goes.
- The timeout is a named constant in `packages/ui/src/logic/timing.ts`.

## Sync impact

None directly. It orders this device's own writes; it doesn't change what is written.

## Consequences

- One bad command, or a hung write, can no longer freeze the app until restart.
- A key pressed during a view switch acts on the new view.
- R-22 (pinned targets), R-23 (one refresh path) and R-28 (undo bookkeeping) build on it.
- A write that takes longer than 10 s on a healthy database would be reported wrongly. Opening a view on 10,000 tasks takes ~82 ms, but an import hasn't been timed on Evolu (seeding through core costs ~21 ms a task, ADR 050). Before building: time an import of a real export on Evolu; if it comes near the limit, the import job gets its own. Measured 2026-10-02 (Node, Evolu): importing 2,000 tasks takes 0.6 s (import writes in batches of 500), so the import needs no limit of its own.

## Amended (2026-10-20, ADR 159)

Decision 5 covers start-up too: the store's start (the account's seeding and repairs, the browser's answer, the first refresh) is the queue's first job, queued once every module is built; its error goes to App.vue (`enqueueOrThrow`).

## Amended (2026-11-20, B-160): what a key typed ahead queues in its field runs in its turn

Accepted (by owner's delegation, 2026-10-20; D174). Decision 3's rule (code inside a job calls the internal functions, never `enqueue`) has one case it can't hold: a key typed ahead for a field that opened before its turn acts in that field at its turn ([CMD-28], B-95), by a DOM event, and the field's handlers are the UI's, which enqueue as they do for a key pressed there. Queued at the tail, that work went behind the keys pressed after it: an Enter's new task behind an Esc that had already closed the entry row, so the task was lost (B-160). The runner's **`within(dispatch)`**, called only by `type-ahead.ts` around the key it replays (a character's insertion, a press, ⌫'s editing), holds what is queued while the dispatch runs and runs it next, in order, in the current job's turn; a failure is reported as in its own turn (or the caller's, for `enqueueOrThrow`), a `post` held there is no part of the chain, and what was queued before a dispatch threw still runs. Decision 3's rule stands everywhere else. The dev build's per-job ceilings count held work under the key's job (`Key …`).

## Revisit if

A legitimate job (a large import) needs longer than the timeout: give that job its own, longer limit.
