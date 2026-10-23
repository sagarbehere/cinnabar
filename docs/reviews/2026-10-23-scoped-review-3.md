# Scoped review, 2026-10-23, the third (ADR 170)

Reviewed up to: `1cf62f6`

This review covers 415393b..1cf62f6, 22 commits: the fixes for R-248–R-252; erasing this device's data (ADR 176, [UI-93], [CMD-53]: `eraseAccount`, `deleteDatabaseFiles`, the erase signal between windows, `FatalMessage`, *Export first* in `ConfirmDialog`); the type-ahead (B-58, [CMD-28]: `keyTurn`, `typesAheadAtPress`, `type-ahead.ts`, `typedCharacter`); the phone's stack base (ADR 172 and its amendment: `arrangement.ts`, `phone-stack.ts`, `viewsOnTop`, Show views, `AppShell`'s `phoneTop`) and its three rounds of review fixes; the sync harness's relay-error wait; the owner map moved to `docs/owners.md` and the reading set budgeted as a whole (ADR 134 decision 9); and ADR 184 and OQ-26 (docs only). Ids continue from [2026-10-23-scoped-review-2.md](2026-10-23-scoped-review-2.md), whose R-248–R-252 are all fixed (checked: R-250's `busyShown` and its undo case, R-251's restored pattern and its two exceptions, R-252's probes asserted and bounded). No test was run.

## Findings

#### R-253 "The list is shown" is decided in five places on the phone's views screen, beside `pinTarget`'s rule for screens, and the key and focus paths still read `screen === 'list'` alone
- **Severity:** debt (three rounds of review fixes, d8a7841, b5d214a and 5a5676b, each added a check at another entry point; lessons 1 and 7).
- **Evidence:**
  - The owner of "nothing is selected while the list isn't shown" is `pinTarget` (`apps/app/src/target.ts:31-39`): `selection` and `drawn` are kept only when `live.screen === 'list'` ([CMD-32], [CMD-51]).
  - The views screen ([UI-83]) is not a `screen`, so the same rule is written again around it, through `viewsOnTop` (`apps/app/src/state/phone-stack.ts:9-10`). `now()` masks `pinTarget`'s result a second time (`apps/app/src/state/commands.ts:96-99`). The context's `list` adds `!viewsOnTop` (`commands.ts:123`). The store's `moveSelection` (`apps/app/src/store.ts:205`) and `selectAll` (`:208`) check it again. `phoneTop` reads it too (`phone-stack.ts:27`), as it should.
  - `selectAll`'s check can't be reached: `selection.all` is `onlyWhen(hasList)` (`packages/core/src/commands/navigation.ts:34`), and `ui.selectAll` has no other caller (rule 6). `moveSelection`'s check exists only because `selection.extendDown`/`extendUp` (`navigation.ts:12-13`) aren't `onlyWhen(hasList)`, unlike `selection.down`/`up` (`:10-11`).
  - Two paths still read `state.screen` alone, so they treat the views screen as the list. (1) `takesKey` (`store.ts:240`, through `takesKeyOn`/`judgedAtTurn` in `apps/app/src/screen-keys.ts`) claims every list key on the views screen. App.vue's screen scope (`apps/app/src/App.vue:84`) then reports `ran` and prevents the page's default, and at the key's turn nothing runs. **Suspicion, not run:** in a desktop window narrower than 600px, ↑ ↓ and Space don't scroll the views screen, against [CMD-51]'s "a key no command takes on a screen does what the page does with it". (2) `focusList` (`App.vue:60-64`) focuses the list whenever `screen === 'list'`: after a screen closes (`:158`), after a picker or the entry row ends (`:144-150`), and after a control or key brings the list back (`:53`, `:90`). On the views screen the list is `v-show`-hidden (`packages/ui/src/components/AppShell.vue:10`), so the focus goes nowhere useful (suspicion: it falls to the body).
- **Canonical:** one fact, "the list is shown", decided beside the screens' and the stack's owner (for example `listShown(state, paneShown)` in `phone-stack.ts`, false on the views screen). `pinTarget` takes it in place of `live.screen === 'list'` (`LiveSelection` gains it), so `now()` needs no second mask. The context's `list` is derived from it. The extend commands are `onlyWhen(hasList)`, as ↑ ↓ are, and the store's two UI-level checks go. `takesKey`/`judgedAtTurn` and `focusList` ask the same fact, not `state.screen`.
- **Steps:** add the fact and pass it to `pinTarget`; derive `list` from it; gate `selection.extendDown`/`extendUp`; remove the checks at `store.ts:205`/`:208` and the mask at `commands.ts:98`; make `takesKey` and `focusList` follow it; keep `phone-stack.test.ts`'s cases.
- **Spec/ADR:** none ([UI-83] already says the views screen acts on no task); ADR 172's amendment could name the fact's owner.
- **Guard:** a store test built from the registry, not a hand-picked list. On the views screen, every command with `keys` is run by its key and from the palette, and the selection and the stored tasks stay as they were (`phone-stack.test.ts:68` presses four keys by hand). Add a unit test that `takesKey` claims no list-only key there.
- **Status:** fixed

#### R-254 *Export first* is written twice, in `ConfirmDialog` and `SyncDialog`: its label, its key hint and its run of `data.export`
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/ConfirmDialog.vue:78`: `<button … :title="withKey('Export first', exportKey)" @click="exportNow">Export first <kbd>…</kbd></button>`, with `exportNow = () => run('data.export', {})` (`:50`) and the key from `QUESTION_KEYS.exportFirst` (`:48`, `packages/core/src/commands/keymaps.ts:108`).
  - `packages/ui/src/components/SyncDialog.vue:184`: the same button, label and markup, running `run('data.export', {})` inline, and again in its keymap (`:106`), with the key from `SYNC_DIALOG_KEYS.exportFirst` (`keymaps.ts:139`, the same `Mod+E`).
  - The spec says one control in two places: [UI-93] offers *Export first* "as *Join and replace* does ([UI-23])". The label "Export first" is written four times (a title and a text in each component). A change to its words, its look or its command reaches one dialog only. jscpd doesn't see copies this short.
- **Canonical:** one component, `ExportFirstButton.vue` (the label, its key hint, `run('data.export', {})`), used by both dialogs, each still passing its scope's key (the two keymap entries stay, since the shortcut sheet names each scope's keys).
- **Steps:** add the component with a story; use it in both dialogs; update the two snapshots.
- **Spec/ADR:** none.
- **Guard:** the reviewer. A signature on the literal `'Export first'` outside the component would also hold it.
- **Status:** fixed

#### R-255 [UI-73]'s window message is set in three places outside `errors.ts`, and its reason is taken from an error twice
- **Severity:** minor.
- **Evidence:**
  - `apps/app/src/errors.ts` owns where a problem shows (owner map, "Reporting errors"). It decides `fatal` from storage faults in `afterFault` (`errors.ts:19-30`).
  - The erase sets `fatal` by assignment through the host's `show` (`apps/app/src/App.vue:117`: `show: (fatal) => (problems.value = { ...problems.value, fatal })`), called from `apps/app/src/storage.ts:86-88` and `:118`. The start's failure sets it by hand too (`App.vue:132`).
  - The reason is taken from an error twice: `App.vue:132` (`e instanceof Error ? e.message : String(e)`) and `storage.ts:172` (`errorWords`, the same expression).
  - Because the erase's messages don't go through `afterFault`, which message wins is decided nowhere. **Suspicion, not shown:** a storage fault reported after this window let go of its database for an erase (`held-elsewhere`, `other-version-open`) would replace "Another window … is erasing" or "Couldn't erase …" and drop its *Reload*. `afterFault` assigns any such fault over whatever `fatal` holds.
- **Canonical:** `errors.ts` owns every change to `Problems`. Add a function for an erase's end (for example `afterErase(p, kind, error?)`) and one for the reason (`reasonOf(error)`), both used by the start's catch and by `syncAccount`'s `show`. Decide in `afterFault`, with a test, whether a fault may replace an erase's message.
- **Steps:** add the two functions and their unit tests; have `App.vue` and `storage.ts` call them; remove `errorWords`.
- **Spec/ADR:** none, unless the owner wants the precedence written in [UI-73].
- **Guard:** `errors.test.ts`'s cases for the precedence. The reviewer item that `problems.value` is assigned only from `errors.ts`'s functions.
- **Status:** fixed

#### R-256 The type-ahead's two predicates are written again beside their owners: the typing overlay, and "a press on the list"
- **Severity:** minor.
- **Evidence:**
  - `apps/app/src/state/overlays.ts:58`: `typingOverlayOpen = OVERLAYS.some((o) => o.takesTyped && o.isOpen(s))`. The range writes the same predicate twice more as a `find` in `apps/app/src/escape.ts:38` (`keyTurn`) and `:55` (`typesAheadAtPress`), to read the overlay's new `field`.
  - "A press or pointer on the list" is `closest('[role=tree]')` in two app modules: `apps/app/src/type-ahead.ts:44` (`typesAhead`) and `apps/app/src/App.vue:183` (the drag's hit test). Both depend on TaskList's own markup (`packages/ui/src/components/TaskList.vue:296`, `role="tree"`).
- **Canonical:** `typingOverlay(s): Overlay | undefined` in `overlays.ts`, with `typingOverlayOpen` defined as `typingOverlay(s) !== undefined`, and both `escape.ts` sites reading it. One `inList(el)` beside TaskList (exported from `@cinnabar/ui`), used by both app sites.
- **Steps:** two small refactors. `overlays.test.ts` and `escape.test.ts` stay as they are.
- **Spec/ADR:** none.
- **Guard:** the reviewer.
- **Status:** fixed

#### R-257 B-21 still waits for Evolu's `deleteDatabase`, though the range built the deletion and ADR 176 says *Join and replace* can use it
- **Severity:** minor (a backlog entry whose premise the range made false; lesson 13).
- **Evidence:**
  - `docs/backlog.md:54` (B-21): the join leaves the replaced database "since Evolu's `deleteDatabase` is a stub … Once Evolu implements it, the join deletes the replaced database." `apps/app/src/storage.ts:51` says the same ("this device's own database stays on disk (B-21)").
  - The range added `deleteDatabaseFiles` (`packages/storage/src/evolu/delete.ts:35`), bound as `deleteDatabaseWeb` (`packages/storage/src/evolu/web.ts:19`), with the window signal and the order that lets go first (`storage.ts:100-170`). ADR 176 decision 4 says "*Join and replace* can use the same function; until it does, B-21 stays open."
  - So B-21's next step is no longer Evolu's. As written, a later session would leave it parked on an upstream release.
- **Canonical:** B-21 names what is now possible: the join deletes the replaced database through `eraseAccount`'s steps (signal the other windows, let go, `deleteDatabaseWeb`, then keep the joined phrase), or the owner decides it waits. Its "why it matters" stays.
- **Steps:** rewrite B-21 and the comment at `storage.ts:51`. Whether to build it now is the owner's call (it changes [UI-23]'s order, so it needs a spec line and ADR 140's amendment if built).
- **Spec/ADR:** none to rewrite the entry; [UI-23] and an amendment to ADR 140 if it is built.
- **Guard:** the reviewer.
- **Status:** fixed

#### R-258 The owner map's paths are checked three times by three rules, and the reading set is a hand-written list pinned by another
- **Severity:** minor (tooling; lesson 15).
- **Evidence:**
  - `docs/owners.md`'s paths are checked by `pathProblems` (`scripts/docs-check/budget.ts:41`, owners.md in `WHOLE_DOCS` since d988bef): backticked paths under `apps|packages|scripts|tests|docs`, by `existsSync`. They are checked again by `ownerProblems` (`scripts/docs-check/owners.ts:89`): each row's paths, against git's tracked files, globs allowed. A third check is `scripts/arch/arch.test.ts:1158-1165`: `.ts|.vue|.css|.mjs|.json` paths only, by `existsSync`, skipping rows marked "(to build", of which the map has none.
  - The three disagree on what counts: an untracked file passes two of them and fails `ownerProblems`, and a `.rs` path is checked by two. A moved file produces up to three messages from two commands.
  - `READING_SET` (`budget.ts:6`) is written by hand, and its test pins it with a second literal (`scripts/docs-check/budget.test.ts:33`). The catalogue it copies is CLAUDE.md's "Read at the start of every session" sentence, which names four files and gives `docs/process.md` separately ("How work is done"). The two can drift, and they already differ in form. Rule 4: a list a guard checks is derived from the catalogue.
- **Canonical:** one path check for the owner map, `ownerProblems` (it knows rows and tracked files). `owners.md` leaves `WHOLE_DOCS` or `pathProblems` skips it, and the `arch.test.ts` block goes. The reading set is read from CLAUDE.md's sentence (its backticked docs, plus CLAUDE.md), or CLAUDE.md is checked against `READING_SET` by `docs:check`.
- **Steps:** remove the duplicate checks, keeping any case only they caught as a test of `ownerProblems`; derive or cross-check `READING_SET`.
- **Spec/ADR:** none (ADR 134 decision 9 names the set; it doesn't say where the list lives).
- **Guard:** the derivation itself; `budget.test.ts` then tests the parser over CLAUDE.md's real text.
- **Status:** fixed
