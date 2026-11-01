# Scoped review, 2026-10-31 (ADR 170)

Reviewed up to: `93ecc50`

This review covers cec67ef..93ecc50, 27 commits. They are: the fixes for R-287–R-295 and their review fixes (one rule in `selectIn`, D81; core's undo stack as the one count of the history's changes, `changed`, and `TrackedUndoStack` with getters only; `reopensAll`/`completeVerb`, D82; `Target.endsMode`; the checkbox's `inert`; `menuSurface`); swipes on the phone's rows (`row-press.ts`, `swipe.ts`, `SWIPE_COMMANDS`, `SWIPE_FRACTION`, `SWIPE_CLICK_MS`); [UI-86]'s second half (`REMOVED_OPTION_TEXT`, the quick filter's `why-text`, Settings → Properties' `BUILTIN_NOTE`); B-74 (one set of Evolu deps per window, `windowDeps`; `stopListening` and `dispose` ending the listeners on the window's stores; `asInTheMacApp`); B-36 (`offeredOf`, `command-signatures.ts`); B-39 (`group.create` says what it made, `runNowCreated`, `pinInNewGroup`); and [UI-90]'s first part (`page-life.ts`, `saveOpenDrafts`, `watchToday` on `onShown`; D83, B-76). Ids continue from [2026-10-30-scoped-review.md](2026-10-30-scoped-review.md). I checked its R-287–R-295, and all are fixed as their status lines say. No caller writes the selection around `selectIn` in the mode except *Select all*, which D81 allows. `TrackedUndoStack` overrides only getters, and core counts a failed undo in `finally`. The bar, the pane and the checkbox all take the verb from `completeVerb`. One watch over `menuSurface` replaces the task-only one. B-36 and B-39 left the backlog with their commits. ADR 175 decision 5 (D83, B-76) and its kept text, the next unit, are left out as asked. The unit tests of the touched modules pass (7 files, 40 tests). No end-to-end test was run.

## Findings

#### R-296 A closed database still hears the window's sync state: `dispose` stops three of the four listeners on the shared stores, and the app drops the fourth's stop
- **Severity:** minor (lesson 1: review F3 of 124108e fixed the listeners it named. The claim on `dispose` is wider than the code. The effect is the status line until the reload, not data).
- **Evidence:**
  - The claim: `packages/storage/src/evolu/open.ts:40` ("Closes the database …, and stops hearing the window's shared stores"). `dispose` (`:86-90`) ends `stops`: `forwardFaults`, `forwardRefusals` and the adapter's `stopListening` (`:59`, `:70-72`).
  - The fourth listener on the same shared store: `watchSyncStatus` (`open.ts:79-84`) subscribes to `run.deps.syncState`. Since B-74 that store is the window's (`web.ts:16-25`, `windowDeps`) and outlives the database. `dispose` doesn't stop it. Its one caller throws the stop away: `apps/app/src/state/sync-status.ts:24` (`d.watch(...)`, return value unused), wired at `apps/app/src/state/sync.ts:100`.
  - When it matters: a window that lets go for another window's erase (`apps/app/src/storage.ts:115-119`, `followErase`) keeps its store running until the news comes. So does the erasing window, between `letGoAndDelete` and the reload. Meanwhile the closed database's listener keeps writing `state.sync.status` from the shared `syncState`.
- **Canonical:** `openEvolu` owns every listener a database puts on the window's stores, as F3 made it for three. `watchSyncStatus`'s subscriptions go into `stops`, so `dispose` ends them and its doc comment holds. The app's caller doesn't need to keep the stop. The second-best fix, `createSyncStatus` keeping and calling the stop, would need a store-teardown path the app has nowhere else.
- **Guard:** the tests F3 added for the other three (`faults.test.ts`, `adapter.test.ts`) have a sibling in `open.test.ts` or beside `watchSyncStatus`: after `dispose`, a change to the shared sync store reaches no listener.
- **Status:** done (`openEvolu`'s `stops` hold `watchSyncStatus`'s subscriptions; `open.test.ts`)

#### R-297 `command-id-list` is back to four reasoned exceptions after B-36, one new in this range, and "a surface's commands to show" is still written three ways
- **Severity:** debt (§7: "three exceptions to one rule mean the rule should change". B-36 was opened for exactly this at five, and closed with the count still over three).
- **Evidence:**
  - The exceptions left: `packages/ui/src/logic/swipe.ts:13` (`SWIPE_COMMANDS`, added in 8930167), `apps/app/src/state/menus.ts:32` (`SELECTION_BAR`), `menus.ts:110` (`trashCommands`) and `apps/app/src/drag.ts:135` (the hint's key list).
  - The same job written three ways in one file:
    - `offeredOf(ids, [...])` passes, and filters by availability (`menus.ts:53`, `:67`, `:87`, `:98`).
    - A run of literal `menuItem('task.…')` calls passes with no exception and no filter (`menus.ts:61`, `:107`). The pattern (`command-signatures.ts:17-23`) matches only a bracketed list.
    - The same two-item list written as an `as const` array mapped to `menuItem` needs an exception (`menus.ts:111`). The commit's own words for it: "which commands to show, not behaviour keyed by id".
  - `SWIPE_COMMANDS` and `SELECTION_BAR` carry the same reason: "the spec's own table, which no command's metadata holds".
- **Canonical:** the rule catches what it exists for: an id compared (`=== 'x'`), or a list used for membership (`.includes`, `new Set([...])`). It lets through a literal list or table whose ids are only run or turned into items: mapped to `menuItem` or `run`, or a `Record<…, CommandId>` table read by key, as `menuItem('x')` calls pass now. With that, the four exceptions go. The alternative is for the owner to keep the rule as it is and accept the count, written in the rule's comment. A gate change needs the owner's yes (rule 11), so this goes to the backlog with the proposal if not done now.
- **Guard:** the signature's tests, one case per form: an `as const` list mapped to items or runs and a table by key let through; `.includes` on a literal list, `new Set([...])` and a compared id caught (lesson 8).
- **Status:** decided by the owner (2026-10-31): the four exceptions stand, each a spec table or a hint with its reason; B-36's narrowing was the rule's change (ADR 046 decision 8 met); no new tooling

#### R-298 ADR 175's two guards aren't there: no check holds "nothing else listens" to the page's lifecycle, and the reviewer item for typed text the ADR promises is missing
- **Severity:** minor (rule 4. Until this range the two `visibilitychange` listeners were copies, in `main.ts` and `today.ts`, the class the owner was made to end).
- **Evidence:**
  - The claim: `apps/app/src/page-life.ts:3` ("Nothing else listens to these") and ADR 175 decision 1. `docs/owners.md`'s row "The page's lifecycle" has guard "—" (the reviewer only). No reviewer item names it.
  - ADR 175 Consequences: "Each place that holds typed text names how it is kept and restored; a new one must too (a reviewer item until a test of the catalogue can check it)." `docs/reviews/commit-review.md` has no such item. Its only related item is 4 (writes).
  - What it would catch now: a text field that saves on blur without `useDraft` isn't saved on hidden, because only drafts register in `open` (`packages/ui/src/logic/draft.ts:37-43`). Today every blur-saving field uses `useDraft` (DetailPane, PropertyEditor, PropertySettings, OptionLabelField, SettingsScreen; TagSettings has no save). Nothing keeps that true.
- **Canonical:** `page-life.ts` stays the one listener. The typed-text rule is ADR 175's, already accepted, so its reviewer item is not a new process.
- **Guard:**
  - A signature, in the existing set, for `visibilitychange`, `pagehide` or `visibilityState` outside `apps/app/src/page-life.ts`, with tests for the forms (`addEventListener('visibilitychange'`, `onvisibilitychange`, `document.visibilityState`). This is the existing tool, but it is a new rule, so the owner's yes first (rule 11).
  - The reviewer item ADR 175 names, added to `commit-review.md`: a field that holds typed text uses `useDraft`, or names how it is kept on hidden.
- **Status:** fixed in the unit that builds ADR 175's kept text (2026-10-31): signature `page-life-listener` and `commit-review.md` item 5

#### R-299 ADR 175 says the store hears "hidden" and `draft.ts` is unchanged; as built, `App.vue` wires the drafts to the page directly, and the next unit will add a second hidden handler
- **Severity:** minor (priority 5: an accepted ADR's text against the code. A seam the next unit will widen).
- **Evidence:**
  - ADR 175 decision 1 (`docs/adr/175-the-pages-lifecycle.md:12`): "telling the store 'hidden' and 'shown'". "Where this lives" (`:21`): "the store's `hidden()`/`shown()`", "`draft.ts` (its `end()`, unchanged)".
  - As built: `apps/app/src/App.vue:137` (`props.life.onHidden(saveOpenDrafts)`). The store has no `hidden()`/`shown()`. `draft.ts` gained a module-level registry (`:37-43`) and doesn't use `end()` on hidden (decision 2's own amendment says so). The "As built, 2026-10-31" section (`:46`) doesn't mention the store or `draft.ts`.
  - The next unit (decision 2's kept text in `LocalState`, decision 3's restore) needs the store, which owns the entry row and the sheet. Built as ADR 175 says, it adds a store `hidden()` beside `App.vue`'s hook: two handlers for one event, in two layers.
- **Canonical:** the store hears the page (`AppOptions` takes `PageLife`, as it takes `watchDay`). Its `hidden()` is the one handler: it saves the open drafts (`saveOpenDrafts` from `@cinnabar/ui/logic`, which the app's `.ts` modules may import) and keeps the text that isn't a task yet. `App.vue` stops wiring it. Do it with the next unit, or amend "Where this lives" to what is built now.
- **Guard:** a store test (`store.test.ts`): a fake `PageLife`'s hidden saves an open draft. Then the hidden path is tested at the layer that owns it, not only end to end (`tests/e2e/page-life.spec.ts`).
- **Status:** fixed in the unit that builds ADR 175's kept text (2026-10-31): hidden and shown go to the store (`state/typing.ts`), which saves the drafts and keeps the text

#### R-300 Esc's fallback clears the selection by hand beside `selectNothing`, "one way"
- **Severity:** minor (priority 1: a second writer of the same three fields. The result is the same today, because the mode's overlay closes first).
- **Evidence:**
  - The owner: `apps/app/src/state/selection.ts:50-55` (`selectNothing`, "Done, Back (and Esc) and opening a view, one way"). The range moved `phone-stack.ts:34` and `startSelecting` (`selection.ts:97`) onto it.
  - The copy left: `apps/app/src/escape.ts:18` (`Object.assign(s, { selection: [], anchor: null })`). `EscState` extends `OverlayState`, which holds `selecting` (`overlays.ts:19`), so the owner fits. The overlay for the mode already calls it (`overlays.ts:62`).
- **Canonical:** `closeInnermost`'s fallback is `selectNothing(s)`.
- **Guard:** none beyond the reviewer; a signature for `selection: []` would match targets (`target.ts:60`, `:65`). Fold it into the next unit that touches `escape.ts`.
- **Status:** done (Esc's fallback is `selectNothing`)

#### R-301 "The press moved far enough" is computed three times and its `Point` type written three times; the long-press and the swipe agree only because each reads `DRAG_START_PX`
- **Severity:** minor (priority 1: a third copy added by the swipe. The comments rely on the copies agreeing).
- **Evidence:**
  - `packages/ui/src/logic/click-intent.ts:8` (`interface Point`), `:57` (`moved`: `Math.hypot(...) >= DRAG_START_PX`).
  - `packages/ui/src/logic/long-press.ts:47` (the same test inline, on its own `{ x, y }`). Its comment, `:19-20`: "the list's own threshold (`click-intent.ts`), so one press is never both".
  - `packages/ui/src/logic/swipe.ts:7` (`interface Point`), `:27` (the same test, choosing the axis). `packages/ui/src/logic/row-press.ts:8` (a fourth `interface Point`).
- **Canonical:** one `movedPast(from, to)` and one `Point`, beside `DRAG_START_PX` in `timing.ts` (or a small `pointer.ts`), which all three call. Then "a press is a drag, a scroll or a swipe once it moves" has one answer.
- **Guard:** the three modules' tests already cover the threshold. Once there is one function, a copy shows up as a second `DRAG_START_PX` reader in review.
- **Status:** done (`Point` and `movedPast` beside `DRAG_START_PX` in `timing.ts`; the click intent, the long-press and the swipe call it; `row-press.ts` takes the one `Point`)

#### R-302 Settings → Properties writes "inherited by subtasks" three times; [UI-86]'s note added the third
- **Severity:** minor (§3: "Other labels: their component, written once").
- **Evidence:** `packages/ui/src/components/PropertySettings.vue:27` (`BUILTIN_NOTE`: "A ticked ↳: inherited by subtasks."), `:121` (the built-in row's `title="Inherited by subtasks"`) and `:195` (the custom property's label "Inherited by subtasks (…)"). `LOCKED_TEXT` (`:26`) shows how the range shared the other tooltip with its note.
- **Canonical:** one constant beside `LOCKED_TEXT` (`INHERITED_TEXT`), read by the note, the tooltip and the label.
- **Guard:** none beyond the reviewer (a repeated literal inside one component).
- **Status:** done (`INHERITED_TEXT`, read by the note, the tooltip, the label and the box's name)
