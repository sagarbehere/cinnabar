# 060. Undo bookkeeping (R-28): the plan, and the toast's Undo follows the undo history

- Status: accepted (by owner, 2026-10-10, in conversation: the four units and their order, no write counter, the ADR 056 note; the toast rules are Q9 and the decisions file's rule for R-28) Amended by [ADR 101](101-one-command-per-control.md): the toast's Undo check moves into `edit.undo` (`{ version }`).
- Date: 2026-10-10
- Amends: ADR 056 decision 4 (a note: it ruled out batching the seed's writes, not the bulk capture of originals that import needs)

## Context

R-28 of `docs/reviews/2026-10-01-architecture-review.md`. The code was surveyed on 2026-10-02 (`store.ts` 1744 lines):

- **The stale Undo, a confirmed bug.** The toast's button always runs `edit.undo` (`App.vue:432`). `edit.undo` and `edit.redo` emit nothing and leave the toast up. Press ⌘Z within 6 s, then the old toast's Undo: it undoes the action before the one it names. Nothing records which action a toast is for. The undo stack counts every push, undo and redo (`UndoStack.version`).
- **The toast's lifetime** is `6000` inline in `toast()` (`store.ts:432`), in no spec. `Toast.vue` has no hover or focus handling, and its live region is mounted with each toast (`v-if`), so a screen reader may miss it (bug 7 of the decisions file).
- **Events layered into one toast**, and five module variables (`createdId`, `createdNote`, `submittedEntry`, …) shared between `notify` and `runNow`.
- **Behaviour keyed to lists of command ids** (`STAYS_ON_SCREEN`, `TRASH_KEYS`, `lingersAfterEdit`, the picker maps).
- **Import outside a `Tx`**, so outside the undo stack (Q17).
- The review's "did data change?" by command id is gone: ADR 057's `onChange` counter answers it.

Q9 of `docs/reviews/2026-10-01-decisions.md` settled the toast's lifetime and hold, and said R-28's rule ("Undo is offered only while `undo.version` is unchanged") must land with it.

## Decision

**The plan** (the owner, 2026-10-10):

1. **R-28 is done in four units, in this order:** (1) the toast (this ADR); (2) one toast per command, from the events the command returns (`registry.run` returns them; one function in core picks the text; the shared variables go); (3) import as one undoable step (Q17, [EXP-07]; the rules for undone creations wait for R-52); (4) command metadata instead of id lists, amending ADR 013, written as a proposed ADR for the owner first.
2. **No write counter.** The review proposed a "changed" flag counted in every write; ADR 057's `onChange` is the one signal that data changed, so there is no second one.
3. **ADR 056 decision 4** ("no change to `Tx`") was about batching the seed's writes. Unit 3 adds a bulk way to record the originals of rows import has already read (Q17); that is a different change, and ADR 056 gets a note saying so.

**The toast** (unit 1, [UI-72]):

4. **A toast with Undo records the undo history's version** (`UndoStack.version`) when it is shown. Every command's event comes after its undo step is recorded, so the version is the one its Undo would revert.
5. **The toast goes as soon as the history moves on**: after any command, if the version is no longer the toast's (an undo or redo, by ⌘Z, the menu or the palette, or another recorded command), the toast is removed.
6. **Its Undo is a job that checks at its turn**: the click hides the toast and posts a job holding the toast's version; the job undoes only if the version is still that one. A ⌘Z queued before the click then makes the click do nothing, instead of undoing the step before.
7. **Lifetime (Q9):** 6 s (`TOAST_MS` in `packages/ui/src/logic/timing.ts`); on the phone 3 s (2 s since ADR 192) (`TOAST_PHONE_MS`; amended, accepted (by owner, 2026-10-31, in conversation): a phone's toast is large, and the desktop's 6 s kept it in the way, the iPhone check's T1). While the pointer is over it or keyboard focus is inside it, it stays; when both have left, it stays another 6 s (on the phone 3 s, 2 s since ADR 192) from then. A new toast replaces the current one. ⌘Z undoes whether or not a toast is showing.
8. **The live region is always present**; only its text changes (bug 7).

### What makes each rule true

- Rules 4–7: the toast's state is one pure module, `packages/ui/src/logic/toast.ts` (`createToasts({ timers, version, changed })`: `show`, `hold`, `historyMoved`, `dismiss`), unit-tested with fake timers. `version` reads the undo history, so `show(message, 'Undo')` stamps it and no caller can pass a wrong one. The store has no toast timer of its own and no wrapper: it calls `toasts.show`; `runNow` calls `historyMoved()` after every command; the button runs `undoFromToast()`, which posts the checking job. The literal `6000` is gone (the `timer-literal` signature counts any other). The E2E test of a click queued behind a ⌘Z fails if the job doesn't check (checked by removing the check).
- Rule 8: `Toast.vue`'s root is the `role="status"` region, mounted always (`App.vue` no longer has `v-if` on it); the pill inside it appears with a message. An E2E test checks that the region is there with no toast.

## Where this lives

- `packages/ui/src/logic/toast.ts` (new) and `timing.ts` (`TOAST_MS`): the "Toasts" row of `docs/architecture.md` §1 (its R-14/Q9 part becomes "exists").
- `packages/ui/src/components/Toast.vue`: reports pointer and focus entering and leaving; nothing else.
- `apps/app/src/store.ts` (`toasts`, `runNow`, `undoFromToast`), `App.vue`; `tests/e2e/toast.spec.ts`, and `queueIdle()` in `tests/e2e/support/queue.ts`.
- Spec: [UI-72] in `docs/spec/ui.md` (numbered in the decisions file). Searched for [CMD-15]–[CMD-17], [CMD-20], [CMD-30], [DROP-09] and [TREE-14], which mention toasts or undo: none says how long a toast stays or what its Undo targets, so none changes.

## Sync impact

None: the undo stack is local ([CMD-15]); the toast reads it.

## Consequences

- The stale Undo can't happen: a toast never outlives the history state its Undo was for.
- A toast lives longer while used, so rule 5 matters more; they land together, as Q9 asked.
- Units 2–4 follow, each with its own commit and review; unit 4's ADR is proposed first.

## Revisit if

Undo becomes conditional under sync (Q30, R-52) and an undo can partly apply: the toast for a partial undo is R-52's.
