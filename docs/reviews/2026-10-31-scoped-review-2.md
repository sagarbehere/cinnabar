# Scoped review, 2026-10-31, the second (ADR 170)

Reviewed up to: `444ae5c`

This review covers 93ecc50..444ae5c, 54 commits (37 not docs-only). They are:
- [UI-90]'s kept text: core's `typing.ts` (`TYPING`, `keepTyping`, `takeKeptTyping`, `msBetween`), the store's `state/typing.ts`, ui's `typed.ts` (`shareTyped`/`typedIn`), `page-life.ts`'s window ids and Web Locks (D84), `reopenEntry` (D85), `editText`.
- The iPhone check's fixes:
  - P1: sets in place of scans, in `entry.ts`, `drag.ts`, `draggedSubtree`, `followRows`, plus `tests/perf/list-scans.test.ts` and the browser benchmark's `add`.
  - P2: `windowPainted`, `PAINT_WAIT_MS`.
  - P3: `rowHeight`, and the row probe ignoring a hidden list.
  - L1: `--top-haze`, `hazedTop`/`markHazedTop`. L2: `BarBack`'s chevron.
  - L3 with B-78: `.press-box`, `windowPointer`/`data-pointer`, the finger's token block, `plainTags`.
  - I1, I2: `pickerLoading`/D87, `--shown-top`. T1: `TOAST_PHONE_MS`.
  - I3: the slider's `touchmove.stop`.
- The iPad check's fixes: W1 and W3 (the shell's container query, `data-wide`, D90), W2 (the editor's container queries, D88), and K1 with B-81 (`data-keyboard`, `.shown-area`, `shownPadding`/`SHOWN_PADDING`/`shownRoom`, `--shown-h`).
- ADR 185's sync check (`sync-check.ts`, `checkSync`, `answeredAt`).
- The `ad-` class rule.
- The `page-life-listener` signature and `commit-review.md` item 5 (R-298).

Ids continue from [2026-10-31-scoped-review.md](2026-10-31-scoped-review.md), whose highest is R-302.

The earlier report's findings:
- R-298 and R-299 are fixed as their status lines say: the signature, item 5, and `state/typing.ts` as the store's one hidden/shown handler.
- R-297 stands as the owner decided.
- R-296, R-300, R-301 and R-302 are still open. Nothing in the range touched them, so they are not half-fixed. R-305 below is a second instance of R-296's class.

ADR 175's "Where this lives" still names the store's `hidden()`/`shown()` and `draft.ts`'s `end()`. Its "As built" section, added in this range, corrects both. P2, reopened at HEAD, is left out as an open bug.

## Findings

#### R-303 "What is shown" has two readings that disagree on its top, and the CSS writes its bounds four times beside the new `--shown-h`
- **Severity:** debt (priority 1: K1 built a second reading of the concept `shownBox` owned, R-275, B-71. They differ by the safe area and the haze).
- **Evidence:**
  - The first reading is `shownBox` (`packages/ui/src/logic/keyboard-inset.ts:30-33`). Its top is the visual viewport's `offsetTop` alone. The completion list is placed in it (`packages/ui/src/components/EntryField.vue:187`), and `listPlacement` lets the list rise to `viewport.top` plus a margin (`packages/ui/src/logic/list-placement.ts:39`, `:44`).
  - The second reading is `shownPadding` (`keyboard-inset.ts:63-66`), measured from `.shown-area` (`packages/ui/src/styles/app.css:240-246`). Its top is `--shown-top` plus `--safe-top`, which now includes `--top-haze` (`packages/ui/tokens.css:95`). The placed popovers read it: `ChipChooser.vue:111` and `ContextMenu.vue:80`.
  - So above the phone's sheet, a completion list may reach under the status bar and L1's haze, where a menu may not. This is seen in the code, not on a device.
  - The CSS writes the same bounds four ways:
    - `--shown-h` (`tokens.css:101`, from `100dvh`);
    - the sheet's `max-height` (`app.css:229`, from `100%`);
    - K1's dialog (`app.css:250-251`, from `100%`, with its own `top`);
    - `.shown-area`'s `inset` (`app.css:242`).
  - `calc(var(--shown-top) + var(--safe-top))` is written in three of them. `docs/owners.md` row "A dialog's place" lists `shownBox` and `shownPadding` as two owners, and doesn't list `--shown-h`.
- **Canonical:** one reading of what is shown, in the tokens. Two tokens, `--shown-top-edge` (`--shown-top` + `--safe-top`) and `--shown-h`, are read by the sheet, K1's dialog, `.shown-area` and the popovers. JS reads what is shown from `.shown-area` alone, through `SHOWN_PADDING`. The completion list's `viewport` becomes `{ top: pad.top, bottom: clientHeight - pad.bottom, width }`, and `shownBox` keeps only `--shown-top`'s top, or goes. Why the tokens and not `shownBox`: only the CSS knows the insets and the haze.
- **Steps:** add the token, and point the four rules at it. Have `EntryField` read `useShownPadding()`. Narrow or drop `shownBox`. Update the owners row.
- **Spec/ADR:** none. Placing the list below the top inset is what [UI-88] already asks of a sheet.
- **Guard:** a test in `keyboard-inset.test.ts`: with a top inset, `listPlacement` over the shown area never puts the list's top above it. In `design.test.ts`, the sheet, the dialog and `.shown-area` read the tokens, and no rule writes `var(--shown-top) + var(--safe-top)` itself.
- **Status:** done (f418c92: `--shown-top-edge` and `--shown-h` read by the sheet, the iPad's dialog and `.shown-area`; the completion list placed in `shownFrom(useShownPadding())`; `shownBox` narrowed to `shownTop`)

#### R-304 LocalState read-change-writes shared by the windows: TYPING's run under a Web Lock (D84); `takeAskToKeep`, `setCollapsed` and `setSyncPaused` don't, and the lock is named for one value
- **Severity:** minor (lesson 1: 5d80b88's sweep covered the callers of `keepTyping`, not the class "read, change and write a LocalState value two windows share" (ADR 167)).
- **Evidence:**
  - The fix: `packages/core/src/typing.ts:48-53` and `:70-76` run inside `oneAtATime`. That is `apps/app/src/page-life.ts:61`, a lock named `${STORAGE_NAME}:kept-typing`, offered as the general "one job at a time among windows" (`page-life.ts:24-25`).
  - The same shape without it:
    - `packages/core/src/keeping.ts:64-68` (`takeAskToKeep`: read, then clear). A join reloads the joining window, and every other window follows it there (`apps/app/src/account-key.ts:23`, `storage.ts:78`). Their starts run together, each can read the note before any clears it, and each asks: "asks once" ([UI-40]) holds for one window only. This is the realistic case.
    - `packages/core/src/local-state.ts:18-24` (`setCollapsed`: a whole list, whose doc names other windows, ADR 167).
    - `packages/core/src/relay.ts:79-84` (`setSyncPaused`: writes back the relay it read).
- **Canonical:** one read-change-write for LocalState that takes the windows' lock, in core beside `readLocal`/`writeLocal`. For example `updateLocal(local, value, change, oneAtATime)`, with the lock injected as `OneAtATime` is now. TYPING, ASK_TO_KEEP, COLLAPSED and SYNC go through it. `PageLife.oneAtATime` takes a lock name, or holds one lock for the windows' LocalState, rather than `kept-typing`.
- **Steps:** add `updateLocal` with a core test that interleaves two windows, as `typing.test.ts` does. Move the four users onto it. Rename the lock.
- **Spec/ADR:** none ([UI-40] already says once).
- **Guard:** a signature, in the existing set: `readLocal(` and `writeLocal(` of the same value in one function, outside `local-value.ts`. A new rule needs the owner's yes (rule 11); without one, a reviewer item.
- **Status:** done (`updateLocal` in `local-value.ts`, under `LocalState.oneAtATime`, a Web Lock named for the database, D91; TYPING, ASK_TO_KEEP, COLLAPSED and SYNC's pause through it, every `writeLocal` under the same lock (review F1 of 6d31505); signature `local-read-change-write`; `tests/integration/local-state-lock.test.ts` on Evolu); the guard's signature accepted by the owner (2026-10-31)

#### R-305 A closed database is still asked for sync checks: the connection's `check` is gated on `current`, which the database letting go never clears
- **Severity:** minor (R-296's class, a second instance added in this range: what the database puts on the window outlives `dispose`. A suspicion as to its effect: what Evolu's `requestSync` does after disposal wasn't confirmed).
- **Evidence:**
  - The gate: `apps/app/src/storage.ts:36-39` (`check`: `if (current) opened.checkSync()`). `current` is cleared only by `follow(null)` (`:40-44`).
  - The database lets go without it: `followErase` (`storage.ts:119-123`, another window erasing) and `letGoAndDelete` (`storage.ts:163-164`) call `dispose()` only.
  - The checks go on regardless. `startSyncChecks` (`apps/app/src/sync-check.ts:7-28`, wired at `App.vue:143`) runs every `SYNC_CHECK_MS`, on shown and on online. Until the reload, each one reaches `evolu.requestSync` (`packages/storage/src/evolu/open.ts:84`), which pushes onto a disposed instance's batch (`@evolu/common`'s `Evolu.js:694-700`).
- **Canonical:** `openEvolu` owns everything its database offers the window, as R-296 says of the listeners. `checkSync` does nothing once `dispose` has begun: one flag beside `stops`, read by `checkSync`, `syncThrough` and `watchSyncStatus`. Fix it together with R-296. The app's `syncConnection` then needs no knowledge of disposal.
- **Guard:** a test in `open.test.ts` beside R-296's: after `dispose`, `checkSync` sends nothing and throws nothing.
- **Status:** done (one `closing` flag: `checkSync`, `syncThrough` and `watchSyncStatus` do nothing from `dispose`'s start; `open.test.ts`)

#### R-306 "Every N while shown, and when shown again" is scheduled twice: `watchForNewVersions` and the new `startSyncChecks`
- **Severity:** minor (priority 3: one job, two hand-rolled timers with their own restart rules).
- **Evidence:**
  - `packages/ui/src/logic/update-check.ts:10-35` (`watchForNewVersions`). It looks every `UPDATE_CHECK_MS` while shown, and on shown if due. It restarts the interval from the look, and its timer runs on while hidden.
  - `apps/app/src/sync-check.ts:7-28` (`startSyncChecks`). It checks on shown and on online, and every `SYNC_CHECK_MS` while shown. It restarts the interval from the check, and its timer stops while hidden.
  - The two differ in what they do while hidden and in "if due". Neither says why it differs from the other.
  - Today's check is a third form of the same "on shown and on a timer": `apps/app/src/today.ts:8-11` with `createTodayTick`.
- **Canonical:** one scheduler in `packages/ui/src/logic/timing.ts`, beside `createTodayTick`: `whileShown({ timers, life, everyMs, run, onShown: 'always' | 'ifDue' })`. It stops while hidden, which ADR 185 needs and which costs the update check nothing. The update check and the sync check both use it. The sync check's own tests become the scheduler's.
- **Guard:** the scheduler's tests (hidden, shown, due, restart). Then a second hand-rolled interval shows up in review as a `timers.set` that reschedules itself outside `timing.ts`.
- **Status:** done (`whileShown` in `timing.ts`: the update check (`'ifDue'`) and the sync check (`'always'`) on it; `update-check.ts` gone; its tests and the sync check's timing tests are the scheduler's; today's tick on it too, review F4 of 90bea0e)

#### R-307 "Is this task drawn in the list" is written three times, the third added for [UI-90]'s restore; `reopenEntry` asks `state.rows` for the same thing
- **Severity:** minor (priority 1).
- **Evidence:**
  - The three copies of `listRows.value.some((r) => r.kind === 'task' && r.id === id)`:
    - `apps/app/src/App.vue:95` (`editedRowShown`);
    - `apps/app/src/state/entry.ts:183` (the entry's `shown`);
    - `apps/app/src/store.ts:251` (the `shown` passed to `createTyping`, new).
  - In the same restore flow, `typing.ts:48-50` decides with that `shown`. `reopenEntry` then decides again, with `state.rows.has(place.after)` (`entry.ts:211`): the rows whose data is loaded, which `loadRows` also fills for a task outside the list (the palette's pick, `pickers.ts:186`).
  - `packages/ui/src/logic/rows.ts:41` (`tasksInView`) is the rows' owner, and has no membership test.
- **Canonical:** one `taskShown(rows, id)` in `rows.ts` beside `tasksInView`, or a store `computed` set of the shown task ids, which also answers in constant time (P1's lesson). All three callers use it, and `reopenEntry` asks it rather than `state.rows`.
- **Guard:** none beyond the reviewer. The predicate is too small for jscpd, and a signature on `r.kind === 'task' && r.id ===` would match the rows' own module.
- **Status:** done (`taskShown` in `rows.ts`: App.vue's, the entry's and the store's; `reopenEntry` asks it, not `state.rows`)

#### R-308 The row editor closes three ways, and only `endRename` clears `editText`, the field this range added beside `editingId`
- **Severity:** minor (R-300's class: an owner of a close, and other writers that do part of it. Harmless today, since `startRename` sets `editText` each time).
- **Evidence:**
  - The owner: `apps/app/src/state/row-editor.ts:28` (`endRename`: `editingId` and `editText`).
  - The others set `editingId = null` alone: `apps/app/src/state/overlays.ts:57` (the row editor's overlay: Esc, closing the innermost) and `apps/app/src/state/screens.ts:28` (`leaveList`). After either, `state.editText` holds the last restored text while no editor is open, against its doc (`app-state.ts:107-108`: "set each time it opens").
- **Canonical:** one `closeRowEditor(s)` beside `selectNothing`'s kind of helper, taking the fields that `AppState`'s overlay type exposes. `endRename`, the overlay and `leaveList` all call it, as R-300 asks of Esc and `selectNothing`. Fold it into R-300's unit.
- **Guard:** none beyond the reviewer (as R-300).
- **Status:** done (`closeRowEditor` in `row-editor.ts`: `endRename`, the overlay's close and `leaveList`)

#### R-309 The editor's 720px container width is written twice and pinned to nothing; the design test ties the shell's 976px and the editor's 1000px
- **Severity:** minor (priority 4: a repeated literal, cross-referenced by comments only. Its own commit pinned its siblings).
- **Evidence:**
  - `packages/ui/src/components/ViewEditor.vue:432` (`@container editor-main (width < 720px)`, "the same width as ViewLayout.vue's field wrap") and `packages/ui/src/components/ViewLayout.vue:136` (the same query, "the same width as ViewEditor.vue's `.columns`").
  - `packages/ui/src/logic/design.test.ts:130-139` checks only the shell's sum and the editor's 1000px.
  - D88 names the one width: "under 720px of filter width".
- **Canonical:** container queries can't read a variable, so the literal stays. The design test reads every `@container editor-main` width from both files and expects one value. If the 720px follows from a token, as 1000px does from `--editor-side-w` + 560, it is written so.
- **Guard:** that assertion in `design.test.ts`.
- **Status:** done (design.test.ts: every `@container editor-main` width is 720px)

#### R-310 Core's `typing.ts` writes its own `isObject` beside filter's `isRecord`, which five core modules import
- **Severity:** minor (lesson 3: a helper written again where its owner was a module away).
- **Evidence:** `packages/core/src/typing.ts:25` (`isObject`: `typeof v === 'object' && v !== null`) against `packages/filter/src/ast.ts:59` (`isRecord`, which also refuses arrays). `isRecord` is imported by `grouping.ts:2`, `operations/import.ts:3`, `query.ts:3`, `relay.ts:4` and `sorting.ts:3`.
- **Canonical:** `readKeptTyping` and `readPlace` use `isRecord`. An array is not a kept entry or a place either.
- **Guard:** none beyond the reviewer (jscpd doesn't see a one-line guard).
- **Status:** done (`readKeptTyping` and `readPlace` use filter's `isRecord`)
