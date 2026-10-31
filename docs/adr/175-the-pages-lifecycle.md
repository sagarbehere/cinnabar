# 175. The page's lifecycle: what is typed survives the app being hidden or closed

- Status: accepted (by owner, 2026-10-22, in conversation: Q107 option 1 of `docs/reviews/2026-10-22-phase-5-decisions.md`, with R-211's parts that need no choice); the details below the choice (the events, what is kept and where, when it is dropped) accepted (by owner's delegation, 2026-10-20), D38; decision 4 amended by ADR 177 (there is no watchdog left to count time)
- Date: 2026-10-22

## Context

iOS suspends an installed web app as soon as it is hidden, without a blur, and may end it later without another event (R-211). Today a field's draft saves on blur (`packages/ui/src/logic/draft.ts`), and the entry row's text, the quick-add sheet's and an open row edit live only in memory, so a task typed and then left by switching apps can be lost. The queue's watchdog counts wall time, so a page frozen for minutes would look like a storage fault on return; the day may have changed, and the sync connection has likely closed.

## Decision

1. **One owner of the page's lifecycle** in the app (a new module, `page-life`, in `apps/app/src/`), listening to `visibilitychange` and `pagehide`, and telling the store "hidden" and "shown". The two listeners there today move into it: `apps/app/src/today.ts` (today checked when shown, [DATA-03]) and `apps/app/src/main.ts`'s (a new version looked for when shown, [UI-81]); nothing else listens to them. It holds in every build: the Mac app's window hidden or minimised is hidden too.
2. **When hidden, what is typed is kept as a blur would keep it**: a field's draft is saved as a blur saves it, and typing goes on, since the field keeps the focus (`saveOpenDrafts`; as built 2026-10-31, review F2 of 8d97d55: ending it lost what was typed after the app came back); text that isn't a task yet (the entry row's, the sheet's) and an open row edit's text are kept on the device (`LocalState`, [DATA-13]: never synced), with the view and the place they belong to.
3. **When shown, or at the next start, the kept text comes back** where it was: the sheet reopens with it, the entry row or the row editor reopens on its task with it. Kept text for a task that has gone (deleted elsewhere) or a view that has gone is dropped, and so is text older than 7 days. Once restored, or saved, or cancelled, the kept copy is removed.
4. **The queue's watchdog counts only visible time**: a page that was hidden is never reported as a storage fault for the time it was frozen.
5. **On shown**: today is checked, as [DATA-03] already does when the window is shown, and sync reconnects at once if it isn't *Synced* ([UI-76]), without waiting for its back-off.
6. **Measured first** (rule 11): before building, the owner's iPhone shows which events arrive when the app is switched away from, locked, and swiped closed; the decision is built on the events that do.

## Where this lives

- The app's new `page-life` module (a row in `docs/architecture.md` §1, "the page's lifecycle"); the store's `hidden()`/`shown()`; `packages/core/src/local-state.ts` (a new key, `TYPING`, beside its owner); `apps/app/src/runner.ts` (the watchdog's visible time); `packages/ui/src/logic/draft.ts` (its `end()`, unchanged).
- Spec: [UI-90] new, beside [UI-53].

## Sync impact

A draft saved when hidden is the same write its blur would make, through the same command. The kept text is `LocalState`, never synced, so two devices never merge it.

## Consequences

- Each place that holds typed text names how it is kept and restored; a new one must too (a reviewer item until a test of the catalogue can check it).
- A crash of the app between a keystroke and hiding still loses that keystroke; keeping on every keystroke was not chosen.

## Revisit if

The measurement shows iOS sends neither event before it ends the app (then text is kept as it is typed).

## Measurement, 2026-10-30 (decision 6)

On the owner's iPhone, the app installed to the Home Screen (standalone), a probe that logged each event as it came (not kept in the repo: a page of listeners that wrote to `localStorage`):
- **Switched away** (to another app) **and back:** `blur`, `visibilitychange` (hidden); back: `focus`, `visibilitychange` (visible).
- **Locked and unlocked:** the same.
- **Swiped closed** in the app switcher: on entering the switcher `blur`, `visibilitychange` (hidden); as the card went, `pagehide` (`persisted` false) and another `visibilitychange` (hidden); reopened: a fresh load, `pageshow`.
- Never seen: `freeze`, `resume`, `beforeunload`.

So `visibilitychange` to hidden arrives before iOS suspends the app in every case, and before it ends it; decision 2's "when hidden" is that event, `pagehide` only a second chance. The "Revisit if" condition is not met.

## As built, 2026-10-31 (D83)

Decisions 1, 2 and 3 are built: `apps/app/src/page-life.ts` tells the store (`apps/app/src/state/typing.ts`), which saves the drafts (`saveOpenDrafts`) and keeps the text a field shares (`shareTyped`: the entry's, which the phone's sheet shares, and the row editor's) as `TYPING` (`packages/core/src/typing.ts`, which decides what may come back), one entry per window (D84: a window holds a lock named for its id while it lives, so only a gone window's text comes back), its place kept too (D85); shown again, the kept copy is forgotten, as the page still holds the text; the next start brings it back once. A field that saves only at its end shares its text: a reviewer item (`commit-review.md` item 5); only `page-life.ts` listens to the lifecycle (signature `page-life-listener`). **Decision 5's reconnect is not built:** Evolu 8.23 gives no way to skip its socket's back-off (exponential from 100 ms to at most 30 s): the socket's own `reconnect()` does nothing while it waits to retry, and a transport released and claimed again within 3 s keeps the same socket (Evolu's idle disposal, `Shared.js`'s `idleDisposeAfter: "3s"`); waiting out that private constant was not chosen. So a connection lost while hidden comes back within its back-off, at most 30 s. B-76 holds it until Evolu offers a way. Today's check on shown is built.

