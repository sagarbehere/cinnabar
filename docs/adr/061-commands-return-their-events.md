# 061. Commands return their events; one function in core words the toast (R-28 unit 2)

- Status: accepted (by owner, 2026-10-10, in conversation: the unit as planned in ADR 060; for where the wording lives, the cleaner option, core with the date formatter passed in)
- Date: 2026-10-10
- Amends: ADR 013 (a command's events are what `registry.run` returns, not a callback the caller passes)

## Context

Unit 2 of ADR 060's plan. Read in the code on 2026-10-10:

- **Events reach the app through a callback** the store puts in the command context (`notify`, `store.ts:438-461`). Each event sets the toast as it arrives, so the order of events decides the text: `undoable()` always emits, then `created` (with a note, [CMD-20]) or `drop` ([DROP-09]) overwrites that toast.
- **Module variables carry a command's results to the code after it**: `createdId` and `createdNote` (written by `notify`, read and cleared in `runNow`), and `submittedEntry` (written by the entry row's submit, read in `runNow`). A flag left set by one run is seen by the next: if a submitted title's command fails, `submittedEntry` stays set, and the next task created any other way isn't selected.
- **The drop toast's words** are built by `dropToastText` in ui's `logic/format.ts`, which also words the drag callout. `docs/architecture.md` §1 gives wording a spec ID defines to core ("next to its command"), and showing dates to ui's `format.ts` (`formatDayDate`). `dropToastText` already takes `titleOf` and `labelOf` from its caller.

## Decision

1. **`registry.run` returns the events the command emitted** (`CommandEvent[]`), in order. A command emits through `ctx.notify`, which the registry supplies for that run: commands receive a `RunContext` (the `CommandContext` plus a required `notify`); callers build a `CommandContext`, which has no `notify`.
2. **One function in core words the toast**: `toastFor(events, words)` in `packages/core/src/commands/toasts.ts` returns the toast (`{ message, undo }`) or none. It decides by kind, not by arrival: a drop's outcome, else a new task's note ([CMD-20]), else the undo label ([CMD-30]), else the export or import message ([EXP-01], [EXP-06]). That gives today's texts in every case (an event that overwrote another today is the one that wins here).
3. **The drop wording moves to core with it** (`dropChangesText`, the changes alone, used by `toastFor` and by the drag callout; Undo is the toast's action, not part of the text). Dates in it are shown by the caller's `formatDate` (ui's `formatDayDate`), as titles and option labels already come from `titleOf` and `labelOf`. Core words; ui shows dates; R-04 is untouched.
4. **The app acts on the returned events after the command**: the toast from `toastFor`, the download for `export`, the selection and the entry row for `created`. `createdId` and `createdNote` go. `submittedEntry` becomes an option of the run (`runNow(…, { entry })`, the entry row as it was when the title was submitted), so nothing outlives the run that set it.
5. `rowLeftAt` and `justShifted` stay: they are the click guard's state after a refresh ([CMD-33]), not a command's results (R-30 moves them with the store's split).

### What makes each rule true

- Rule 1: `Command.run` takes a `RunContext` whose `notify` is required, and `CommandContext` has none, so the type checker refuses a caller that passes one or a command that emits without it; `registry.run`'s return type is `Promise<CommandEvent[]>`, with a test.
- Rules 2–3: `toastFor` is the only caller of the toast wording in the app (the store has no `notify`); unit tests in core name [DROP-09], [CMD-20], [CMD-30], [EXP-06], including the cases where two events arrive together. `dropToastText` leaves ui (its test moves to core as `dropChangesText`'s); ui keeps `formatDayDate`.
- Rule 4: the variables are gone, so nothing can read them; the entry row's run passes `entry` as an option of that run, so it can't outlive it (a failed submit leaves nothing behind by construction). No test of the failed submit: it needs a command that fails from the entry row, which E2E can't cause without a new hook, and the store can't run in Vitest until R-30. The entry-row and new-task E2E tests cover the paths that remain.

## Where this lives

- `packages/core/src/commands/registry.ts` (`RunContext`, `run`), `packages/core/src/commands/toasts.ts` (new: `toastFor`, `dropChangesText`), `apps/app/src/store.ts` (`runNow` reads the events; `notify` goes).
- `docs/architecture.md` §1: the "Toasts" row (text from `toastFor`, built), the "Wording a spec ID defines" row, and the "Commands" row (events returned).
- Searched for [DROP-09], [CMD-20], [CMD-30], [EXP-01] and [EXP-06] in tests and code: their wording doesn't change; `dropToastText`'s tests move from `packages/ui/src/logic/format.test.ts` to core; the core command tests read the returned events instead of passing `notify`.

## Sync impact

None: no writes change.

## Consequences

- A command's results are values the caller holds, so the store's code after a command reads them, not shared variables (R-30's split gets easier).
- A new event kind needs a case in `toastFor`, in one place.
- The agent (Phase 4) can run commands and read what they did the same way.

## Revisit if

R-04 gives date display an owner below ui: then `formatDate` needn't be passed in.

**As built (2026-11-14, R-477):** it happened. R-469 moved the day text to filter (`formatDayDate`), and R-477 dropped the parameter: core shows a day itself as of its clock's today (`ToastWords.clock`, `PlanContext.clock`, `ctx.clock`), at all six entry points that took one (`ToastWords`, `repeatRow`, `skipHint`, `repeatPreview`, `destinationText`, `clickOutcome`); the app's `dayDateFor` is gone. Signature `injected-day-formatter` keeps it gone.
