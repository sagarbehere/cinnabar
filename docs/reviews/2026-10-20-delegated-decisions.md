# Decisions taken under the owner's delegation (2026-10-20)

On 2026-10-20 the owner asked me to work through the 2026-10-20 architecture review's Phase 4 findings on my own: "Proceed on your own from here until the 77 architecture review items are addressed. Go with your recommendations, log them as needed for me to review later."

Each entry below is a question I would have asked: the options, the one picked and why. The answers already recorded in `docs/reviews/2026-10-20-decisions.md` (Q68–Q90, Q97) stand; entries here are only what they don't settle. An ADR written for one says "accepted (by owner's delegation, 2026-10-20)" and points here. Any of them can be reopened.

Asked and answered in conversation before the delegation (not repeated below): ADR 157's provisional re-plan, narrowed to forward only (review F3 of ba4b89b); R-171's planner predicting with the new parent's values (ADR 158).

---

## D1. R-171: what the prediction says a cleared inherited field shows

- **Question:** ADR 158 as first drafted kept [INV-26]'s reading of `clear` (a cleared inherited field reads as empty), which I had told the owner was cautious rather than wrong. Building R-171's property test showed it is wrong for a negated test: removing the last inherited option, or clearing `inbox` under an Inbox branch, predicts "no value" while the task goes on showing what its parent passes down ([DATA-40], [DATA-31]), so `!inbox` or "doesn't have Laptop" is reported as working and the drop leaves the task outside the view.
- **Options:** (a) the prediction shows what the parent passes down for a field the changes leave without an own value (the same lookup ADR 158 adds for moves); (b) keep the empty reading and exclude such cases from the property test.
- **Picked (a):** it is the same class as R-171 (prediction and write disagreeing on inheritance), the lookup makes it exact at no extra cost, and (b) would leave a known data-placement bug behind a test exclusion. ADR 158 decision 6 and [INV-26] say so.

## D2. R-171/R-172: where the writers read what a parent passes down

- **Question:** the planner needs what a child of a task inherits synchronously (the drag preview), so `loadSchema` builds a lookup. Should the writers (`applyChangesTx`, `createTaskInViewTx`, `newTaskValues`) use it too?
- **Options:** (a) the writers read the parent's row from `tasks_v` when they write (`passedDown`), the lookup serving only the prediction; (b) the writers use the schema's lookup.
- **Picked (a):** a schema can be older than the step (loaded before the parent was created or changed; a test did exactly that), and a stale preview costs a wrong preview while a stale write costs data. Both read `tasks_v`'s rule; the property test holds the prediction (lookup) to the write (`tasks_v`).

## D3. R-127: how far `property-command-by-key` reaches

- **Question:** the finding's step 5 widens the signature (a `key: string` in a property command's arguments) to every file under `commands/` and to ui's `components/**`. In ui, the pattern meets a dozen `key: string` that aren't a property's identity: list rows' keys (`TaskList.vue`) and chip keys, which a view stores by key on purpose (ADR 100).
- **Options:** (a) widen to every file under `commands/` only, and let the type guard ui (`PropertyField.id: PropId`, `set-property`'s `PropId`, `PropertyArgs`'s `PropId`: a key no longer compiles there); (b) widen to ui as well and write a reasoned exception for each row key and chip key; (c) a narrower pattern for ui.
- **Picked (a):** the type is the stronger guard (rule 4's order) and is where the finding says it should be; (b) would add a dozen exceptions to a rule that is wrong for them (three exceptions mean the rule should change, §7); (c) would be a pattern built for one form (lesson 8).

## D4. R-156 (Q77 c): which words move, and how a control gets its command's title

- **Question:** Q77 (c) says sentences that report a state come from core, a control's label that runs a command comes from the command's title, and other labels stay in their component. It leaves four things open: (1) where the line between a state's sentence and a label falls for fixed text (an empty list's line, a box's description); (2) how a `CommandButton` gets its command's title, and an icon-only one its accessible name; (3) the export file's name, which the app made from the display name; (4) what the guard scans.
- **Options and picks:**
  1. **The line.** (a) Core: every sentence built from data ([UI-05]'s footer, [VIEW-17]'s notice, [DROP-08]'s check, the export's name) and fixed words that report a state core computes ([PROP-22]'s flag, "Needs a title"); ui's `paneText`: the pane's "Add …" and "Mixed" placeholders and the tag link's tooltip (Q77: presentation text used in more than one place); the component: headings, names, descriptions of a control, empty-list lines ("Nothing in the Trash", "No view mentions it"). (b) Every fixed text a state shows goes to core, empty-list lines included. **Picked (a):** an empty list's line belongs to the list that draws it, and nothing else words it; (b) moves design text into core for no reader, Q77's reason against option (b). "Needs a title" moves because it reports quick entry's state (nothing left for the title, [CMD-36]), which the agent and the phone show too: it goes beside `parseQuickEntry` in core (`NO_TITLE_TEXT`); the rest of the summary line ([UI-68]) stays where it is built, ui `logic/`'s `quickSummary`, since it formats dates there.
  2. **The title.** (a) A `TITLE_OF` injection beside `KEY_OF` and `DANGER_OF`; `CommandButton`'s `label` becomes optional and defaults to the title; the slot receives it; an `icon` flag makes it the accessible name of a button that shows only an icon; a label differing on purpose ("Delete…", "Remove sync…") stays. (b) Each component asks `useCommand().titleOf` itself. **Picked (a):** one place, and the eleven controls whose label repeated their command's title lose the copy. The Restore link becomes a `CommandButton` now (R-148 would have moved it anyway; its store action goes).
  3. **The export's name.** (a) `exportFileName(today)` in core beside the export command, from `EXPORT_FORMAT` (`cinnabar-export-2026-10-20.json`, the same name as before); (b) from `STORAGE_NAME` (the review's suggestion), `cinnabar-export-…` written by hand around it. **Picked (a):** the file is that format, and the name stays permanent with it; the display name no longer feeds a regex.
  4. **The guard.** (a) A test over the spec: each quoted sentence (ending in `.`, or of more than four words) found word for word in `packages/ui/src/components/**` or `apps/*/src/**` fails unless listed as a label, with a reason; (b) wider, `packages/ui/src/logic` too. **Picked (a):** the review's scope; `logic/` is where Q77 puts shared presentation text, and its one hit ("Enter a value.") is R-133's.

## D5. R-145: how the store breaks the cycle between commands and the UI they call

- **Question:** R-145 asks for layered construction with no forward reference, "a dependency that must point upward passed as a module object built earlier". Most cycles go by moving a lookup down (selecting by key, a view's control target). One doesn't: a command calls the UI's actions (open a picker, open Settings, start the entry row), and those modules run commands. Something must reach upward.
- **Options:** (a) one seam: `createCommands` returns `connect(above)`, called once at the end of construction with the UI actions and the four hooks from modules above it (`propertyCreated`, `settingsList`, `quickFocus`, `followCreated`); a command run before it throws. (b) each module above registers its part of `UiActions` with commands, as the refresh steps do; (c) keep the lambdas and exempt them from `no-use-before-define`.
- **Picked (a):** one place, typed by the one `UiActions` interface core already defines; (b) splits that interface across a dozen registrations no type checks for completeness; (c) is the state R-145 found, with an exception per lambda. ADR 159 decision 2.

## D6. R-142: the shape of the local-state catalogue, and the old sync keys

- **Question:** R-142 asks for a catalogue of local keys in core with a reader each, `readLocal(local, key)`, and `DEVICE_STATE_KEYS` derived from it. Open: (1) whether the catalogue holds the readers or each owner does; (2) whether keys are renamed to one case (`device_label` beside `lastView`); (3) how a device set up before reads its relay and pause once Q82 makes them one value; (4) what a join carries when this device's value doesn't read.
- **Options and picks:**
  1. **Where readers live.** (a) Each value (`LocalValue`: key, scope, reader) beside its owner (`relay.ts`, `device.ts`, `commands/theme.ts`, `keeping.ts`); `readLocal`/`writeLocal` in a module below them (`local-value.ts`); the catalogue `LOCAL_STATE` in `local-state.ts` lists them. (b) One file with every key and reader. **Picked (a):** the relay's and the label's readers ask their owners' checks (`relayProblem`, `labelProblem`), and those owners write the values, so (b) is an import cycle; `readLocal` takes the value rather than a key string, which the type checker ties to its reader.
  2. **Key names.** (a) Keep the stored names; (b) rename to one case. **Picked (a):** a rename loses what is kept (or needs a migration) for a cosmetic gain; the names are written once each now.
  3. **The old keys.** (a) `relay` and `syncPaused` are read, through readers in the catalogue, only while `sync` was never written; nothing rewritten at start ([§4 rule 4]'s spirit, though local); (b) rewrite them into `sync` at open. **Picked (a):** no write at start, and the next start, pause, resume or removal writes `sync`.
  4. **A join's carry.** (a) Each `'device'` value read through its reader and written into the joined account; one that doesn't read isn't carried (the joined account's default applies); (b) carry the stored text as it is. **Picked (a):** the joined account then holds only what its readers take. ADR 160.

## D7. R-193: which real-time waits go, and whether `e2e-wait-literal` widens

- **Question:** R-193 asks that no e2e test sleep a product constant, with `e2e-wait-literal` widened to catch one passed through a wait helper (marked a suspicion, to check against the corpus first), and names `linger-repeat`'s four rounds as cuttable to two.
- **Options and picks:**
  1. **The lost connection's wait.** (a) A dev hook, `?lostGrace=`, like `?linger=`; (b) `page.clock`. **Picked (a):** the status's `since` comes from Evolu's worker, which `page.clock` doesn't drive; the hook threads one optional number through `syncShown`.
  2. **`linger-repeat`.** (a) Keep its four rounds; (b) two. **Picked (a):** its title is the owner's sequence (Anytime → Upcoming → clear → Anytime again), and the rounds are 1.2 s countdowns, not sleeps.
  3. **The guard.** (a) Don't widen `e2e-wait-literal`; (b) widen it to a product constant in a wait helper. **Picked (a):** the corpus (`git grep -o "waitForTimeout(…)"`) has five such sleeps, all through `timing.ts` helpers (`pastDoubleClick()`, `pastClickGuard()`, `scaledMs(SYNC_ATTEMPT_MS)`), each a wait no hook shortens; a rule with no instance to catch is a habit, not a guard (rule 11). `e2e-app-url` is added: the URL form recurred (R-106 closed partly).

## D8. R-169: whether `catch-to-fallback` learns the `try … catch {` form

- **Question:** R-169 asks the signature to cover `catch {` and `catch (e) { return …` as well as `.catch(arrow)`, in scripts too, with an `arch-exception` for each reasoned one, after listing the forms in the corpus (lesson 8).
- **The corpus** (`git grep -n 'catch {'`, outside tests): 11, six in core (`json.ts`, `import.ts`, `ordering.ts`, `relay.ts`, `settings.ts`, `tx.ts`) and five in scripts (`browsers.ts`, `coverage.ts`, `record.ts` twice, `tier-lock.ts`). Every one is a tolerant parse (`JSON.parse`, `new URL`, a source map, a fetch of one): the failure is the expected "not this form", and each returns the reader's "unset". The `catch (e)` forms all read `e`. No `.catch(arrow)` in scripts today.
- **Options:** (a) a `catch {` signature with 11 exceptions; (b) leave `try … catch` to the reviewer and ESLint's rules, widen the `.catch(arrow)` signature to `scripts/`, and give the one bare catch without its reason (`record.ts`'s `new URL`) a comment.
- **Picked (b):** 11 exceptions to a new rule, none of them a bug, means the rule is wrong (§7: three exceptions mean the rule should change); the `.catch(arrow)` form is the one that hid errors before (ADR 052), and scripts now get it too.

## D9. R-170: the spec's areas, derived or written out

- **Question:** R-170 asks for `AREAS` (`scripts/lib/spec-ids.ts`) derived from the spec files' `areas:`. Derived when the module loads, it reads `docs/spec` from the repository's root on import, so spec-check's lib is no longer pure and every importer reads files; and spec-check, which runs on whatever checkout it is started in (its CLI test, a throwaway repository), would take another checkout's areas (review F1, F4 of 2eeef24).
- **Options:** (a) derive on import; (b) derive in spec-check's entry point and pass the pattern down; (c) keep the list written out, with a test that it equals the spec files' areas.
- **Picked (c):** a drift fails a test, as a derivation would, and nothing reads a file to build a pattern; (b) threads a pattern through every reader of `SPEC_ID` (the chooser, `e2e-only`, spec-check) for no case (c) misses. `docs/README.md` points at the files instead of a third copy.

## D10. R-164: where the signatures' table lives, and whether the detailed tests fold into it

- **Question:** R-164 asks for a table in `arch.test.ts` keyed by `SIGNATURES[].id`, one catch line and one let-through line each, with a test that every id has a row, and the existing per-signature cases folded into it.
- **Options:** (a) the table in `arch.test.ts`, the detailed tests rewritten as its rows; (b) the table in its own `scripts/arch/signatures.test.ts`, beside the signatures it tests, the detailed tests left where they are; (c) the ids typed as a union (`SIGNATURES` `as const`), so a row for no signature fails to compile.
- **Picked (b):** a detailed test checks several forms of one idiom (lesson 8: every form in the corpus), which one row can't hold; folding them would cut the forms or make rows lists. The table is the floor every signature meets, the detailed tests the forms. `arch.test.ts` is already 1,100 lines. (c) would retype the whole catalogue for a check a test makes (every key equals an id, both ways).

## D11. R-167: a package's test that reads the repo's files tells test code through `scripts/lib/paths.ts`

- **Question:** core's and ui's guard tests (`stored-readers.test.ts`, `design.test.ts`) walk the repo's sources and drop test code by suffix (`.test.ts`, `/testing`), missing `arbitraries.ts` and stories (review F1 of a149cb8). The owner of the path classes is `scripts/lib/paths.ts`; R-170 treated a core test importing `scripts/` (the keyboard doc's generator) as a layer crossing.
- **Options:** (a) the tests import `isTestCode`/`readSources` from `scripts/lib/paths.ts`; (b) each package keeps a local filter; (c) the scans move to `tests/integration/`.
- **Picked (a):** these tests already read the repository as files, which is tooling's job, and the path classes have one owner (rule 1); (b) is the copy the finding is about; (c) moves the guards §1 and §4 name away from the rules they guard. R-170's crossing was different: a core test running a docs generator, a behaviour of the scripts, not the classes every tool reads. That product code imports no script was true but unguarded: `product-never-imports-scripts` (`.dependency-cruiser.cjs`, tested in `import-rules.test.ts`) now holds it, the crossing R-170 found being the measured failure.

## D12. R-196 (Q87 a): how the tests get the real relay, and where `hold()` lives

- **Question:** Q87 (a) puts the sync and chaos tests on `@evolu/nodejs`'s `createRelay`, as a root dev dependency if it installs cleanly, otherwise from `infra/relay`'s install, with `hold()` as a proxy. Open: (1) how a checkout gets `infra/relay`'s install; (2) one proxy or two (the browser chaos test's `tests/chaos/proxy.ts` already cut and restored); (3) what `quiet()` means without the copy's count of frames in flight.
- **Found first:** the root install refuses (`@evolu/nodejs`'s optional peer `typescript >= 7` against the root's TypeScript 6 alias); `infra/relay`'s `npm ci` takes about a second, and better-sqlite3 ships prebuilt binaries for macOS and Linux, so nothing builds.
- **Options and picks:**
  1. **The install.** (a) The root's `postinstall` runs `npm ci` in `infra/relay`, and the full run's reinstall stamp covers both lockfiles; (b) a test setup that installs when missing; (c) a documented manual step. **Picked (a):** every way a checkout is set up (`npm install`, `npm ci`, the full run's checkout) gets it, with no step to remember; (b) would install from inside a test run; (c) is a habit.
  2. **The proxy.** (a) One, `tests/sync/relay-proxy.ts`, with hold and release for the harness and cut and restore for the browser chaos test; (b) two. **Picked (a):** one way to stand between a client and the relay; the old chaos proxy goes.
  3. **`quiet()`.** (a) Nothing held and no frame either way for the given time; (b) count requests against replies. **Picked (a):** the real relay doesn't answer every frame (an invalid one gets none) and broadcasts beside replies, so a count would drift; `settled()` also waits for the replicas to agree, which a frame in flight leaves unequal. ADR 162.

## D13. B-33: how a test's temporary folder gets one owner, and what checks that nothing is left

- **Question:** the owner asked for one owner of a test's temporary folder, every `mkdtempSync` in tests moved to it, and a guard (B-33 suggested a check, after the unit tests and the full run, for new folders with our prefixes).
- **Found first:** Playwright's Chromium profiles stay only when a run is killed (SIGKILL skips its cleanup); workbox-build leaves a `<hash>/sw.js` per web build; `contract-734-*` had a maker that is gone. Our prefixes would miss the tools' debris, and `verify:fast` beside the full run share the temporary folder, so one run would see the other's live folders.
- **Options:** (a) a check for new folders with our prefixes after the run; (b) each run gets its own temporary folder (`TMPDIR` set in the global setups, which the workers and browsers inherit), which must be empty at its end, and a dead run's folder is removed by the next run; (c) only the owner and a signature.
- **Picked (b), with (c):** it catches every tool's debris, not only ours, can't mistake another run's folders, and clears a killed run's profiles without guessing whose they are. Measured before choosing: in Vitest 5 a global setup's `TMPDIR` reaches the forked workers, `onTestFinished` works from `beforeEach`, and a teardown that throws exits 1. ADR 163.

## D14. R-137: who decides a new view's pin

- **Question:** R-137 drops the app's `pinned: true` from "Save as view"'s draft, since `view.save` pinned every new view itself ("the app pins what it creates", N3). But the view editor shows a "Pin to sidebar" switch for a new view, from the draft, which `view.save` ignored: switched off, the view was pinned anyway; and a draft from an unpinned view (All tasks, unpinned) would show it off.
- **Options:** (a) keep `view.save`'s forced pin, and have the draft say `true` (the app's rule written twice, R-137's finding); (b) `view.save` saves what the switch says, defaulting to core's `NEW_VIEW.pinned` when the input names none, and `savedQuickView` starts from that default; (c) hide the switch for a new view.
- **Picked (b):** [VIEW-16] already says the editor's switch does what pin and unpin do, and that a view made in the app *starts* in the sidebar: a start, which the switch can change. The rule lives in core once (`NEW_VIEW.pinned`); N3 (the agent's views unpinned unless asked) is untouched, since the agent calls the operation, not the command. [VIEW-16] edited to say so.

## D15. R-148: how a switch and a select run their command, and where the panes' edits go

- **Question:** R-148 names the canonical form (every control names its command) and leaves open: a command-running `Switch` or `CommandButton`'s `args` for a switch; how a select passes its value; how "Edit view…" from Settings returns there; and its proposed guard's second form, `App.vue` handlers that call `store.run`, which also matches the detail and several-tasks panes' edits (13 lines), whose target is a set of tasks a control can't name today (`ControlRun` has a row or a view).
- **Options and picks:**
  1. **The switch.** (a) `CommandSwitch` with `on` and `off` commands; (b) `CommandButton` drawn as a switch with `args`. **Picked (a):** pin and sync are two commands each, not one with a flag; a button with the switch role would duplicate `Switch`'s look.
  2. **A select.** (a) The component runs its command through `useCommand().run` with the value as `args`; (b) a `CommandSelect` component. **Picked (a):** two selects, each a native `<select>` with its own choices; the runner is the owner, and a component would only wrap one call.
  3. **"Edit view…" from Settings.** (a) The editor's `returnTo` is decided at the command's turn from the screen (Settings), and `view.edit` opens a view that isn't open first; (b) a `returnTo` argument on the command. **Picked (a):** the palette's and the sidebar's `view.edit` already act on the open view, so opening first changes nothing for them, and the screen is the fact the old job carried.
  4. **The `App.vue` form.** (a) In this unit, with the panes; (b) the next unit, with a way for a control to name a set of tasks. **Picked (b):** the panes need a new target shape (a contract change, lesson 2); the store's form is guarded now. ADR 164.

## D16. R-161: how strongly a pick is typed

- **Question:** R-161 asks for `PickerItem<V>` with a typed value union per picker kind and `onPick(value: V)`. The dialog and the combobox are shared by every picker, and the app keeps which picker is open in its state, so the type of a pick and the open picker can't be joined through the components.
- **Options:** (a) one `PickValue` union; `onPick` handles every kind in every picker; (b) one union, a map from picker to its kinds (`PickOf`): each picker's builder lists only its kinds (checked, with `satisfies`), and `onPick` reads the dialog's value as the open picker's kinds, once, where the two are joined; (c) each picker's state carries its own handler closure, typed with its items.
- **Picked (b):** (a) makes every picker handle kinds it never lists, the checks rule 6 calls for nothing; (c) moves the handlers into the state the refresh rebuilds, for the same one join. Disabled items became notes with no pick, so "invalid" left the union. The palette's id is now typed in its pick, so `registry.paletteIdOf`, which turned the palette's text back into an id, went.

## D17. R-132: "Esc closes this screen" and the keys data declares

- **Question:** R-132 makes a hint name its declared key, and proposes a `SCREEN_KEYS.close` entry for the screens' close buttons (Settings, Help), whose Esc no keymap declares. It leaves `HelpText`'s `{keys:…}` placeholders their own decoder. Found while sweeping: `ConfirmDialog` shows a question's choice key (`key: 'R'`), which comes with the question's data.
- **Options and picks:**
  1. **The screens' close.** (a) A `SCREEN_KEYS.close` entry; (b) the close button runs `detail.close`, the command Esc already runs, as a `CommandButton`. **Picked (b):** Esc on a screen *is* `detail.close` (it closes the innermost thing, the screen); a new entry would declare Esc a second time and show twice on the shortcut sheet. With a modal open the button can't be clicked, so its click closes the screen, as Esc does.
  2. **Keys data declares.** (a) Each kept as a string through `useKeyText`; (b) a `useKeyNotation()` for them, held to `HelpText.vue` and `ConfirmDialog.vue` by a signature. **Picked (b):** the type then closes every other place, and the two that keep a string bind exactly what they show (the help's examples are checked by a test; a choice's key is bound by `ConfirmDialog` from the same field).

## D18. R-158: where the split parts' styles live

- **Question:** R-158 splits the view editor's Layout and drop rules into their own components. Their styles share small rules with the editor (`.label`, `.mute`, `.x`, `.add`, the tabs' segmented look): scoped styles don't reach into a child component.
- **Options:** (a) global classes under the same names; (b) `:deep()` from the editor; (c) each component owns what it uses, and a look that is the same in several becomes one shared class in `app.css` (architecture §3: one class per shared look).
- **Picked (c):** (a) would restyle every other component's `.add` or `.mute`; (b) reaches into `ChipChooser`'s own `.add`, which looks different. jscpd named the two looks that are the same (the segmented control, the accent "+" button): `.segmented` and `.add-button`. Small rules a component needs (`.label`'s margin, `.mute`) stay its own. The snapshots, compared strictly, show no change.

## D19. R-133 (Q71): the words for a yes/no that isn't one, and for an option

- **Question:** Q71 (the owner's answer: the readers' own words; yes/no gets its own `notAValue` wording, the exact words the owner's call) leaves the yes/no words, and the option sentence that R-133 moves into core.
- **Picked:** "Not yes or no", beside "Not a number" and "Not a duration" (the same form, and the two words a yes/no takes); an option: "“High” isn’t an option of Energy", the property by its name, as the panes name it. A date or a status first kept the filter's reader's sentence ("do needs a date (YYYY-MM-DD) or a relative date."); review F1 of ef46c2d showed the reader's range advice ('Use "within" for ranges.') reached a rule, which has no ranges, so a refused date or status now gets core's check of a rule's value, the field by its label: "Do date needs a date (YYYY-MM-DD) or a relative date." (3bde32a).

## D20. R-143: which actions are the device's

- **Question:** R-143 names twelve members as device effects, among them `openSyncSetup`, `openAddDevice` and `askRemoveSync`, and splits by "navigation, pickers, questions" against "sync, keeping, updates, theme, label"; those three are both.
- **Picked:** by what the action does, not by its area: opening a dialog or asking a question is the UI's (`UiActions`), so the three stay there; what changes the device itself is `DeviceActions` (`startSync`, `joinAccount`, `pauseSync`, `removeSync`, `protectData`, `reloadToUpdate`, `hideUpdate`, `setTheme`, `renameDevice`). `hideUpdate` hides a banner, but only for this launch of this device's app, so it goes with the update.
- **Why:** the phone's app and the agent differ in exactly this line: an agent can't open a dialog or change a device; a headless client could ask questions some other way but still has no relay to keep. Splitting by area would put dialog-openers in a port an app without dialogs must still fill.

## D21. R-179 (Q80): which writes the depth limit holds

- **Question:** Q80 (the owner: "up to 256 levels"; a move, indent or import deeper is refused) leaves which other writes count, how deep counts, and what a parent in a sync-made loop gets.
- **Picked:** "up to 256" is `MAX_DEPTH` tasks above a task, the depth every read follows ([TREE-08]), so a task the limit lets through is never cut off. The check is in `moveTaskTx` and `createTaskTx`, which every move path (drag, drop, Move to…, indent, outdent, a view's rule) and every new subtask go through; an import checks the file's own chains (a parent the file doesn't carry ends a chain, as a parent that isn't live does for readers). Not checked: restoring from the Trash, undo and redo, which put rows back as a command left them (refusing one would strand the undo stack; a redo after the tree above grew deeper can leave a task past the limit, read as [TREE-08] says); a move that leaves its branch no deeper than it was (a reorder or an outdent inside a tree sync made too deep, review F1 of ba5a0c0); and a parent in or below a loop sync made, which the repair moves ([TREE-09]); both are read as [TREE-08] says.
- **Why:** lesson 7: the rule sits in the two operations every path calls, not in the commands. A merge import counting the account's depth too would read the account in a pure check for a case no real list reaches.

## D22. R-177: what the refusal guard holds

- **Question:** R-177's guard: "a test built from the catalogue of exported `…Problem` functions and `CoreError` texts in `operations/`, each named by a spec-ID test". Which refusals count, and how strict is "named by a test"?
- **Picked:** the catalogue is read from the operations' source, comments left out: each text a `new CoreError(…)` gives (a string, a template's longest fixed part, both arms of a ternary) each text a write check declared in `operations/` returns, exported or not (review F1 of b6d7c78), and every sentence in `import-checks.ts`, whose checks are a table of arrows (review F1 of bae2ff0). A check the operations ask of another module (`keyProblem`, `propertyTypeProblem`, `settingProblem`, `viewProblems`) is that module's rule, already held by `stored-readers.test.ts` and its spec ID; it is outside this catalogue. A table maps each text to a spec ID or "no rule" with a reason (an id naming no live task; a multi-select change the panes only offer for one). The test needs the ID in the spec and, for a text, a test file that names the ID and expects the whole text; a test inside the file naming the ID is the reviewer's to check, since tying an `expect` to its `it` title would need a parser. `CoreError`s outside `operations/` (`views.ts`'s "That view doesn't exist.", the commands') are left out, as R-177 scoped it.
- **Why:** derived from the code, so a new refusal fails the test until its rule is named (rule 4); the table is the one hand-written part, and the test refuses a stale entry.

## D23. R-175 (Q79): how core learns the drawn order

- **Question:** Q79 (the owner: the drawn order; "above" is the nearest task drawn above at its level, in the same group) leaves where core gets the drawn order, which only the app's `buildRows` computes, and what the agent gets.
- **Picked:** the app's rows as they are (`ListRow` satisfies core's `DrawnRow`: a heading, or a task with its depth), pinned by reference with the command's target and carried as `CommandContext.drawn`; core decides from them (`drawnOrder`, `drawnNeighbour`). Not core recomputing the drawn order from the view: the root grouping's dimmed branches, date headings and collapsed rows are `buildRows`' presentation, and a second copy in core would drift. `drawn` is optional on the operations: a caller with no list (the agent, the sync tests) means the stored order, a meaning the spec now states, so the 40 callers without a list need no change. A task drawn in several date groups counts at its first row (ADR 166).

## D24. R-188: where Node's version lives

- **Question:** R-188's canonical has `stage.sh` read its version from `.nvmrc`.
- **Picked:** `stage.sh` keeps `NODE_VERSION` beside the download's two hashes, and a test holds it, `.node-version` and both `engines` ranges to `.nvmrc`. `stage.sh` runs from `~/cinnabar-relay`, a folder rsynced to the server on its own (`infra/relay/README.md`), where `.nvmrc` doesn't exist; and a version without its hashes can't be staged anyway, so the version and the hashes change together, which the test then demands.

## D25. R-189 (Q85): where the owner's dev host is written

- **Question:** Q85 put the owner's `CINNABAR_DEV_HOSTS` value in `docs/process.md`, which is at its size budget (ADR 134).
- **Picked:** the owner's value (`.ts.net` on the VPS) in `docs/progress.md`'s VPS line, the other file CLAUDE.md allows for the owner's machines; the variable itself, for anyone running the project, in `docs/README.md`'s Commands (review F1 of 93da105). Not a trim of `process.md` to fit: what it holds is the process.

## D26. R-212 (Q99): two windows on one account

- **Question:** Q99 (are two windows of the web app on one account meant to work at once?) was left for Phase 5's start, but R-212, which waits on it, is part of Phase 4's exit.
- **Picked:** yes (ADR 167). The spec already describes another window ([UI-73], [UI-81]) and a browser makes one with a click, so "not supported" would be a rule nothing enforces. What follows: one rule for the connection (`connectionFor`); every window hears a change to what the device keeps (`LocalState.onChange`) and follows the sync value, the label and the theme in a queued job that writes nothing; a collapse writes one task's change to the list as kept now. Not one row per collapsed task, the review's other form: `LocalState` reads by key and has no listing, and the delta, read and written in one job, loses a collapse only if one person presses in two windows within milliseconds. Collapses aren't redrawn live in the other window: which rows are open is that window's view.
- **Why:** the pause was the defect that mattered (a device syncing while it said *Paused*); following needs a signal, since Evolu's local-only table keeps no history for the change counter to see.

## D27. Q97: how the app tells a Safari tab on iOS

- **Question:** Q97 (a) shows Safari's 7-day line "in an iOS Safari tab only"; no code told a tab from the installed app, or Safari from another iOS browser.
- **Picked:** an iPhone or iPad by `platformName` (which already tells an iPad asking for the desktop site), Safari by a user agent without `CriOS`, `FxiOS` or `EdgiOS`, and not installed by `navigator.standalone` or `display-mode: standalone`; read once at launch in `keep-data.ts` (ADR 168). Another iOS browser gets no line: its words would name Safari, and whether WebKit's 7-day rule reaches those apps' own storage isn't documented. The line shows in every state, protected too: whether a granted persist exempts a tab is one of Q97's unknowns, so the cautious reading holds until the iPhone check.
- **Why:** the facts the line rests on are WebKit's for Safari; naming them for other browsers would be a guess.

## D28. The chaos test's loop in the Trash

- **Question:** the exit's `test:chaos` found a parent loop that survives every repair: two devices' moves made it while one deleted the branch, so it is in the Trash, which `repairCycles` didn't read, and the Trash then lists neither task ([UI-63]). Repair it, or narrow the test to live tasks?
- **Picked:** repair it (ADR 169): the same rule, lowest id to the top level, over every task not deleted for good; the toast names only live tasks. A loop of live tasks and tasks in the Trash is one loop: the lowest id moves either way, and a live task then left under a task in the Trash is [TREE-18]'s (ADR 169 decision 2, review F2 of ebeb906). The test's check is narrowed only to tasks not deleted for good, which nothing reads (decision 3, review F1): a loop among those hides nothing. Not narrowing it to live tasks: the hidden branch is a defect a person meets (tasks in the Trash that can't be restored), and [TREE-09] says "a detected cycle", not a live one.
- **Why:** the repair is [TREE-09]'s, deterministic and signed `repair`, so it needs no new rule; §4 rule 3 asks an invariant's repair wherever the invariant can break, and sync breaks it in the Trash too.

## D29. B-31: which of Evolu's errors show the storage banner

- **Question:** B-31 asked for the banner only for a storage fault, and the rest logged. Evolu's error store doesn't say whose an error is: this tab's failed write, a refusal, a received sync change SQLite couldn't store, and another tab's console error all arrive as an `UnknownError`.
- **Picked:** the store forwards as faults only the three errors with no database to use and their clearing; a refusal of this window's database while it runs is forwarded from Evolu's sync state, once per refusal; a failed write was already the banner's through the adapter's rejection. Every other error goes to a new `onError`, given with `onFault` as one pair (`faults: { onFault, onError }`, so a caller that hears faults can't drop the rest): the app logs it with its own prefix, which the end-to-end fixture fails a test on as before, and the sync harness counts it as a failure as before (ADR 052, amended 2026-10-22). A rejected write names the latest error in the store. The barrier's cache entries stay: one tiny entry per error that comes while writes wait, while the adapter's reads leave far more, which is B-42.
- **Why:** this keeps every guard that heard Evolu's errors (the harness, the e2e fixture) and makes [UI-73]'s "Sync problems aren't storage errors" true; telling an `UnknownError`'s origin would mean reading Evolu's internals.

## D30. ADR 170's details

- **Question:** the owner accepted suggestions 2, 3 and 5 as an ADR (2026-10-22); the suggestions didn't say how "about every 6 units" is counted, where a scoped review's findings are kept, or what happens to the follow-up pass.
- **Picked:** 6 commits that change product code since the last review's `Reviewed up to:`, not counting `<kind>: review …` fix commits (a unit is one to three commits; the review records live only in one clone's `.git`, so they can't count units on both machines). A scoped review writes a report in the architecture review's form (`#### R-nn`, a Status line each), so a finding is tracked where the others are and takes the next R-id. Its scope is the commits since the last review, so the pause goes. Suggestion 5 needs nothing new: `docs:check` already holds the owner map's paths and entry points (ADR 133, Q84). The follow-up pass stays: skipping it would weaken the `pre-push` gate for about a minute saved per pass.
- **Why:** the count works from `git log` alone on either machine; one report form keeps one place to look; and the owner's own rule 7 outranks a saving that small. The session says so in ADR 170 rather than building less than was accepted without saying.

## D31. R-220: the dialogs' buttons

- **Question:** `.dialog-button` repeats `.button` at a raw 32px; R-220 left the height to the owner's eye: one height (the dialogs at `--control-h`, 36px), or 32px kept as a token.
- **Picked:** 32px kept, as `--control-h-dialog`, and `.dialog-button` made a modifier of `.button` (the dialogs' buttons carry both classes), so nothing is declared twice and nothing moves on screen: the stories of the changed components pass compared strictly. Not the 36px: a visible change to four dialogs is the owner's to see first (`feedback-show-visuals`), and the finding is the copy and the raw size, which this closes.
- **Why:** the fixed point (no size outside `tokens.css`) and one look per job, with no visual decision taken on the owner's behalf.

## D32. R-229: a pause and a removal in two windows at once

- **Question:** `setSyncPaused` reads the device's sync value and writes it back whole; a pause in one window whose read lands before another window's removal and whose write lands after it brings sync back.
- **Picked:** the window's state follows what is kept after each write (`follow()`, R-229's fix), and the overlap is accepted as D26 accepted it for collapses: it needs one person to pause in one window and remove sync in another within one storage round-trip (milliseconds), and its result is visible (sync shows on in both windows) and undone by removing again. Not an atomic update in `LocalState`: an adapter contract change (ADR 160) for a case no one can reach by hand.
- **Why:** the same measure of risk as D26; a contract change needs a measured failure (rule 11).

## D33. ADR 171's details: the scanner

- **Question:** the owner chose a scanner in the app (Q96 option 1); how it is offered, what a read does, and what loads it were left open.
- **Picked:** *Scan the code* on Join's page, only in a browser that has `getUserMedia` (not the desktop app, which shows codes); a read fills the phrase and the relay through `readJoinText` and *Join* stays the person's click (joining replaces the device's account, so it is never done by a camera alone); a code that isn't the app's is read past; jsQR, already the tests' decoder, loaded on demand; the camera allowed for `self` only, the stream stopped on a read, *Cancel*, or the dialog closing; words for a camera that can't be used in core. Not the native `BarcodeDetector`: Safari on iOS has none, and one decoder everywhere is one to test.
- **Why:** the least that lets the owner try the camera in the installed app (ADR 171 decision 6 takes it out if it fails), with nothing a scan does that a paste doesn't.

## D34. R-231: the words when the scanner itself fails

- **Question:** the second scoped review's open question: what a failed read (the decoder didn't load or threw) says, now that it isn't the camera's words.
- **Picked:** "The scanner couldn’t start. Try again, or paste the text or type the words." (`SCAN_FAILED`), a case of its own in `ScanEnd` (`{ failed }`), so the dialog can't give the camera's advice for it.
- **Why:** the camera was allowed and working, so "allow it in this device's settings" would send the person to the wrong place; trying again is right for a chunk that failed to load (the next scan loads it again), and the other two ways always work.

## D35. R-232: no key for *Scan the code*

- **Question:** the review's other open question: a declared key, as *Copy* (ADR 144) and *Export first* ([UI-23]) have, or none with a reason.
- **Picked:** none; [UI-23] and ADR 171 say so: it is for a device with a camera, a phone or a tablet, held in the hand; Tab reaches it, which meets "every action has a keyboard path".
- **Why:** a chord on a phone's dialog no one types is a key to document and test for nothing; the dialog's keys are for the actions a keyboard user takes there.

## D36. The iPhone's row editor: which fields close on a press elsewhere

- **Question:** iOS sends no blur at a tap on empty space, so every field that ends on blur stays open there. Fix every such field with one rule for touch, or only the ones the spec promises close on a click elsewhere?
- **Picked:** the promised ones, through one owner (`packages/ui/src/logic/press-outside.ts`): the entry row ([CMD-27]), which already worked this way, and the row editor ([CMD-44]). The pane's and Settings' fields save on blur, which the iOS keyboard's *Done* gives; the phone's detail screen is the Phase 5 spec pass's ([UI-24]). A touch press ends the edit when it lifts, so scrolling the list keeps it (review F1 of a2cf69f).
- **Why:** a blur on every touch press would also blur a picker's or a calendar's field before its own press acts, a change to every field to fix two; the spec names only these two.

## D37. Room in `docs/architecture.md` for the new owner (B-43 still the owner's)

- **Question:** the file was 6 bytes under its budget; the owner's row needs about 60.
- **Picked:** the new owner joins the dragging row, and five full paths shrink to the `core/…` form `docs:check` already accepts. Nothing is removed.
- **Why:** the same content, no budget raised; B-43's real question, where the owner map grows next, stays with the owner.

## D38. Phase 5's spec pass: the details under the owner's answers

- **Question:** the accepted recommendations (`docs/reviews/2026-10-22-phase-5-decisions.md`) leave numbers and forms open: the phone's width, how Back reaches iOS's gestures, a swipe's distance, the input mode's rule, what is kept when the app is hidden and for how long, the phone tests' tag.
- **Picked:** the phone's arrangement below 600px wide, or below 500px tall with a coarse pointer (two tokens; review F3 of 1170045: an iPhone sideways is 667–956px wide, so width alone gave it the desktop's); the 44px sizes in that arrangement only, an iPad's desktop layout keeping the desktop's (F13: no iPad in daily use; revisit if one is); each pushed screen a history entry, so "‹", the browser's back and the edge swipe are one action; a swipe across a third of the row; the input mode set by the last input (touch or pen hides key glyphs, a key shows them); kept text in `LocalState`, dropped after 7 days or when its task or view has gone; `@phone` in a test's title. Written as ADR 172–175 and [UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91].
- **Why:** every iPhone is at most 440px on its short side and every iPad at least 744, so the short side tells them apart; one history entry per screen is the only way a web app hears the edge swipe; a third of the row is iOS Mail's distance; the last input is how an iPad with a keyboard keeps its hints; 7 days matches Safari's own clearing, after which kept text is more likely stale than wanted.

## D39. Q103's *Move to view…*: already *Move to…*

- **Question:** Q103 (accepted) asked for a command that applies a view's rules from a picker, since the phone has no drag; its premise was that no command does.
- **Picked:** no new command: *Move to…* already lists the views that are drop targets and applies the chosen one's rules ([CMD-11], `moveToView`, tested by `context-menu.spec.ts`), on the desktop's keyboard too. The part it lacks, the drop's preview of the changes, is now a phase 5 sentence in [CMD-11] (review F4 of 1170045: accepted behaviour gets a spec ID, not a backlog entry).
- **Why:** a second command for the same operation is a second entry point to keep in step (lesson 7); the decision's purpose, a path on the phone and the keyboard, is met.

## D40. Settings → Data's words: "this device", and Q97 (i)'s install hint

- **Question:** [UI-40] said "on this computer", which a phone's browser isn't; and the owner's check found the Home Screen app's data separate from a Safari tab's, so "Added to your Home Screen, Cinnabar keeps its data" read as if the tab's tasks would follow (Q97 (i), review F1 and F2 of 1170045).
- **Picked:** "on this device" throughout; the Safari tab's note goes on: "…keeps its data, but starts without the tasks here: to take them with you, set up sync first and join this account from the Home Screen, or export them and import them there." ADR 148 and 168 carry the amendment in their Status lines.
- **Why:** the words name what the person can do, both ways the app has (sync, or a file), without a prompt (ADR 168's rule: a line, never a question).

## D40. Settings → Data's words: "this device", and Q97 (i)'s install hint

- **Question:** [UI-40] said "on this computer", which a phone's browser isn't; and the owner's check found the Home Screen app's data separate from a Safari tab's, so "Added to your Home Screen, Cinnabar keeps its data" read as if the tab's tasks would follow (Q97 (i), review F1 and F2 of 1170045).
- **Picked:** "on this device" throughout; the Safari tab's note goes on: "…keeps its data, but starts without the tasks here: to take them with you, set up sync first and join this account from the Home Screen, or export them and import them there." ADR 148 and 168 carry the amendment in their Status lines.
- **Why:** the words name what the person can do, both ways the app has (sync, or a file), without a prompt (ADR 168's rule: a line, never a question).

## D41. R-204's size rule: which rule, and today's violations

- **Question:** R-204 asks for a stylelint rule for sizes, "the baseline frozen at today's count and ratcheted down"; 99 declarations in 41 files break it today. Freeze them, or move all 99 to tokens first? And under which rule name, since `declaration-property-value-allowed-list` already counts radii, font sizes, shadows and layers per file?
- **Picked:** `declaration-property-unit-allowed-list` for `width`, `height` and their `min-`/`max-` (only relative units), its own name in the baseline; today's counts taken in by `arch:check --raise` citing ADR 172 (the mechanism ADR 046 gives a new rule); the four layout widths moved to tokens in the same unit, so the count starts falling at once.
- **Why:** under the shared rule, a file's slack for a size would hide a new raw radius; moving all 99 at once is a sweep of 41 files no screen needs yet, where each screen's own pass at 390px moves its sizes with a reason (R-204's migration order).

## D42. The phone tests in `verify:fast`, while the coverage map can't see them

- **Question:** the coverage map is recorded only in Chromium, and the phone project is WebKit, so the chooser can never pick a phone test by what it covers (review F1 of 899297f). Record coverage for them now, or run them all?
- **Picked:** every `@phone` test whenever `verify:fast` runs end-to-end tests; a Chromium recording at the phone's size later (B-45), once they cost a minute or so.
- **Why:** there is one phone test today and a few dozen planned; running them all costs a WebKit launch and seconds, and misses nothing; recording them is a second project in the recording run for a saving not yet there (rule 11).

## D43. ADR 176's details: erasing this device's data

- **Question:** the owner said yes to *Erase this device's data…* (a fresh, empty account; nothing removed from the relay or other devices). Open: the words; whether to offer *Export first*; what the device keeps; how to delete the database when Evolu's `deleteDatabase` is a stub (B-21).
- **Picked:** the box and question of ADR 176 decisions 1–2, *Export first* when changes aren't on the relay or the device doesn't sync (as *Join and replace*); the device's name and theme kept (as a join carries them); the old database's files deleted by the storage package after Evolu closes it, with a test, and the build stops to ask if that can't be done safely.
- **Why:** "erase" must be true, so leaving the database unreachable on disk, as a join does today, isn't enough; *Export first* is the app's existing guard against losing what only this device holds; the name and theme describe the device, not the account.

## D44. ADR 177: what a slow job does, now that the watchdog can't release it (B-47)

- **Question:** the owner asked that a slow job never let the next start and that a slow device never show the storage banner. Open: whether anything replaces the watchdog for a real hang no one reports (Evolu #734, a nested `enqueue`), and what the person sees while a job is slow.
- **Picked:** no timer decides a fault at all; storage's own reports (`StorageWriteError`, ADR 052) stay the banner's only source. A quiet "Working…" in the toasts' place after 1 s, and after 30 s "Still working. If this doesn’t finish, quit and reopen <app name>." ([UI-92]).
- **Why:** a timer can't tell a hang from a slow iPhone, so any fault it raises is wrong for one of them; the adapter already reports real failures. A hang still needs a way out, which the 30 s words give without claiming a fault; 1 s keeps ordinary work (under [UI-36]'s 150 ms) from flickering it.

## D45. ADR 178: B-48's fix and its guard

- **Question:** the plans showed Evolu's tables have no index on `id` (their key is (`ownerId`, `id`)). Which indexes, whether to run `ANALYZE`, and what the browser benchmark enforces when two views still take 250–380 ms there.
- **Picked:** one index list in storage for both adapters (an `id` index per synced table and the stand-in's four), no `ANALYZE`; the benchmark enforces [UI-36]'s 150 ms on Today's first open, as the Node budget does, and about twice the measured time on everything else, as its own full-run step (`perf:browser`), on an M-series Mac only; the slower views are B-51, the import B-52.
- **Why:** with these indexes the plans match the stand-in's without statistics, which Evolu never refreshes; one list stops the two adapters drifting apart again; Today is [UI-36]'s measured view, and holding the rest to 150 ms now would fail every full run on work not yet designed, where twice today's figure still catches a tenfold regression.

## D46. ADR 179: the first part of B-51

- **Question:** a view's open still takes 116–377 ms at 10,000 tasks; the owner wants no perceptible delay. The profile shows a quadratic grouping (157 ms) and a whole-tree walk to read 60 rows. Fix the read of known tasks with a second form of `tasks_v`, or cache the whole tree?
- **Picked:** one `groupBy` and a signature against the copying form; a second form of `tasks_v` that walks up from the wanted tasks, proved equal to the whole projection by a property test on both adapters.
- **Why:** a cache of the tree must be invalidated on every write and every sync, and Evolu gives no place to keep it but the main thread's memory; the upward walk is plain SQL, costs only the wanted tasks' depth, and changes no value, which the property test shows on loops, deleted parents and depth past the limit.

## D47. ADR 180's details: a new row's empty columns

- **Question:** the owner chose to leave a new row's empty content columns unwritten, keeping its lifecycle columns, and to show the import's progress anyway. Open: where the rule lives, what counts as a lifecycle column, how it is proved, and what if it saves little.
- **Picked:** `Tx.changed`, the one owner of what a write sends; `COLUMN_GROUPS` as the lifecycle columns; two-replica tests of the three cases ADR 180 names, a unit test of `Tx`; measured first, back to the owner if the browser's import falls by less than a quarter.
- **Why:** one owner means every new row gets it, not only the import's; `COLUMN_GROUPS` is already the list of columns that must move together, so a second list would drift; the threshold keeps a semantic change from being made for a gain nobody would notice.

## D48. ADR 181: what comes before the list at start and on refresh

- **Question:** the start at 10,000 tasks spends about 240 ms on repairs and 107 ms on the sidebar's counts before it draws the list. Move them after it, or make them cheaper?
- **Picked:** after it: the repairs as the job right after the start, the counts last in each refresh.
- **Why:** both are correct one step later (every reader tolerates what a repair fixes, §4 rule 3; the numbers lag by about 0.1 s), it is two lines in two owners, and making the repairs cheaper is a separate question for each repair.

## D49. ADR 181 decision 4: the start's counts

- **Question:** after ADR 181 the start job still counts every view (80–100 ms at 10,000 tasks) before the page can draw the list. Leave the counts in the start, make them cheaper, or move them out?
- **Picked:** out: the start job shows the list (the refresh without its counts), and the counts are the next job, queued before the repairs; every later refresh keeps them last in its own job.
- **Why:** the page draws only when the start job ends, so this is the only way the counts stop delaying the first row; queued before the repairs, the numbers still follow the list by about 0.1 s; making `viewCounts` cheaper helps every refresh too, but is a separate question (it reads the whole `tasks_v` and one sum per view).

## D50. ADR 182: what an import shows while it runs (B-49)

- **Question:** the owner asked for "Importing N tasks…" in a dialog until the import ends, keys held behind it (B-49). Open: where N comes from when command events arrive only at a command's end, when the dialog appears, what a press behind it does, and how it meets [UI-92]'s "Working…".
- **Picked:** a command declares `working(args)` (as it declares `lingers(args)`), and the job that runs it shows the dialog from its turn; the count from the import's own reading of the file; no buttons and no keys, a press on the backdrop does nothing; "Working…" hidden meanwhile, its 30 s words in the dialog.
- **Why:** the job is the one place every path (control, key, palette) runs a command, and its turn is when the import starts; reading the file once more costs a few per cent of the import; a press that went through would run after the import on a list it changed; two indicators for one wait say the same thing twice.

## D51. ADR 183: which rows a refresh reloads

- **Question:** the new scroll measurement showed a completion taking 488 ms after a scroll through a long view (45 ms without): every row loaded while scrolling stayed cached and every refresh reloaded it. Keep fewer rows, or reload them more cheaply?
- **Picked:** the list reports the rows it shows; a refresh reloads those, the selection and the top-level context rows, and drops the rest.
- **Why:** what a refresh must keep current is what the person sees; a dropped row costs one read when it comes back into view, which ADR 179 already pays for any row, while a cheaper reload of 1,000+ rows would still grow with the scroll.

## D52. The browser benchmark's scroll measurement

- **Question:** "scrolling" was next, measured on the iPhone by the owner. What can be measured here, and with what budget?
- **Picked:** a flick through Anytime in the browser benchmark (a screen a frame for 60 frames): the worst and 95th-percentile frame, and the time until every row in view has its data; budgets about twice the measured times, as ADR 178's others.
- **Why:** the phone's numbers stay the owner's retest (Q100); the browser's catch a regression of the kind ADR 179 fixed, and found ADR 183's.

## D53. The browser benchmark's completion budget

- **Question:** the completion's 120 ms budget (ADR 178: about twice the measured 45–60 ms) was set on a click that only opened [TREE-11]'s question; completing a task with no subtasks measures 311–329 ms. Keep 120, failing every full run, or apply ADR 178's rule to the true number?
- **Picked:** the benchmark completes a task with no subtasks, and its budget is 650 ms, ADR 178's rule on the true number; bringing the completion to about 100 ms is B-59, next.
- **Why:** the guard never measured a completion, so 120 guarded nothing; a budget failing on every full run hides every other regression behind it. Confirmed by the owner (2026-10-23: "650 is fine").

## D54. B-59's option 1 (the counts in a job of their own after every refresh): measured, not built

- **Question:** the owner chose B-59's options 1 and 2. Option 2 (the schema read again only when a command wrote a schema table) turned out unsound: the schema holds every task's state and parent, which a completion changes. Build option 1?
- **Picked:** neither. Option 1 was built and measured with a new measure, the time from the click until the list is laid out again: 172–178 ms before and after, since ADR 181 decision 2 already counts after the list and the page draws during the refresh's later reads; so it was reverted. The benchmark keeps the new measure (`completeListMs`).
- **Why:** a change that moves no number a person sees adds a moment of stale counts for nothing; what remains of a completion before the list (about 175 ms) is the schema, the views and the outline (B-59).

## D55. R-248: a file's row under an id the app doesn't give it

- **Question:** the scoped review of 415393b found that an import accepts a task's value, tag or option under an id other than its formula's, which the app's next write of that key doubles. Refuse such a file, or write the row under the formula's id?
- **Picked:** refuse, as [EXP-09] refuses any problem, for the value, tag and option rows and for settings (`settingId` is a formula too); B-57's merge machinery (`heldAfter`, `HeldRows`, `heldTwice`) goes, since two rows for one key now share an id. Deleted rows aren't checked: no write addresses them.
- **Why:** only a hand-made or foreign file holds such rows, and every export of this app writes the formula's ids, but for an account that imported such a row before 2026-10-23: its own export is now refused, and its next edit of that key still makes the pair (B-61, a repair). A refusal names the row; a silent rewrite would change what the file says and, in a merge, lay one row over another without saying so. A pair an earlier import left in an account stays as [DATA-15] reads it.

## D56. ADR 176 at run time: when the old database's files can't be deleted

- **Question:** ADR 176 decision 4 says a build that can't delete the old database safely stops and asks the owner. It doesn't say what one erase does when, at that moment, the files can't be deleted (another tab of the app still holds them, the browser refuses).
- **Picked:** nothing is erased: the new account isn't kept, the old phrase isn't forgotten, and the app says why ([CMD-53]), so erasing is all or nothing.
- **Why:** an erase that made a new account but left the old data on disk would say "erased" and not be; one that forgot the phrase first would leave the data unreachable but still there, which is worse than either. Checking first, before anything changes, keeps it a single step.

## D57. ADR 176 decision 4: how the old database's files are deleted, and whether it is safe

- **Question:** the owner asked to stop if the old database can't be deleted safely in WebKit, Chromium and the Mac app's webview. Evolu keeps an account's database as a pool of sync access handles in the origin-private directory `.<appName>-<id>` (one per account), and Evolu's `deleteDatabase` is `todo()`. Delete the files from a helper worker that first takes every file's handle, or from the page?
- **Picked:** from the page: `removeEntry('.<name>', { recursive: true })` while holding Evolu's own leader lock for that database (`evolu-leaderlock-<name>`, which every Evolu worker takes before it opens a pool), retried until 10 s have passed (Evolu's own wait for a held database) while a file is still held, then checked gone. No helper worker.
- **Why:** measured 2026-10-23, with one of six files in the directory held by a worker's sync access handle. Chromium and Playwright's WebKit build refuse the removal (`NoModificationAllowedError`) and keep every file, whichever is held. The system's WebKit (a `WKWebView`, macOS 26.6: the Mac app's engine, and very likely the iPhone's Safari) removes the directory anyway. So the safety rests on Evolu's lock, not on the engine: every Evolu worker takes it before it opens the pool and closes the database before it lets go (its disposer runs in reverse), so while the erase holds it no live Evolu instance has the files open; a handle that outlives the lock belongs to a worker that has already ended, and removing files under it loses nothing. All or nothing still holds: a lock not let go in time touches nothing, and a removal under the lock takes the whole directory. A helper worker that first took every handle would add a file the CSP must allow (`worker-src 'self'`, no blob) and, in the system's WebKit, still not stop a removal. Shown to the owner (the summary of the fifty-sixth session).

## D58. ADR 176 decision 3 with other windows open: the order

- **Question:** [CMD-53] has other windows follow the erase, and D56 keeps the old phrase until the files are gone. A join moves other windows by keeping the new phrase first (their `storage` event), but here that would forget the old phrase before the delete, and other windows keep the old database open (their Evolu workers wait for its lock), so the delete can't succeed while they hold it.
- **Picked:** this window makes the new account (kept nowhere yet); tells the other windows, on a channel of their own, that it is erasing: each lets go of the database and shows "Another window of <app name> is erasing this device’s data."; lets go of its own; deletes the old database's files (D57); then keeps the new account's phrase, which reloads the other windows onto it ([SYNC-21]'s `storage` event), and reloads. If the files can't be deleted: it says so to the other windows, which reload onto the old account; deletes the new account's files; and shows that nothing was erased, with *Reload*.
- **Why:** the phrase changes only once the old data is gone, so a window or browser that stops midway leaves the old account whole (or, after the delete and before the keep, an empty account under the old phrase), never data on disk with its phrase forgotten. Telling the others first is the only way their database can be let go while the phrase stays.

## D59. ADR 176's test in WebKit: a persistent browser context

- **Question:** Playwright's WebKit has no origin-private file system in its default, throwaway context (`getDirectory()` fails with `UnknownError`, in the page and in workers), so every WebKit end-to-end test runs Evolu in memory. How does the erase test prove the files are gone in WebKit?
- **Picked:** the erase test opens its own persistent context (a temporary profile directory it removes after), in Chromium and WebKit alike, and lists the origin-private directory before and after. On macOS, Playwright's WebKit keeps a persistent context's site data in one place for every launch (`~/Library/WebKit/org.webkit.Playwright/WebsiteData`), whatever profile folder it is given, so the test clears the app's data at its origin (the phrase, the databases) before and after each case, and its cases run one at a time.
- **Why:** it is the only way to put Evolu's real files under the test in WebKit; the other WebKit tests keep their in-memory database, which the owner's iPhone and the Mac app don't use, a gap noted in `docs/backlog.md`.

## D60. ADR 176: what a failed erase shows, and its *Reload*

- **Question:** once this window has let go of its database (D58), it can't go back to the list in place. What does it show when the files can't be deleted?
- **Picked:** [UI-73]'s window-only message: "Couldn’t erase this device’s data, so nothing was erased." with the reason ("Another window of <app name> is still using it. Close it, then try again." or the browser's refusal), and a *Reload* button with the focus, which reopens the account as it was.
- **Why:** it is where the app already says it has no database to use; *Reload* is the one thing to do next, and in the Mac app there is no browser reload to point to. The button has no command: the message replaces the app, its registry included, as [UI-73]'s other messages do.

## D62. ADR 176: an erase that deleted the old files but couldn't keep the new phrase

- **Question:** the review of 91ea364 (F1) found that, once this window has let go of its database, a failure to keep the new account's phrase (a Keychain or storage error) came out as a toast over a list with no database. The old files are gone by then, so "nothing was erased" isn't true.
- **Picked:** its own window-only message, "This device’s data was erased, but its new account couldn’t be kept.", with the reason and *Reload*; the other windows reload as they are; the new account's files are deleted. Once this window has let go, nothing is thrown: a delete that throws (a browser with no origin-private file system) is the browser's refusal, and deleting the new account's files again only logs a failure.
- **Why:** after the old files are gone there is no way back; the old phrase stays, so a reload opens an empty account under it, which is what "erased" asked for but without the built-in views, and the words say so plainly instead of claiming either outcome. It needs a Keychain or storage error at that one moment, rarer than any other failure here.

## D63. B-58: the type-ahead, and what it carries

- **Question:** the owner said yes to a type-ahead for B-58: letters typed for a field a queued key opens go into it once it opens. Open: which keys it carries, whether it covers questions, how long it waits for the field, and what happens to a letter that isn't a shortcut (today it isn't queued at all, so it falls on the list and is lost).
- **Picked:** characters only (one character, no ⌘, Ctrl or Alt), for a field: the entry row, the row editor, a picker, the quick filter after `F`. Every character pressed on the list, not in a text field, is queued like a key, shortcut or not (a button's Space, or a control's own keys, stay its own); one a question, a dialog, a menu or a drag keeps stays theirs (review F1 of c4226d6); at its turn it goes into the field a key before it opened, at the caret, once that field has the focus (waiting half a second at most), else runs as a shortcut if it is one. `Enter`, `Tab`, arrows and `⌫` typed early, and anything typed for a question, stay dropped ([CMD-28]).
- **Why:** text is what a fast typist loses (B-58: "⌘N" and a title at 10,000 tasks); replaying Enter or an arrow into a field that wasn't there when it was pressed could save or move what the person didn't see, and a letter can be a question's answer, so dropping stays the safe choice for those. Queuing a plain letter costs one empty job when nothing opens. Half a second is longer than a field takes to mount after its turn (a frame or two) and short enough that a letter never lands far from where it was typed.

## D64. ADR 172 as built: where the phone's stack lives

- **Question:** the review of f58b171 (F4) found the first shell unit placing the stack in a module of its own (`state/phone-stack.ts`) and reading the arrangement from the page's computed tokens, where ADR 172 named `state/screens.ts` and `packages/ui/src/logic/tokens.ts`. Move the code, or amend the ADR?
- **Picked:** amend ADR 172 (dated amendment): the stack beside the screens' owner, its base in the app state, the list brought forward by `openView` and by a watch on what the list opens; the arrangement read from the running page.
- **Why:** `createScreens` is at the 60-line limit, so the stack in it would mean splitting it anyway; `tokens.ts` parses tokens.css's text for the build and the design tests, and the running page has the values already, so one `matchMedia` from the computed tokens keeps one reader of the window's size.

## D65. An erase's message is not replaced by a later storage fault (R-255)

- **Question:** the scoped review (R-255) found nothing deciding which window message wins when a storage fault arrives after an erase's message ("Another window … is erasing", "Couldn't erase …", "… erased, but its new account couldn't be kept"). `afterFault` replaced any message with the fault's, dropping the erase's *Reload*.
- **Picked:** an erase's three messages stay: a fault after one (or Evolu clearing its error) leaves it as it is (`afterFault`, `errors.ts`). Every other message is replaced by a later fault, as before.
- **Why:** this window let go of its database for the erase, so a fault after that is the letting go's, not news; the erase's message names what happened and its *Reload* is the one way on. The precedence is the window's own presentation, so [UI-73] is unchanged.

## D66. B-21 rewritten, not built now (R-257)

- **Question:** the erase built the deletion B-21 waited on Evolu for. Build *Join and replace*'s deletion now?
- **Picked:** rewrite B-21 to say what is now possible (the join deletes the replaced database through `eraseAccount`'s steps, after the joined phrase is kept), and leave it behind Phase 5's shell.
- **Why:** it changes [UI-23]'s order and needs ADR 140 amended; the owner's "Next" puts the phone's shell first, and the leftover database is unreachable, not a leak of data to anyone.

## D67. ADR 172 decision 3 as built: Back's history entries counted from the state

- **Question:** decision 3 says each thing Back closes adds a history entry when it opens and removes it when it closes another way. How is that kept true across every way things open and close (keys, controls, the palette, a sync, a queued key), and what is Back's command?
- **Picked:** the entries are never pushed by the code that opens something. The store counts, from its state, how many things Back would close one by one (`backDepth`: the list over the views screen, each overlay of `OVERLAYS` open, Settings under a view editor opened from it, an open "⋯" menu), and one module (`syncHistory`) keeps the browser's entries at that count after every change: it pushes when the count rises, goes back (`history.go`) when it falls, and waits for the browser's answer before the next step. A back the person made (a swipe, the browser's button) runs *Back* once per entry it went back, in the queue; forward is undone. *Back* is a command, `app.back`, phone only: "‹" on a task's screen runs it (it goes back in the history, so the swipe and the button are one path); "‹ Views" keeps `view.showViews`. Back over the view editor with changes asks first ([UI-67]); Esc keeps the desktop's meaning. The "⋯" menu's open state moves into the store (`state.menu`) so Back can close it; right-click and long-press menus (reka's own state) get theirs with the long-press unit.
- **Why:** a count derived from the state can't drift from what is open, however it opened, where an entry pushed at each opening needs every path to remember it (lesson 7); the browser's history is asynchronous, so one owner serialises it.
- **Amended (the owner, 2026-11-03, in conversation, B-108):** forward is undone but in one case: on the views screen, nothing open, it brings back the list of the view shown as open. The owner's iPhone showed why: iOS's swipe from the right edge drew the view, then the undo took it away, and no swipe could bring a view back.
- **Amended again (the owner, 2026-11-23, in conversation: "Yes, amend that decision"):** forward brings back what the person's Back closed wherever that is safe: a Settings screen at any depth, a task's screen, Help (its screen or its pane), the Trash, and a view's list, as above. A dialog or question, the view editor (its Back may have discarded changes or asked), a picker, a field being edited, the selection mode and a "⋯" menu are still undone. Like a browser's forward, it brings back only what the last Backs closed, with nothing opened or changed since: each Back remembers what was open after it, and a forward finding anything else undoes itself and forgets the rest. The owner's iPhone showed why: Settings → Notifications, swiped back to Settings, then a swipe from the right edge drew Notifications and took it away.

## D68. The phone's sizes within ADR 111's scale

- **Question:** ADR 111 holds every text role to a step of the type scale. The phone's screen title is 36px (the mock), between the steps 34 and 38, and [UI-32]'s floor for a field's text (16px, below which iOS zooms in) isn't a step at all. A new role outside the scale, or the scale changed?
- **Picked:** a step of 36px (`--type-10`; 38px becomes `--type-11`), which the phone's arrangement gives `--text-screen-title`; and one other form a text role may take, a step with the phone's floor, `max(<step>, var(--field-text-min))`, which `design.test.ts` allows and nothing else. On the phone `--text-ui` and `--text-body`, the roles fields take their text from, take it.
- **Why:** the title is a size the mock fixes, so it is a step like the others; the floor isn't a size of its own but a minimum on one, which must hold at any text size ADR 184 sets, so a step can't carry it.

## D69. ADR 184 as built: what the text size scales, where its default is written, and two units

- **Question:** decision 3 scales `--row-check`, the row's checkbox column, with the text; but that length is the row's padding, the chevron's 16px gutter and the 10px gap, none of which scale, so a scaled one would start the drop line and Join's hint off the checkbox. The default (17px) is core's to decide, but the stories and the visual snapshots draw without the app. And is it one unit?
- **Picked:** `--row-check` stays as it is (the checkbox doesn't move: icons and gaps keep their size). The type steps are rounded to whole pixels as the lengths are, so text is drawn at whole sizes. The factor is named `--title-scale`, from `--title-size` (`--text-…` names the font roles, which `design.test.ts` holds to the steps). `tokens.css` holds the default as `--title-size: 17` (what the stories draw at), and `design.test.ts` holds it equal to core's `TEXT_SIZES.default`; the app always sets `--title-size` on the root, to the kept size or the default. Two units: the setting, its scale, and *Larger text* and *Smaller text* first; the panel, Settings → General's row and *Text size…* next.
- **Why:** scaling a column whose parts don't scale misaligns what it lines up; one number in CSS for the stories, held to core's by a test, is a guarded copy rather than a second owner; each unit stays reviewable, and the snapshots change once, in the first.

## D70. R-260: the phone's 16px floor on a field's text only

- **Question:** D68 floored the roles fields take their text from, `--text-ui` and `--text-body`, on the phone. Those roles also size task titles, controls, links and toasts, so at a text size of 13–15px the phone drew titles at 16px while [UI-94] says the setting is a title's size. Floor all text on the phone (and say [UI-94]'s useful range there is 16–24), or a field's text only?
- **Picked:** a field's text only, as [UI-32] says: three field roles (`--text-field`, `--text-field-ui`, `--text-field-phrase`, equal to `--text-body`, `--text-ui` and the phrase's step on the desktop), floored on the phone; every field that takes text names one (the shared `.form-control`, the entry row, the palette, the quick filter, a task's notes and property values, the flag, Settings' selects and name, the view editor's text). `design.test.ts` allows the floored form on `--text-field*` roles only, and the phone's field guard runs at 13px as well as at the default. R-259 in the same unit: the phone's row height is floored at `--hit-min`.
- **Why:** the setting then means what [UI-94] says on every device, and iOS's zoom, the floor's one reason, concerns fields alone; a guard measuring every field at the smallest size catches a field left on another role.

## D71. [UI-88] as built: one place for every dialog, the page under the insets, the sheet on the keyboard

- **Question:** ADR 172 decision 5 makes every dialog a sheet on the phone. Six dialogs each wrote their own place (`position: fixed`, `top`, centring, width, padding); where does the sheet's go? The safe-area insets are 0 unless the page covers the screen (`viewport-fit=cover`), and then everything must keep clear of them, not just the sheets. And iOS doesn't resize the page for its keyboard, so a sheet at the bottom with a field (Join, the palette, a picker) would sit behind it. Do the phone's sizes reach the sheets' controls?
- **Picked:** `.modal-dialog` owns the place in both arrangements; a dialog says only how far down (`--dialog-top`) and, if not the usual, its width and padding, so the phone's rule overrides one place. The page covers the screen (`viewport-fit=cover`); `#app` is padded by the four insets (`--safe-…`, from `env()`), the banners sit under the top inset, the toasts above the bottom one, and a sheet pads its sides and bottom. The app keeps `--keyboard-inset` on the root from the visual viewport (`apps/app/src/keyboard.ts`), and the sheet stands on it, its bottom inset dropped while the keyboard covers it. On the phone, the plain buttons, a dialog's buttons, form fields, a list's items (pickers, menus, the completion list) and the calendar's days and arrows are `--hit-min` tall, by tokens, which `smallTargets` found short on every sheet; the calendar's columns are equal (`table-layout: fixed`). `smallTargets` takes `within` (a sheet's controls, not the screen under its backdrop) and `scroll` (each brought into view first), and allows half a pixel, a scroller's fractional position.
- **Why:** one owner of a dialog's place is what lets the phone's arrangement change it once, the R-204 class ADR 172 chose against; padding the root keeps every screen clear of the insets without each screen knowing them; the visual viewport is the only measure of iOS's keyboard a page has. The keyboard and the insets can't be emulated here: the e2e test sets the tokens as an iPhone would, and ADR 175's measurement on the owner's iPhone checks the real ones.

## D72. R-267 and R-273: one least press height on the phone; a toast stands on the keyboard

- **Question:** R-267: four fields copy `.form-control`'s look at heights of their own (a task's flag 28px, Settings' 34px, a tag's 36px, a property's 40px), under 44px on the phone. Make every field 32px, as `.form-control` is, or keep each height on the desktop? R-273 (the scoped review's open question): while the on-screen keyboard is up, a toast is drawn behind it; should it stand above the keyboard, as a sheet does?
- **Picked:** each field takes `.form-control` and keeps its desktop height by saying its own `--field-h`; `.form-control` is `max(var(--field-h), var(--press-min))`, and `--press-min` (0 on the desktop, `--hit-min` on the phone) is the one least height a finger presses, which `.list-item` and the text size slider read too (it replaces `--list-item-min-h`). The toast stands above the keyboard: `--screen-bottom`, the larger of the bottom inset and the keyboard, which the toast and the sheet's padding read; [UI-88] says so.
- **Why:** one owner of a field's look without redrawing four desktop screens nobody asked to change; a field's height on the phone is then decided in one token. A toast's *Undo* behind the keyboard can't be pressed, the same reason the sheet stands on it.

## D73. R-270: a chosen 17 stays a choice

- **Question:** *Default* was disabled while the size equals the default, 17px, so a device that chose 17 couldn't forget the choice, and would keep 17 if a later version changed the default (ADR 184's "Revisit if"). Should a choice of 17 count as the default (`settings.textSize` writing nothing kept for 17), or stay a choice that *Default* forgets?
- **Picked:** a choice. `DeviceValue<T>` says whether a value is kept (`chosen`), and *Default* is enabled while one is, 17 included; [UI-94] says so.
- **Why:** identity by a value that can repeat is what §3 rules out ("Tell whether something changed"); the person who moved the slider to 17 chose it, and *Default* is the one control that says "follow the default", so it should stay pressable until it has been pressed.

## D74. [UI-87] Settings as screens on the phone, as built

- **Question:** [UI-87] makes Settings a list of its sections, each a screen, and a list section's items screens over it. Where is "which Settings screen is on top" held, and how do Back, Esc, the keys and the view editor's return treat it? A tap selects a list's item; so do ↑ ↓: do both open its panel? The phone's Settings showed controls under 44px (B-70): the property panel's options (two stacked arrows in a 46px row), its toggles, the list's links, and the panel's contents squashed when taller than the screen. And the storage banner ("This window can't store data permanently"), placed over the page, covered the bar's "‹".
- **Picked:** `settings.phoneScreen` in the app state (`sections`, `section`, `panel`): `open` with no section shows the sections, with one that section; a click on a list's item selects it and then, on the phone, shows its panel (`opensPanel`, queued after the selection), ↑ ↓ only select; a property just made shows its panel; when the shown item goes (deleted, here or by a sync) the screen goes back to the list (`shownItemGone`, which the lists' cursors call when they choose another by themselves; a tag's rename here keeps its panel, a merge by rename too, showing the tag it became; review F1 of a143e85), and ↑ ↓ act on the phone only on a list's own screen (review F1, F3 of 8e79ece). Back closes one Settings screen at a time (`backDepth` counts them, and the ones under the view editor opened from a view's screen, which it comes back to); Esc closes Settings whole, as on the desktop ([UI-87] says it does there what it does on the desktop). `SettingsList` and `SettingsPanel` draw themselves or not from what Settings provides (`settings-part.ts`), so the three list sections follow without a prop each. Below 560px the property panel's fields stand one under another, its title's usage wraps, and an option's row is two lines (its label and count; its colour, ↑ ↓ and Remove), each control `--press-min` wide and tall; a panel's contents keep their height and the panel scrolls (which also gives the desktop's *Edit view…* its full height back). On the phone the storage banners push the screen down, as the update banner does. `smallTargets` scrolls a control's whole press area (its label) into view.
- **Why:** one state field read by Back, the history count and the component keeps the stack in one place, as the rest of the phone's stack is; Esc's meaning stays the desktop's, as the spec says, while Back, which the gestures reach, goes a screen at a time as iOS does; a key that moves a selection shouldn't change screens under the person. A layout by the container's width is ADR 172 decision 4's way, and a banner over the bar would hide the one control that leaves the screen.

## D75. [UI-25] The quick-add sheet as built

- **Question:** the entry row's text, keys, placement and ending live in `TaskList.vue`. A sheet of its own would copy them (R-204). How do *Add*, *Add another*, Back, `Esc`, a tap outside and the keyboard's return behave; how does each recognised part get its *Keep as text* (the summary line lists values, not the typed parts); and where does the floating + sit?
- **Picked:** on the phone the entry is always the sheet: `TaskList` leaves the entry row out of the list and draws `QuickAddSheet` (a `.modal-dialog`, so a sheet above the keyboard, [UI-88]) holding the same `EntryField`, text, keys and handlers. *Add* is Enter's path (creates and ends), *Add another* the add-another key's (creates, empty again); both are disabled while nothing would be created. Back and `Esc` end it as they end the entry row (nothing typed is kept); a tap outside ends it keeping a typed title, as a click outside the entry row does; Enter on one of its buttons is that button's. `EntryField`'s `touch` (OQ-26 (a)): a tap never keeps a part as text; under the summary line, one *Keep "…" as text* per part read now, after which the focus goes back to the text. The floating + (`task.new`, `--fab-size`, 56px) sits at the bottom right above `--screen-bottom`. The completion list is placed within the visual viewport (`shownViewport`, B-71).
- **Why:** one owner of the entry, drawn in two places, is ADR 172's rule; the buttons are the keys' own paths, so they can't disagree with them; a part per button is what the person typed, which is what *Keep as text* acts on ([CMD-41]). The focus a programmatic `focus()` gives after the + may not raise iOS's keyboard; ADR 175's measurement on the owner's iPhone checks it.

## D76. [UI-88] [UI-25] Where a toast stands on the phone: in the quick-add sheet while it is up, above the + otherwise (R-274)

- **Question:** the quick-add sheet is a modal: it hides everything outside it from a screen reader, blocks presses there, and stands on the bottom the toast stands on. So each *Add another*'s toast and its *Undo* couldn't be seen or pressed, and after *Add* a long toast covered the floating +. Should the toasts show over the sheet during a run of *Add another*, or wait until it closes? And where does a toast stand beside the +?
- **Picked:** on the phone a modal that stays open while its commands run hosts the toasts while it is up (`toast-host.ts`): the quick-add sheet, and a picker that stays open after a pick (each pick's toast, "Set tags" with its Undo; review F2 of a40da5d). On the desktop a toast still draws below an open picker ([UI-72], ADR 132's Q56 (a)), where ⌘Z undoes. The one toast stack is moved into it, above its contents, so it is seen, pressed and announced and covers nothing of it, with one live region and its holds released by the move (review F2–F4 of bc3b71d); elsewhere on the phone a toast stands above the +'s room (`--toast-gap` from `--fab-room`, which the list's end also reads). The toast's *Undo* is a finger's press on the phone (`--press-min`), reaching over the toast's padding. Undoing a task just added from the sheet leaves the row following a task no longer in the list; the row then goes where a new task on its level goes, drawn and created there ([CMD-29], one watch on the list in `entry.ts`; review F1 of bc3b71d), which a sync deleting that task also needed.
- **Why:** the desktop shows each ⇧Enter's toast and its *Undo* at once; waiting until the sheet closes would show only the last of a run, and drop the others' *Undo*. A toast drawn outside a modal can't be made reachable without making the sheet non-modal, which would give up the focus trap that keeps the sheet's keys its own (review of 66e33f7). Above the + rather than beside it, since a toast's text on a 390px screen doesn't fit the room left of the +.

## D77. [UI-83] [UI-26] The long-press menus on the phone, as built (B-67)

- **Question:** [UI-83] says a long-press on the views screen opens the view's menu *without* opening it, where the desktop's right-click opens it first (Q50): but the view commands act on the open view (`ctx.view`). [UI-26] puts a drag's results in the row's menu on the phone. And B-67: only the task screen's "⋯" had the store's open state, so Back passed over the other menus.
- **Picked:** on the phone `onViewContext` keeps the view pressed (`state.menuView`) and opens nothing; the sidebar's menu is built from the commands available for that view's target (`viewTarget`, as Settings → Views runs them, ADR 104) and its items run on it (`runViewMenu`), nothing once it has gone; `menuView` is forgotten when the menu closes. The row's menu on the phone has, after *Move to…*, Indent and Outdent and, in a manual sort, Move up and Move down among siblings, each where the registry offers it (`commandsOn`), as their keys are: Indent and Outdent whenever a task is selected, as Tab and ⇧Tab, their toast saying when there is nothing to indent under or out of (a tighter `when` would let Tab fall through to the browser on the desktop, and the drawn depth can't tell a flat view's subtask from a top-level task; review F1 of 0972351). `state.menu` names every menu (`task`, `row`, `view`, `trash`), each component passing its `ContextMenu` the store's `open` and reporting its toggles, so Back closes any menu first. The menus' items were already a finger's size (`.list-item`'s `--press-min`).
- **Why:** the target is the one a command already acts on for Settings → Views, so no command gains a second way to name a view; the registry's availability decides the phone's items, so the menu offers what the keys do; one field for "which menu is open" is what `backDepth` counts.

## D78. [UI-86] Key glyphs after a touch: the input mode's rule, where it gates, and Help

- **Question:** ADR 173 decision 7 says a key press shows the glyphs again; but an on-screen keyboard sends key presses too (typing a title on the phone fires `keydown`), so the first title typed would bring them back. Where is the mode held, and what does it gate: each formatter, or one `.key-glyph` class hidden by CSS? Help's pages show keys from the same formatter (`useKeyNotation`), which falls back to the raw notation when the formatter gives nothing.
- **Picked:** the rule is ui's (`glyphsAfter` in `key-hints.ts`, pure): before any input, shown where the main pointer is fine; a touch or pen press hides them; a mouse press changes nothing; a key press shows them unless it is one an on-screen keyboard sends into a text field (a character without ⌘, Ctrl or Alt, Enter, Backspace) or a modifier alone, or a key the browser can't name (`Unidentified`, `Process`, a composition). App's window listeners feed it (`input-mode.ts`, a ref, as `arrangement.ts` is the window's size). It gates at the source: the store's `keyOf` (menus, the palette's hints and ⌘1…9, the sidebar, every `CommandButton`), `KEY_OF`'s `keys:` (every dialog's `<kbd>` and tooltip, `useKeyHint`, a question's choice letter) and the drag's hint, each giving nothing while hidden, reactively, so an open dialog follows a key press; the entry row's hint (only keys) goes with them. Help's pages always show their keys, from their own formatter (`useHelpKeys`, `KEY_NOTATION`).
- **Why:** gating the formatter removes a glyph from a tooltip, a menu's text and an accessible name alike, which a class can't (`title=`, `aria-label`); a hidden key is `undefined`, the type each caller already handles for a command with no key. An iPad's hardware keyboard sends Esc, Tab, arrows and ⌘-combinations within moments of use, so the narrower rule costs it little, where the plain rule would make the phone show glyphs after every title typed. Help's pages are a reference to the keys: hiding them there would empty the page.

## D79. [UI-24] [UI-66] [UI-32] A view's screen's "⋯" and its press areas (B-70)

- **Question:** [UI-24] gives a view's screen "⋯" with *Edit view…*, *Quick filter*, *Undo*, *Redo* and the view's commands: do the header's quick-filter and view options buttons stay beside it, and the filter pill? *Undo* and *Redo* are available only with something to undo (`when`), but the undo history isn't reactive: does the menu list them always? B-70 measured each row's chevron and checkbox under 44px, and the 27px between their centres can't hold two 44px press areas; a row's tag chips are buttons under 44px, two side by side in a chip line.
- **Picked:** on the phone the "⋯" (`BarMore`, beside "‹ Views" in one bar) replaces the two buttons, which are its first items; the pill stays, [VIEW-04]'s "every view shows its filter". The items are the store's (`viewScreenMenu`, `menus.ts`): Edit view…, Quick filter, then Undo and Redo after a separator, then the view's other commands as the sidebar's menu has them, each where the registry offers it for the open view; Undo and Redo follow the history, whose availability the app reads through a tracked stack (`TrackedUndoStack`, `apps/app/src/state/undo-history.ts`); the menu's open state is `state.menu`'s new `'list'`. Back closes it first, as every menu. The row's lead on the phone widens by tokens (`--row-gutter` 28px, the checkbox's cell `--row-box` 30px; 16px and 18px on the desktop, where nothing moves): the chevron's press area runs from where the row's level starts (the row's padding, after its indent) to halfway across the gap, the checkbox's from there to the title, each 45px wide and `--press-min` tall, neither over the other; the checkbox is drawn 18px and the title starts 24px further right than before. A row's tag chip on the phone is drawn as text (`Chip`'s `plain`), not a link: a tap there is the row's; the task's screen's Tags row keeps the links, at a finger's size. The link itself takes `.text-button`'s reset (R-282).
- **Why:** the mock's bar has only "‹ Views" and "⋯", and a menu's items are a finger's size where two 30px icons aren't; the pill isn't a control, and the filter is the spec's to show. Undo shown when there is nothing to undo would answer with "isn't available"; hiding it is what the registry already decides for every other item. Two 44px areas need their centres 44px apart; widening the lead is the least room that gives it without a press on the title completing the task. A tag's 44px area would either overlap its neighbour and the title above, or make every tagged row a finger's height taller; the tag's tasks are a tap away on the task's screen.

## D80. [UI-85] [UI-84] The selection mode and a tap that opens, as built

- **Question:** ADR 173 decisions 1 and 4: a tap on a row opens its task's screen, and *Select* enters a mode in which a tap selects. Does the mode start from the task last opened (outside the mode the selection is the task a tap opened)? What does a tap on a row's checkbox do in it, and on its chevron? Where is *Done*? After *Complete* or *Delete*, the tasks acted on leave the list and [UI-48]'s reconcile selects the row that takes their place (review F1 of b0510f9), so the bar's next action would reach a task nobody chose: does the mode stay? What else ends it?
- **Picked:** the mode starts empty. In it a tap on a row or its checkbox toggles the task (the checkbox takes no press there: completing is the bar's); the chevron expands and collapses, a long-press opens the row's menu as before. *Done* stands in "⋯"'s place at the top right; the bar takes the floating +'s, with "N tasks selected", *Complete*, *Move to…*, *Delete* and *More*, its items the store's (`selectionBar`) as a menu's are, the four disabled with nothing selected. *Complete*, *Move to…* and *Delete* run on the selection and end the mode in the same job (`runThen`; a question or the picker they open keeps its pinned target, ADR 055; amended by D82: once a command on their target has changed data); *More* opens the pane for the selection on its screen and keeps the mode, which is the last thing Back closes on the list, after that screen (`OVERLAYS`' last entry). Opening another view, the views screen and the desktop's arrangement end it, each through one function (`selectNothing`). In the mode the reconcile moves only the cursor: a task that leaves the list (completed from its menu or the palette) leaves the selection, and nothing is selected in its place. The state is `state.selecting`, the commands `selection.start` (*Select*, offered only on the phone with the list itself on top: the context's `listShown`) and `selection.done` (*Done*), the context's `selecting` saying which. A tap outside the mode opens the task (`openRow`, as a double-click does on the desktop); the phone has no row editor, narrowing or drag by tap.
- **Why:** a selection that held the last task opened would be one nobody chose; a checkbox that completed in the mode would act on one task where the person is choosing several. Ending the mode with the action is what Mail and Files do, and it is the only way nothing stays selected that isn't shown. Back closing the mode after *More*'s screen keeps the selection the pane was opened on.

## D81. [UI-85] What changes the selection in the selection mode (R-287)

- **Question:** D80 kept the reconcile from selecting in the mode, but a long-press on a row outside the selection, ↑ ↓, a task made and the palette's task pick each still replaced the selection. [UI-26] says a long-press opens the row's menu "for the row pressed": in the mode, does that replace what was chosen? Does the palette's task pick end the mode, or open the task over it with the selection kept?
- **Picked:** one rule in `selectIn`: in the mode only a toggle changes the selection; every other select moves the cursor alone (↑ ↓ and ⇧↑ ⇧↓, a row's chevron, a task made, the reconcile). *Select all* still selects every task shown: it is the person's own choice. A keyboard in the mode chooses with *Select all* or leaves it (*Done*) for [UI-74]'s ⇧ keys: the mode is the touch path, and [UI-74] is the keyboard's. A long-press on a row outside the selection adds it (a toggle) and the menu acts on everything selected. Picking a task in the palette ends the mode (`selectNothing`) and opens that task alone (`openTaskNow`).
- **Why:** a long-press is a press the person made on that row, so the row is chosen, and dropping the others would lose a choice; a menu for the row alone while the bar acts on the others would be two targets on one screen. The palette's pick is "go to this task", like opening another view, which ends the mode; kept open, the pane would show the several tasks selected, not the one picked.

## D82. [UI-85] The selection bar's *Complete* says *Reopen*; cancelling its picker or question keeps the mode (R-289, R-290)

- **Question:** the bar's *Complete* reopens when every selected task is done, where the pane for several says *Reopen*: should the bar say so? *Move to…* only opens a picker and *Complete* may only ask [TREE-11]'s question, but D80 ended the mode as the bar's command ran, so cancelling either lost the selection: should cancelling keep the mode?
- **Picked:** the bar says *Reopen* when every selected task is done, through core's one rule (`reopensAll`, which the command and the pane read too, and `completeVerb`). The mode ends with the act, not its first step: the bar marks its target (`Target.endsMode`), which the picker and the question keep (ADR 055), and the first command on that target that changes data (the undo history's `version` moved) ends the mode in its job. Cancelling runs nothing on it, so the mode and its selection stay. D80's "end the mode in the same job" is amended so.
- **Why:** one command with two labels on one screen is two answers to one question; Mail and Files, D80's own reason, keep the selection when *Move* is cancelled. The mark on the target needs no second path for each picker or question: whatever runs on the pinned target ends the mode, and nothing else does.

## D83. [UI-90] ADR 175 decision 5's reconnect on shown, which Evolu 8.23 can't do (review F1 of 8d97d55)

- **Question:** decision 5 says sync, if it isn't *Synced*, reconnects at once when the app is shown again. Evolu's socket has no way to skip its back-off (at most 30 s): its `reconnect()` does nothing while it waits to retry, and a transport released and claimed again within 3 s keeps the same socket. Build it by releasing, waiting out Evolu's private 3 s idle window and claiming again, or leave it?
- **Picked:** leave it, B-76 until Evolu offers a reconnect-now: the workaround leans on a constant inside Evolu that an upgrade can change silently, and gains at most about 27 s over the back-off it would skip. ADR 175's as-built section says so; the CHANGELOG and the owners map claim nothing of it.

## D84. [UI-90] Text kept while hidden, when the app has several windows (review F1 of 50b8561)

- **Question:** LocalState is shared by the app's windows on a device (ADR 167), so one kept slot let a second tab, opened or reloaded while the first still held its text, bring that text back too (two tasks), and let a window hidden later overwrite the first's. Keep one slot, or one per window?
- **Picked:** one entry per window: each window has an id for its page's life and holds a Web Lock named for it while it lives (`page-life.ts`); hidden writes its own entry, shown forgets its own, and a start brings back only what windows whose lock is free have kept (they have gone: a reload, or iOS ending the app), the newest that may, dropping the rest.
- **Why:** a window that is still open holds its own text in memory, so only a gone window's text can need bringing back; the lock is what the browser already releases when a page goes, so no timer or guess decides it.

## D85. [UI-90] Where kept text comes back when its place has left the view (review F2 of 50b8561)

- **Question:** ADR 175 says kept text comes back where it was. A new task's title kept only its parent, so it came back at the parent's first child or the list's end, and a parent filtered out of the view meanwhile drew the entry row at the end while its task went under the hidden parent. What of a row edit whose task the view no longer shows?
- **Picked:** a new task's title keeps its place too (first, last, or after a task, as the entry had it: review F2 of a0302c9): it comes back there; the task it followed gone from the view, at the end of its parent's tasks; its parent gone, at the end of the list's top level, so its task lands where its row is drawn. A row edit whose task the view no longer shows isn't brought back. [UI-90] says both.
- **Why:** the text is kept in a place a person can see; a row edit has no row to reopen on, and opening the task's screen instead would put the text in a different field from the one it was typed in.

## D86. [UI-88] [UI-84] The installed app's status bar, and the phone bar's back control (the iPhone check's L1, L2)

- **Question:** in the installed app the top bar ("‹ Views", "⋯") looked half under the status bar, its top half blurred (L1); a task's screen's "‹" was "comically small" (L2). The page covered the screen (`viewport-fit=cover`) with no `apple-mobile-web-app-status-bar-style`, and the press area of "‹" was already 44px: its drawing was the text glyph "‹" at a heading's size.
- **Picked:** the page names `apple-mobile-web-app-status-bar-style: default`: a solid status bar in the system appearance's theme colour (`theme-color`: the app's own theme choice doesn't reach it yet, B-79), the page below it, its top inset 0 (the safe-area padding stays for the notch's sides and the home indicator). "‹" is a drawn chevron (`BarBack`, `--bar-chevron`: 1.6 times a heading's size, scaling with the text size) in every phone bar, its words beside it ("Views", a Settings screen's name); a control that is the chevron alone is named by its command's title.
- **Why:** under a see-through status bar, iOS 26 draws a blur about 40pt deep below the bar over a standalone web app's page, which CSS can't turn off; several projects' device tests on iOS 26 found the solid style puts the page below the bar (and avoids WebKit bug 301108, the page sized a status bar short). The owner sees the haze exactly so. iOS reads the style when the app is added, so the installed app must be removed and added again. A glyph's size is the font's; a drawn chevron is as tall as the bar's capitals, as iOS's own back control.

- **Amended (the owner, 2026-10-31):** on iOS 27.0.1 the solid style leaves the haze (the app re-added), so the page names no status-bar style; that left the haze too (the owner, re-added), so an iPhone's installed app, held upright, leaves 40px under the top inset (`--top-haze`), its own background, above every bar, banner and sheet: other projects' iOS 27 reports put the haze about 40px below the status bar (one measured a band ending about 100px down on a 393pt screen whose inset is 59), not measured here; on the owner's iPhone 40px cleared the controls with room to spare, so about half, 20px (the owner, 2026-10-31: an estimate), and the token is the one number to change. The root is marked from the one reading of the platform and of being installed (`markHazedTop`, review F1 of 7275521): an iPhone's installed app in any browser; not a Safari tab (unhazed), an iPad (not seen hazed; the owner uses it in Safari) or an iPhone sideways (no status bar). No opaque strip of the page's own (the owner: a hack).
- **Amended again (the owner, 2026-11-19):** the room is 28px: 20px left the view's name, in the bar since ADR 193, hazed at its tall letters' tops ([UI-88], 1ecd0cc).

## D87. [UI-88] [CMD-31] A picker drawn before its lists load; the palette's highlighted first item (the iPhone check's I1)

- **Question:** quick find opened the palette without the keyboard (I1): it was drawn only after every task was read. Drawn first, it shows its commands at once and its tasks a moment later: may a pick land meanwhile, and on what? And the owner saw "New task" selected as it opened.
- **Picked:** a picker is drawn as its command's job starts, its lists (the palette's tasks, *Move to…*'s targets) emptied and loaded after; another picker's lists are never shown in it meanwhile. While they load the picker says so (`pickerLoading`), and a return pressed then waits and picks the top match of the lists loaded (review F1 of 9ec6b09: a return picks from what the list shows at the press, so it would have picked a command for a task being typed); a tap on an item shown is the person's own choice. The first item stays highlighted: it is what the keyboard's return picks, as on the desktop ([CMD-31]).
- **Why:** iOS raises the keyboard only for a focus given within the tap; the field was focused only after the read's round trip to the storage worker, outside it (its length on the iPhone wasn't measured). A held return can't pick from a list not yet in, and an empty list for a moment shows nothing wrong. Dropping the highlight on the phone would make return pick nothing, or a different thing than the desktop.

## D88. [UI-87] [UI-21] [UI-32] Where the view editor's side column goes below its filter; a row's tags under a finger (the iPhone check's L3, W2; B-78)

- **Question:** [UI-87] puts the editor's side column (the live preview, the rules, Save) below its filter on the phone, but it was never built: the phone drew both columns, the filter 96px wide (found by L3's new screen test). The owner's iPad upright shows the same squeeze (W2). Below what width? And B-78's tags as text "under a coarse pointer": how does the list learn of the pointer?
- **Picked:** below 1000px of editor width (a container query on the editor, so the phone, an iPad upright or sideways beside the sidebar, and a narrow window alike) the side column goes below and the editor scrolls as one; under 600px the sides take a row's padding; the filter's conditions and, under 720px of filter width, Layout's fields wrap. The pointer is followed beside the arrangement (`windowPointer`, `arrangement.ts`, reactive like `windowKeyGlyphs`), and the list draws a row's tags as text when the arrangement is the phone's or the pointer a finger.
- **Why:** the filter needs about 560px for a condition's three fields, and the side column is 440px: under about 1000px one of them is squeezed. Measured by width, not by device, so a window narrowed on the Mac gets it too. The pointer kept apart from the arrangement leaves the store's fakes unchanged; only the list's drawing uses it.

## D89. [SYNC-24] [UI-76] The sync check's interval, and its brief *Syncing* (ADR 185)

- **Question:** the owner set the direction (find a dead connection on wake, when shown and online; no green while changes wait unanswered; "last synced" from the last exchange). How often while the app stays shown? And a check is a request: the dot reads *Syncing* until it is answered, every time.
- **Picked:** every 5 minutes while shown, none while hidden (back online while hidden waits for shown); the *Syncing* of a check's round trip shown as it is.
- **Why:** 5 minutes bounds a stall at about 6½ minutes on a Mac left open, for a request of a few hundred bytes; hidden, nothing is sent, so a phone in a pocket costs nothing. Hiding *Syncing* for short rounds would hide every change from another device too, and the rule is no green while a request waits.


## D90. [UI-05] [UI-03] What gives way when the sidebar and a pane squeeze the list, or Settings' own columns (the iPad check's W1, W3)

- **Question:** upright, an iPad's sidebar (248px) and a pane (408px) leave the list 88px on an iPad mini (744px) and 178px on an 11" (834px). One should give way: the sidebar hidden, or the pane over the list. At what width?
- **Picked:** the sidebar hides while a pane is open, when the window is under the sidebar, the pane and a list of 320px (976px); it comes back as the pane closes. Measured by the window's width (a container query on the shell), not by device, so a narrow Mac window alike. Upright the list is 336px (mini) and 426px (11"); sideways both keep the sidebar (1133px: the list 477px; an 11", 1000px: 344px).
- **Why:** the pane is what was just asked for, and the list beside it is what it is about (the row selected, the next one a key away), while the sidebar is a place to go next: the views stay a key away (`⌘1`…`⌘9`, the palette), and the pane's × or `Esc` brings them back. A pane over the list would cover the rows it is about, at 744px all but 88px of them; a new control to hide the sidebar would be a second way to do what closing the pane does. 320px is a row's title with its chips cut short, as the narrow list already draws ([UI-56], under 560px). Dropping on a sidebar view needs the pane closed first at those widths. Settings is the same squeeze (W3): at 744px it had 496px for its list (262px) and a panel, the panel 176px inside its padding, and its fields ran past the edge; the sidebar gives way to it too (`data-wide` on a screen that draws two columns), and × or `Esc` brings it back. Its tabs wrap rather than run past the edge, and Properties' three fields keep to their columns (`minmax(0, 1fr)`: a type's longest option had widened its column past the edge at every iPad width).

- **Amended (the owner, 2026-11-01, in conversation; the iPad check's W1 again):** on a 13" iPad Pro upright (1032px) the sidebar stayed beside a task's pane and the list was 376px, squeezed. The sidebar gives way upright on every iPad and stays sideways; the same by window width on the desktop. The cutoff is the sidebar, the pane and a list 444px wide: 1100px. Sideways an 11" (1194px) and a 13" (1376px) keep it, the list 538px and 720px; an iPad mini sideways (1133px), 477px.

## D91. R-304: where the windows' lock for kept values lives

- **Question:** R-304 asks one read-change-write for kept values, under the windows' lock, "injected as `OneAtATime` is now" (the page's `PageLife.oneAtATime`, a lock named `kept-typing`), or "one lock for the windows' LocalState". Injected, three more app sections (loading, sync, keeping) take the page's lock beside their `localState`.
- **Picked:** the lock is `LocalState`'s own (`oneAtATime`, storage's interface): in the browser a Web Lock named for the database (`<database>:local-state`, from Evolu's lock manager), in memory a queue shared by every store on that state. Core's `updateLocal` takes the store alone; the page's lock goes.
- **Why:** the lock guards what `LocalState` holds, so its owner holds it (rule 1); a store without one doesn't compile, so no caller can skip it (lesson 2); named for the database, two accounts' values don't wait on each other, and the agent's replica (Phase 6) gets the same rule from its own lock manager.

## D92. ADR 186's numbers: the growth allowed from 1,000 to 10,000, the sweep's slowdown and its longest task, the per-action ceilings

- **Question:** the owner accepted the four checks for hidden slow work (2026-10-31) and left their numbers to the delegation.
- **Picked:** from 1,000 tasks to 10,000, a path in `test:perf` may grow at most 25 times; `perf:sweep` runs Chromium slowed 4 times, and fails on a main-thread task over 200 ms; the per-action ceilings (queries per job, rows drawn after one) are the most the suite measures, with room, written here when measured.
- **Why:** 10 times more tasks make linear work about 10 times slower and quadratic work about 100; 25 lets a linear path's fixed costs and noise through and fails a quadratic one by a wide margin. Mac WebKit runs about as fast as the owner's iPhone and Chromium about twice as fast (the speed checks, 2026-10-23), so Chromium at 4 times slower is an iPhone with margin. 200 ms is where a tap reads as ignored, under the owner's speed bar of about 500 ms for what is worth fixing. Ceilings measured, not guessed, so they fail a change, not today's suite.
- **Measured (2026-11-01, at 3ad57e6 with the counters):** the end-to-end suite's 4,366 counted jobs (all projects, the built app): at most 49 queries (*Show the changes*, the refresh after a change; next 38, a new task) and 60 rows drawn (the same refresh; a view opened draws 30), at the fixture's 40 tasks and `large-list.spec.ts`'s 2,000 alike. The ceilings: **75 queries, 90 rows** (`JOB_CEILINGS`, `apps/app/src/job-ceilings.ts`): half again for room; a query per task adds about 40 at the fixture's size, and the iPhone check's P3 drew about 900 rows. No job needed an exception.
- **The sweep's first run (2026-11-01, the Mac under outside load, load average about 27):** 55 commands in the desktop's arrangement and 57 in the phone's, at 10,000 tasks, Chromium 4 times slower. Over 200 ms: *Move to…* (565–740 ms: its list decoded every open task, about 310 ms in Node; fixed by reading id and title alone) and, once, *New subtask* (244 ms on the desktop, 0 in the phone's run and under 200 in the next: the load, to watch at the next sweep); most others 120–195 ms. An earlier run undid the import's toast before its first command, so it swept an empty list and read 0 ms throughout: the sweep now undoes only what each command itself offers, and times that undo and its redo as steps of their own.
- **After the fixes (48fec02, load average about 5):** every palette command reached or excused in both arrangements (81 and 84 steps timed). Desktop: the longest 204 ms (*Delete task*'s undo), most 130–175 ms; *Move to…* no longer among them. Phone: *Move to…* still 671 ms (B-87). The ceilings found the Trash's reads growing with its size, 117–405 queries a job (B-86).
- **With B-85's contexts (2026-11-02, at 4cb55c4, the Mac quiet: load average about 1):** desktop and phone. Over 200 ms: *Complete* on every task selected **2,803 ms / 2,892 ms** (one job of 39,395 queries: `completeTasks` reads each id, `completionQuestion` walks below each), its undo and redo 235–244 ms (desktop); *Empty trash* with 1,000+ in the Trash 459 / 509 ms, its undo and redo 332–354 ms; *Tags* and *Priority* on every task selected 449–459 ms; *Delete* on every task selected 257 / 481 ms (202 queries in a job); *Set due date* on one task 683 ms on the desktop once (under 140 in the phone's run: to watch). *Select all* (R-319's summary, 10,000 tasks) is not among the 15 longest (under about 140 ms). On one task every step is at most 169 ms: the phone's 214–234 ms of the loaded run were the load. B-85's fix follows these.

- **After B-85's Complete fix (2026-11-02, at 920d025, load average about 2):** *Complete* on every task selected 480 / 284 ms (desktop / phone; 2.8 s before), 101 queries (39,395 before), its undo and redo 212–229 ms. Still over 200 ms in both runs: *Tags* and *Priority* on every task selected 437–446 ms (their pickers opening), *Empty trash* of 1,000+ 425–429 ms (undo, redo 322–338), *Delete* on every task selected 239–243 ms (202 queries). Once each, on one task, not in the run before (the Mac settling after its upgrade, to watch): the desktop's *Mark processed* undo 446 ms and *Edit in the row* 267 ms; the phone's *Delete forever* 1,031 ms and *Move to…* 614 ms (B-87).
- **With the scoped review (2026-11-02, at c24b186, after R-316 and R-321; load about 2):** the same steps over 200 ms, none new: *Tags* and *Priority* on every task selected 452–462 ms (their pickers), *Empty trash* of 1,000+ 441–467 (undo, redo 340–350), *Delete* on every task selected 261–447, *Complete* on every task selected 291–298 (its undo 444 once on the desktop, else 222–228); on the phone *Move to…* on one task 669 ms (B-87). One task's steps at most 173 ms.
- **B-87's cause and fix (2026-11-02, the 75th session, load about 2):** *Move to…*'s own work was about 100 ms; the rest was a major garbage collection inside its step (about 580 ms of 1,430 busy), the heap steady at 60 MB (no leak; with a collection forced before each step it was under 143 ms). Its 10,000 tasks went into the store's deeply reactive state, a proxy each per open. Held raw (`markRaw`, with the view's outline and the Trash's items, each replaced whole): *Move to…* under 126 ms on the phone in the same sequence, 671 with the fix reverted. The phone's *a task*, *nothing selected* and *every task selected* contexts after it: on one task every step at most 134 ms (*Delete* 119, was 160–270); B-85's steps unchanged (*Tags* 445, *Priority* 443, *Complete* 307, *Delete* 264 ms on every task selected).
- **What the sweep doesn't see (the same day):** a step timed from the pick to the queue idle: *Complete* on every task selected about 8 s, *Delete* 18 s, their undos 8–18 s, unslowed alike (the storage worker isn't slowed). Of *Delete*'s, 7.7 s were queries, 6.8 s of them one: `listTrash`, whose walk down (`walkDown`) compared each child with its parent's row joined by id (`c.deleted_at IS pt.deleted_at`), quadratic on Evolu's tables (13 times from 1,000 tasks to 4,000; the stand-in plans it well: 20 ms there; the live walks, without that comparison, stayed linear); the walk now carries the parent's `deleted_at` and reads nothing of it: `listTrash` 6.8 s → under 30 ms, *Delete* 18 → 11.4 s, its undo 18 → 10.8 s. The rest is Evolu applying the batch, about 1 ms a row as the import (B-85); `perf:sweep` timing the queue's wall is proposed (B-94).
- **R-342's lead (the same day):** *Tags* and *Priority* on every task selected spent about 310 ms of their 450 reading the selection's summary again (10,000 rows decoded): the picker takes the held one when it was read for its target. Now 40–67 ms from the pick to the queue idle, no main-thread task over 50 ms, desktop and phone.
- **B-102's split of a bulk write (2026-11-03, the 78th session, at 8e9e37c):** one batch updating every one of 10,000 tasks, Evolu's own `mutate` timed in the built app: one column 3.2 s in Chromium (0.33 ms a row; two columns 3.6 s, four 4.3 s; each round slower as the history grows: 4.2 s on the next), 0.33 s in Node on a file (0.03 ms a row). WebKit in Playwright has no OPFS, so its 0.4 s is the in-memory database, not a file: not comparable. The page's main thread idle throughout. Inside Evolu's worker, by statement: the history's inserts 1.42 s (20,000: the column and the `updatedAt` time row every change stores), the time row's recompute 0.88 s (four seeks a row), commits 0.50 s, the guarded upsert 0.34 s, the sync index's skiplist 0.10 s; by V8's profile 1.85 s of 3.8 s in the OPFS pool's reads and writes (a 16 MB page cache over an 86 MB encrypted file). Ours: `updated_by` is about 12% (the second column), and undo's signature (§4 rule 9): kept. With the worker patched, only in the test: a 128 MB cache −20%, the journal in memory −39% (not crash-safe), WAL not taken, `synchronous=off` nothing. Evolu 8.26.0 leaves this path unchanged. Outcome: no cut of ours; a question for Evolu, drafted in `docs/reviews/2026-11-03-b102-evolu-question.md`, posted once the owner agrees.

- **The sweep at Phase 6's end (2026-11-14, the 103rd session, at d492091, load about 4; its limit 500 ms at 4 times slower since that day, the owner's speed bar):** both arrangements passed, 136 commands on the phone. No judged step over its limit; the longest were the steps excused for writing every task (B-101): *Empty trash* of every task 512 ms, *Inbox*, *Someday*, *Mark processed* and *Complete* on every task 381–410 ms; from the pick to the queue idle those writes took 17–22 s at 4 times slower, about 5 s in use (B-94's, unchanged). No profile kept (none over its limit, R-416).

## D93. [CMD-55] The keys of Collapse all and Expand all (ADR 188's proposal, review F4 of 1e84525)

- **Question:** ADR 188 proposed `⌥⌘←` and `⌥⌘→`, "checked against the registry's keys". On macOS Chrome and Firefox take them for the previous and next tab, so in a browser they never reach the app.
- **Picked:** `⇧←` and `⇧→`.
- **Why:** free in the registry (`⇧↑` `⇧↓` extend the selection; `⇧←` `⇧→` had nothing) and in the browsers; beside `←` `→`, which collapse and expand one task, so the pair reads as "the same, for all"; in a text field they select text, as `notEditing` keeps them there.

## D94. Q111 (R-317): a task and its subtask dropped together on a view whose rule sets the parent

- **Question:** dropped together (or *Move to…*) on a view whose rule sets the parent (a pinned task's view, `under:X`), does the subtask stay under its dropped parent, or take the rule itself and land directly under X ([DROP-11]'s "each task individually", as the code did)?
- **Picked:** it stays under its parent: only the topmost dropped tasks take a rule that sets the parent; every other rule applies to each task as before.
- **Why:** ADR 081 decision 5 (accepted) already says a selected task whose ancestor is selected moves with that ancestor, not on its own; *Move to…* a task does so (`movingBlock`), and one gesture with two outcomes is the class R-317 names. Flattening a branch the person chose whole is a loss they would have to undo by hand.

## D95. Q115, Q116 (R-318): [UI-27] and [UI-91] before the owner's week

- **Question:** build the phone's weekday deadline chip ([UI-27]) and export through the share sheet ([UI-91]) before the week, or move them to a later phase?
- **Picked:** both built now, as specified. The share sheet is asked when the file is saved, and a share iOS refuses (the export is read before it, and iOS wants a share within a tap) downloads the file instead; the person closing the sheet is no error.
- **Why:** both are Phase 5's own IDs, and `phase:exit` refuses the exit without them. The week starts with *Erase…* on the iPhone, whose *Export first* is the one safety copy before a destructive step, and a download in the installed app is what [UI-91] exists to replace. The fallback keeps the file whatever iOS decides about the tap.

## D96. Q109 (R-316): what a press means on an iPad under a finger, in the desktop's arrangement

- **Question:** which of the phone's touch meanings apply on an iPad held in the hand (the main pointer a finger, the window wide): (a) the selection mode ([UI-85]); (b) *Indent*, *Outdent*, *Move up*, *Move down* in the row's long-press menu ([UI-26]); (c) a tap opens the task ([UI-84]), or a double tap as now; (d) a tap in the entry row's text places the caret (OQ-26 a); (e) the swipe; and does a finger press in the desktop's arrangement drag, or scroll?
- **Picked:** the arrangement (`phone`) decides the layout; the main pointer (`finger`) decides what a press means. Under a finger in either arrangement: (a) the selection mode, with its bar at the bottom of the list's column where the floating + was; (b) the four moves in the row's menu; (d) a tap places the caret, as the quick-add sheet's does; a finger's press on a row scrolls, never drags (a mouse's or trackpad's press on the same iPad still drags, by the event's `pointerType`). Not taken: (c) outside the selection mode a tap on a row selects it, as on the desktop, and a double tap opens it, as now; (e) no swipe in the desktop's arrangement. Both go on the owner's iPad check: if a double tap doesn't open a task there, or a swipe is missed, they follow the finger too.
- **Why:** the reviewers' recommendation, and the one rule that leaves an iPad without a keyboard a way to every result: selecting several, re-nesting and reordering had none. A press that drags under a finger fights the scroll the browser expects (no `touch-action`, `pointercancel`), and its results are all in the menu now. The desktop's arrangement keeps its side pane, so a tap that selects shows the task there when it is open; a tap that opened a screen would have nothing to open. (c) and (e) are left as they are only because nobody has missed them yet.

**Confirmed by the owner (2026-11-04), on the iPad:** fine as built; a trackpad drags as a mouse.

## D97. Q114 (R-322): the view editor's unsaved draft when the app is ended while hidden

- **Question:** should the view editor's unsaved changes survive iOS ending the app while it is hidden, as [UI-90]'s first sentence promised of "what is being typed", or should [UI-90] name what it covers?
- **Picked:** [UI-90] names it: the editor's unsaved changes are not kept; they wait for *Save* while the app is open. Building it waits for a measured loss (B-91).
- **Why:** kept safely, a draft needs its opening base kept with it, or a *Save* after the restart would write over what another device changed meanwhile (lesson 4: an editor saves only what the person changed), and a tolerant reader for every part of a draft (its filter, sort, grouping, chips, drop rules; lesson 6): a large store of its own for a rare loss (editing a view on the phone, switching away, and the system ending the app before *Save*). The entry row's and the row edit's text, kept today, are a line each. If the owner's week shows the loss, B-91 builds it.

## D98. The full run's end-to-end workers on the built app: eight

- **Question:** the full run's end-to-end step on the built app ran at six workers; eight ran clean once (2026-11-01) but wasn't measured on a quiet Mac (progress.md, the 70th session onward).
- **Measured (2026-11-02, the 75th session, the Mac quiet, 14 cores, b54ff70 built, the suite alone):** eight 226 s, six 273 s; 680 passed in each, no retry, no failure. In the full run at six (beside `test:evolu` and the snapshots) the step took 330 s.
- **Then the full run at eight (e9012ce):** passed, 6.8 min, as at six; its end-to-end step 318 s (330 at six), but `test:evolu` 119 s (44) and the snapshots 122 s (69), which run beside it, slowed as much.
- **Picked:** six, as before (`playwright.config.ts`); `E2E_WORKERS` still overrides it (2 on the VPS).
- **Why:** eight is faster alone but buys nothing in the full run, where the steps beside it share the cores; six keeps more room from ten's starved WebKit. Worth measuring again only if the full run's steps stop running side by side.

## D99. Q110 (R-320): who [DROP-08]'s blocking check binds

- **Question:** does [DROP-08]'s blocking check bind every writer (the agent's `create_view`/`update_view`, an import), or only the editor's Save?
- **Picked:** every save that writes a view's filter or rules, refused in core (`createView`, `updateView`), so the editor and the agent alike; not a save of the view's other fields (a rename, a sort), and not an import.
- **Why:** the review's recommendation, and lesson 6's first form (one writer checks). A save that leaves the filter and rules alone is held to nothing they decide: the sample tasks change, and a rename mustn't be refused for rules that stopped fitting since. An import restores what was stored (§4 rule 3: stored values are read tolerantly), and refusing one would lose an account.

## D100. Q112 (R-330): *Move to…*'s list of tasks: tree order, or by title?

- **Question:** *Move to…* lists the open tasks "in the outline's order", but sorted by `order_key` across every parent, so subtasks of different parents interleaved.
- **Picked:** the outline's order: each task followed by its open subtasks, siblings by (`order_key`, id); the walk goes through done tasks without listing them, so an open subtask of a done task stands where that task is ([CMD-11]).
- **Why:** it is the order the person sees in their list, and a parent is found beside its subtasks; the picker filters by typing, so by title adds nothing a search doesn't. One query of four columns and a walk: linear at 10,000 tasks.

## D101. B-95: a burst typed while a field opens keeps its order (D63 changed)

- **Question:** under D63, characters pressed before a field has the focus wait their turn in the queue, but those pressed after it has the focus go straight in, ahead of the waiting ones (↓, Enter, a title typed at once saves "amed here", then `E` and `N` run on the list); and an Enter pressed before the field has the focus is dropped, so Enter, a title, Enter typed at once leaves the title unsaved. What should hold?
- **Picked:** the order typed. (1) While characters typed ahead for a field are still waiting their turn, a key pressed in that field waits too, behind them: a character is typed at its turn as before. (2) Behind characters typed for the field, `⌫` and `Enter` were typed for it too: at their turn `⌫` deletes before the caret, and `Enter` does what Enter does in that field (the row editor saves, the entry row adds the task). (3) An `Enter`, `⌫`, `Tab` or arrow typed before the field opened with no character for it before them stays dropped, as D63 decided, and so do `Tab` and arrows behind characters (they move the focus or the caret in ways the person never saw). `Esc` stays as [CMD-28] says. A field that hasn't the focus half a second after its turn takes nothing, as before.
- **Why:** D63 dropped Enter because a key pressed for a field that wasn't there could save what the person didn't see; once they have typed text for that field, the Enter after it is plainly the end of that text, and dropping it loses the text (B-95). `⌫` behind typed characters edits that text, so dropping it would save a word the person corrected. Holding the field's own keys only while typed-ahead characters wait costs nothing in the usual case (no waiting characters, the field gets its keys at once).
- **Amended (review F1–F5 of c045c61, the same day):** (2) covers the keys a field's own handlers take: `Enter`, `⇧Enter` (the entry row's next task), `⌫`, `Delete`, `↑` and `↓` (a picker's choice), each heard by the field's handlers at its turn, `⌫` and `Delete` deleting when none took them; an `Enter` behind a key the burst dropped (a `Tab`, a `←`) is dropped too, so it never picks or saves what the person didn't see (⌘K, "del", Tab, Enter). (4) A key pressed in a field while characters wait (the quick filter's too) is that field's at its turn, never a shortcut. "Characters typed ahead" counts every character waiting, a shortcut letter that opens nothing among them: the burst's order is kept either way.

## D102. B-97: a story's frame and the size rule (ADR 172 decision 4)

- **Question:** the last 7 pixel lengths `stylelint/declaration-property-unit-allowed-list` counted were in four stories (`AppShell`, `Combobox`, `ContextMenu`, `ViewEditor`): the frame a story draws its component in. Tokens, a relative unit, or the rule not applied to stories?
- **Picked:** the rule doesn't apply to `packages/ui/src/stories/` (`stylelint.arch.config.js`, beside the reset's override); every other rule does.
- **Why:** a frame is the snapshot's canvas, not a size the app draws, as `ThemePair`'s `width` and `height` props already are (the rule never saw those). Product tokens there would tie a test's canvas to the app's values, moving snapshots when a token changes for reasons of its own; relative units would size the canvas by the viewport, not by what the story needs. The components inside the frames take their lengths from tokens as everywhere.

## D103. B-114, ADR 191 decisions 4 and 5: a finger's drag beside the swipe and the selection mode

- **Question:** the owner settled the gesture (hold to lift, move to drag, a lift without a move opens the menu) and keeping the menu's moves. Left open: what a press that moves before the row lifts does, how a lifted press stays the page's, and what a lifted row does in the selection mode.
- **Picked:** what came first wins: before the lift, a move across is the swipe and a move down or up the scroll, as today; once lifted, the press's `touchmove` is prevented so iOS doesn't scroll it away (`touch-action` changed mid-press doesn't hold on iOS). In the selection mode a lifted row drags what the mouse would (the selection when the row is in it, else the row), and a lift without a move toggles the row, with no menu. Each keeps an existing meaning in place and adds the drag only where nothing was.


## D104. ADR 198 decision 3: a value box's suggestions and a new tag

- **Question:** the owner accepted suggestions in the view editor's value boxes, with "Enter takes the first" as proposed, then asked that new tags can still be entered there. Taking the first on Enter would turn a new tag `wor` into an existing `work`.
- **Picked:** nothing is highlighted until ↓, ↑ or the pointer moves into the list; Enter and Tab take only a highlighted item and otherwise act as without a list; no "Create" item. The task entry's list ([CMD-43]) keeps taking the first: there the typed `#word` is read as a tag either way.
- **Why:** the owner's requirement wins over the convenience of Enter-takes-first; one more key (↓) to take a suggestion is cheap, a silently replaced tag is not.

## D105. ADR 200 decision 2: a time kept by an edit when this device doesn't know its zone

- **Question:** review F1 of cf0290b. A device that doesn't know a fixed time's zone writes the time and zone without an instant (for a device that knows the zone to fill in), but "the time kept is the time as read", and a time with no instant reads as none, so its next date-only edit dropped the time.
- **Picked:** an edit keeps what reads and also a fixed time whose instant is missing or unreadable (the repair's case, decision 6); only an instant that doesn't fit (an older build moved the date alone) means no time. `tasks_v` still shows such a time as none until the repair.
- **Why:** decision 6 already splits the two cases (repair a missing or unreadable instant, never correct one that doesn't fit); keeping the time on edit follows that split, and DATA-46 promised the time is kept for another device.

## D106. ADR 200 decision 9: "midnight" typed as a time

- **Question:** R-384 of `docs/reviews/2026-11-08-scoped-review-2.md`. Review F1 of 6028533 led to `noon` and `midnight` being read as written times. "midnight" alone read as today's 00:00, the start of a day already begun, where a person usually means the coming one; which day it names wasn't specified.
- **Picked:** `midnight` isn't a written time (it stays title text in quick entry and is no date in a picker); `noon` stays. `12am` and `0:00` name 00:00 with the day stated beside them.
- **Why:** ADR 200 decision 9 lists `5pm`, `5:30pm`, `17:00`, `9:00`; "midnight" is the one word whose day is ambiguous, and leaving it out invents no rule. Noon has no such ambiguity.

## D107. ADR 200 decision 10: how the picker's time box acts

- **Question:** decision 10 gives the date picker a typed time box with *No time*, and the build order says it sends a time only when changed; it doesn't say what Enter in the box does, what a pick does while the box holds text that isn't a time, how *No time* acts on several tasks, or which time wins when the line has one too.
- **Picked ([CMD-57]):** "changed" compares the box's reading with its reading when the picker opened (so `5:00 pm` shown for 17:00 is unchanged); the box opens with the one task's own time, empty for several. Enter in the box picks what the line typed (a date, a time alone, Clear) with the box's time when it changed, else the line's own time; with nothing typed, the box's time alone ([DATA-47]); with nothing typed or changed it closes the picker (review F1 of 96571b5). *No time* is explicit: it clears the time whether or not the box changed (so it works on several tasks, whose box opens empty). A date typed in the line with a time keeps its own; the box's time joins a pick that has none. While the box doesn't read, a pick waits with the box's message, rather than drop what was typed there.
- **Why:** a bare hour reads only in the box (Q-H), so Enter there must act on the box; never dropping typed text without saying so follows "no swallowed errors"; comparing readings, not text, keeps Q-N (a date-only change keeps the task's time). No zone label in the box: the pane's zone line is 2d's (decision 8).

## D108. ADR 200 decision 8: when the pane adds a time's zone

- **Question:** decision 8 says the pane adds the set zone "only when it differs" ("09:30 · 04:30 in London"). Differs by name, or by the time shown? Two zones with different names often show the same wall clock (Stockholm and Paris), and the zone's name is an IANA id, not a place.
- **Picked ([UI-98]):** the zone's time follows only when the set zone shows the instant at another wall-clock day or time than the viewer's zone; it is named by its id's last part with underscores as spaces (`America/New_York` → "New York"); shown as a muted line under the date ("Thu 23:30 in Los Angeles", the zone's short day when it is another day there).
- **Why:** the line exists to say "this was set elsewhere, and there it's another time"; the same wall clock under another name tells the person nothing. The id's last part is how the platform names a zone's place without a lookup table.

## D109. R-388: a time typed alone for a task whose date is inherited

- **Question:** R-388 of `docs/reviews/2026-11-08-scoped-review-3.md` (its Q1): a subtask shows its parent's due date, Fri 17:00. Its picker marks Friday, and its time box opens empty (it edits the task's own group). A time sent alone writes today's date, as [DATA-47] says for a task with "no date of its own". Should it take the inherited date instead, and should the box open with the inherited time?
- **Picked:** [DATA-47] stays: a time alone gives today's date to a task with no date of its own, inherited or not. The box opens with the task's own time (none here), because what it sends is written to the task's own group. The calendar still marks the date the task shows ([UI-47]: the current date). The time-alone item's hint says the rule exactly: "each task keeps its own date; one without gets today".
- **Why:** the alternative changes an accepted data rule (ADR 200 decision 7) and makes a time's date depend on a parent's value at the moment it is typed, a second, silent way to copy an inherited value into the task's own. Saying the rule where it acts costs nothing and invents no behaviour. Revisit if the owner, using it, expects the parent's date.

## D110. Review F2 of a8ca409: a date's editors show what they edit

- **Question:** a8ca409 showed a fixed time at the viewer's local day and time on chips and panes, and moved the picker's calendar to that day, while the time box and the row's own fields kept the stored date and time (the zone it was set in). A deadline set for Fri 02:00 in Kolkata showed Thu 13:30 on the chip and "Fri 2 Oct 02:00" in the row editor, unlabelled. Which should an editor show?
- **Picked ([UI-98]):** an editor shows what it edits, as stored: the picker's calendar on the stored date (as before a8ca409), the time box with the stored time, the row's tint with the stored date and time, and each names the zone when it isn't the viewer's ("in Kolkata", as the rendered design's time box did). Displays (chips, panes) stay in the viewer's zone.
- **Why:** a date changed alone keeps its zone (Q-N, ADR 200 decision 2), so a day picked is a day in that zone: a calendar on the viewer's day would move the task by a day when picked as shown. Naming the zone makes the stored time readable without converting it, and typing a time still sets it in the viewer's zone.

## D111. Review F1 of ea1c07d: a time after a date property's value, written at the end

- **Question:** [CMD-38] said "a time after a date property's value stays in the title and the date still counts". With the marker (`/review fri 5pm`) it does. Written at the end ("Check roof review fri 5pm"), the reading works back from the right, so "fri 5pm" is taken first as the do date with its time; the property reading the old `dateBeforeTime` offered was never reached, and nothing tested it. Which reading is meant?
- **Picked:** the one [CMD-38]'s own rule gives, the longest piece from the right: the do date with its time; the marker form leaves the time in the title. The unreachable path is removed, and the spec states both forms.
- **Why:** making the property win would need a second, special reading of the end of a line for one field type, until unit 4 gives date properties times, when the property takes its time anyway. Stating what the rule already does invents nothing.

## D112. The sweep of 7114143: how often the device's zone is read (ADR 073 decision 10)

- **Question:** decision 10 said `systemClock` "reads the zone each time it is asked". Each read built an `Intl.DateTimeFormat`, and 2d-1's selection summary read it per task and date: Select all at 10,000 tasks had a 902 ms main-thread task and every write on all tasks doubled (the sweep at 7114143). May the zone be held for a while?
- **Options:** a formatter built at every read (as before, the cause); read once per run of code; a zone copied at the minute's tick or the day's (stale for up to a minute after the device moves, and a second owner of the zone); reading it once per loop at each caller (five callers, and the next loop would bring it back).
- **Picked:** read once per run of synchronous code and afresh in the next (`oncePerRun`, a4cabf9): a change of the device's zone is still followed at the next run of code; within one synchronous loop it couldn't be seen to change anyway.
- **Why:** the decision's purpose (today, the day start and the zone move together when the device travels) holds unchanged, and the sweep passes again (a4cabf9, 26.0 min).

## D113. 2d-2: timed first under a descending sort (ADR 200 decision 14, [UI-101])

- **Question:** decision 14 says "on the same day, timed before untimed, by time", and a view's sort on a date can be descending. Does descending reverse the day's times too?
- **Options:** reverse the whole order (each day's untimed tasks first, then its times latest first); reverse the days only, each day read timed first, earliest first; refuse a descending date sort.
- **Picked:** the days only.
- **Why:** decision 14 states the rule without a direction, and a day read as the clock runs (09:00, 17:00, then the rest) is the agenda the rule is for; a descending sort is asked for to see the latest days first, not a day backwards. ADR 035 decision 6 said the same, without direction.

## D114 — the do date's chip: "Do Today" or "Do Mon 9 Nov" (ADR 201 decision 4, 2026-11-09)

- **Question:** ADR 201's decision 4 shows the do date's chip as `Do Mon 9 Nov`, a pane's date; the owner's Q3 answer says "worded like Due's chip", which reads "Due Today", "Due Tomorrow", "Due Fri", "Due 12 Oct".
- **Options:** the pane's date ("Do Mon 9 Nov"); Due's wording ("Do Today", "Do Fri", "Do 12 Oct").
- **Picked:** Due's wording, with the time as Due's chip adds it ("Do 09:30" today, as decision 4 says).
- **Why:** the owner's own words are "worded like Due's chip", and decision 4's example is the session's date, a Monday, which Due's wording shows as "Today"; two date chips side by side read alike, and the chip stays short on the phone.

## D115 — an existing account's Today and "Times first" (ADR 203, 2026-11-09)

- **Question:** ADR 203 turns "Times first" on in Today's seed. An account made before it holds Today's sort as stored, without the switch. Should the new build turn it on there?
- **Options:** a one-time write turning it on in every Today without it; reading Today's sort with the switch on when absent; leaving the stored sort as it is, turned on in Today's editor or by *Reset view to default*.
- **Picked:** leave it as stored; the owner turns it on once in Today's editor.
- **Why:** a one-time write at start-up is the exception ADR 201's amendment just removed for its races; a reader that treats Today specially would be view-specific behaviour, which [VIEW-01] forbids; and the one account it concerns is the owner's, for whom it is one tick, told at the deploy.

## D116 — the "At a time" section takes a task's own times, not inherited ones (ADR 203, 2026-11-09)

- **Question:** Due date is inherited by subtasks by default. With a parent due at 17:00 today, does every subtask inheriting that time go in the section too?
- **Options:** the dates as shown, inherited ones included (the whole branch listed at 17:00, flat); only the task's own do and due times.
- **Picked:** only its own.
- **Why:** the section is a list of appointments, and the appointment is the parent's: listing each subtask again at the same time repeats it as many times as the branch has tasks. The subtasks still show below, under the parent shown dimmed, as context mode shows any match.

## D117 — a collapsed parent and the "At a time" section (ADR 203, R-400, 2026-11-09)

- **Question:** a timed subtask of a parent collapsed below the section: does it still show in the section?
- **Options:** hide it with its parent's subtree; show it.
- **Picked:** show it.
- **Why:** the section is the day's agenda, drawn flat and apart from the tree; collapsing a branch folds the tree to tidy it, and hiding a 09:30 appointment because its project is folded would lose it from the one list meant to show it. The row's "↳" names its parent, so where it belongs stays visible.

## D118 — a drop beside a row of the "At a time" section (ADR 203 decision 5, R-396, 2026-11-09)

- **Question:** decision 5 as first written said a drop beside a section row goes "inside that row's parent's place"; [TREE-06] and the code make the dropped task a child of the row under the pointer.
- **Options:** a child of the row's parent (beside the section task in the tree, at an unseen place among its siblings); a child of the row under the pointer, as every drop in a sorted view is.
- **Picked:** a child of the row under the pointer.
- **Why:** it is what the drop line shows and what a sorted view already does, so one rule serves both; a sibling placed "beside" a row drawn by its time would land at a place the list doesn't show.

## D119 — a drop into a view whose filter names `now` (ADR 200 decision 11, [INV-27], 2026-11-09)

- **Question:** decision 11 says drops into a view whose filter names `now` "aren't invertible (an [INV] row like [INV-15])". Is the whole filter uninvertible, as raw SQL makes it ([INV-17]), or only a `now` condition the task doesn't meet, as [INV-15]'s range is?
- **Options:** the whole filter refused whenever it names `now`; a `now` condition the task doesn't meet refused, one it meets changing nothing ([INV-18]).
- **Picked:** the condition, like [INV-15].
- **Why:** the decision names [INV-15], a row about one condition; `now` has no value that would stay matching, which is a condition's problem, not the filter's (raw SQL is refused whole because the evaluator can't read it, and it can read `now`). Refusing the whole filter would refuse a drop into `open & due < now & #work` that only needs the tag, on a task already overdue.

## D120 — a span of hours on a floating do time across a change of the clocks ([FILT-23], review ae01aae's F1, 2026-11-09)

- **Question:** a floating do time is compared with a span's two ends as wall-clock times. At a fall-back (New York, 2026-11-01, 01:30 EDT), `next 1h` ends at 01:30 EST, which reads 01:30 again: the span is empty and matches no do time, not even 01:30's. What should it take?
- **Options:** leave it empty for that hour; the span's real ends, shown in the zone after the change (the same empty span); a span never shorter on the clock than its hours: its end away from now moved out to now's time plus (`next`) or less (`past`) its hours on the clock, when that is further.
- **Picked:** never shorter than its hours on the clock.
- **Why:** a do time is a time on the clock, not an instant (ADR 035), so a span of an hour should take an hour of the clock; at a fall-back `next 1h` at 01:30 takes 01:30–02:30, at a spring-forward the real end, which is later on the clock (01:30 + 1h reads 03:30), so nothing in the hour is lost either way. The end at now stays: `past 1h` never takes a time after now. The instants (fixed times) keep the real span.

## D121 — how far `now` and a span of hours may reach ([FILT-22], R-404, 2026-11-09)

- **Question:** the validator limits `now±N` and `next`/`past` hours; the owner set no limit. What are they?
- **Options:** none (a typed `now+99999999h` has no date at all, and the compiler throws on it); a limit in hours or years; spans from 0 hours, as `next 0d` is taken.
- **Picked:** ten years either way, for both; a span of hours at least 1 hour.
- **Why:** past ten years an instant can leave the range a date holds, and no list means one; a limit refused in the editor beats a query that throws. `next 0d` means today, a whole day; `next 0h` would mean the empty span from now to now, which matches nothing, so it is refused rather than kept as a filter that silently shows nothing.

## D122 — the `tasks_v` columns of a date property's time (ADR 200 decisions 16 and 56, [PROP-27], 2026-11-10)

- **Question:** decision 56 gives a date property two columns, its date and `<key>__at` (with `<key>__at__own`). The built-in fixed dates also have their time and zone in `tasks_v`, which the chips, the pane's zone line, sorting and the editors read (`shownDate`, `ownTimeZoneElsewhere`). Where does a date property's time and zone come from?
- **Options:** only the two columns, the time worked out from the instant in the viewer's zone and the zone read from the JSON in JS; `<key>__time`, `<key>__zone`, `<key>__at`, each with its `__own`, as a due date has, read from the carried value with decision 54's checks.
- **Picked:** the three, each with its `__own`.
- **Why:** a date property's group is then read like a deadline's by the same functions (one lookup of a date's group columns, for a built-in or a property), instead of a second reader of the JSON in JS that would have to agree with SQL's checks; the columns are computed only by a query that selects them, as every property column is (B-51). `__time`, `__zone` and `__at` join [DATA-26]'s reserved suffixes (keys can't hold `__` already).

## D123 — setting a date property: a date alone, a time, a zone this device doesn't know ([PROP-27], 2026-11-10)

- **Question:** decision 16 says a timed value is "written by the same group writer, fixed like deadlines". A property's value is set on many tasks at once with one value (`setPropertyValuesTx`), from the picker, a view's rules, a drop, quick entry. Does a date alone keep each task's own time, and what does a zone this device doesn't know do?
- **Options:** a date replaces the value whole (the time lost wherever a rule or a drop sets the date); a date alone keeps each task's own time and zone as the task columns do ([DATA-46]), worked out task by task from each stored value as read. For an unknown zone: drop the time; keep time and zone with no instant and have a repair fill it in; keep time and zone with no instant, read as no time, with no repair.
- **Picked:** task by task as [DATA-46], the same edits (`DateEdits`' shape: a date, a time, or both); an unknown zone kept with no instant, no repair.
- **Why:** one rule for every date a person sets, so a drop into `review = today` keeps a review's 17:00 as it keeps a due time's (and the planner of drops, which already predicts that for due dates, predicts it for properties through the same lookup). An unknown zone arrives only from a device whose zone database knows a name this one doesn't (an import refuses it), so a repair would be code for a case that hardly happens; kept in the value, the time comes back as soon as a device that knows the zone edits it.

## D124 — a timed date property's text form ([PROP-15], [PROP-27], 2026-11-10)

- **Question:** decision 16 says the text form of a timed value is `YYYY-MM-DD HH:MM`, read back in the clock's zone. Which date and time, when the value was set in another zone: as set, or as the viewer's clock shows the instant?
- **Options:** as set (the stored date and time); the instant's local date and time here.
- **Picked:** as set.
- **Why:** it is what the editors show (D110) and what a value converted to text and back on the device that set it gives back unchanged; the viewer's reading would make the text depend on which device converted it.

## D125 — the old-type repair and a date with a time in text ([DATA-41], [PROP-27], review F1 of bda69f0, 2026-11-10)

- **Question:** a text value `2026-11-12 17:00` written into a date property by a device that hadn't seen the type change: the type change reads it in the clock's zone, but the repair runs on every device, each in its own zone, so two devices would write values hours apart.
- **Options:** read it in the device's zone (not deterministic, against §4 rule 3); in UTC (deterministic, but a zone nobody set); its date alone (the time lost); set it aside in `orphaned`.
- **Picked:** set it aside.
- **Why:** the repair must give one answer everywhere, and setting aside keeps the text for the person to see and set again; the case needs an old device writing that exact form after a type change, which is rare.

## D126 — the date a phrase repeats from ([CMD-59], ADR 200 decisions 19, 22 and 39, 2026-11-10)

- **Question:** a stored repeat always names its anchor (`do`, `due` or `deadline`); the phrases name only `from due` and `from deadline`. What does a phrase without either mean, and how is a stored `do` anchor written?
- **Options:** no `from` means `do` (then "every mon" on a task with only a due date anchors a do date it doesn't have); no `from` means "chosen by the task when set", by decision 22's order, and a stored `do` is written without one; add `from do` to the phrases.
- **Picked:** chosen by the task; `do` written without a `from`; no `from do`.
- **Why:** decision 22 already says which date a task repeats from; the phrase only overrides it. The read phrase carries `anchor` as `due`, `deadline` or none, and the unit that sets a repeat (7) resolves none. A `do` series shown as "every Mon" is right, as `do` is the first choice.

## D127 — the end of a repeat as typed and as written ([CMD-59], ADR 200 decision 39, 2026-11-10)

- **Question:** decision 39 has `until 31 dec` ("the next one") and `5 times`. Which dates read, and how is an end written back, when "the next 31 Dec" changes with today?
- **Options:** a fixed `<day> <month> [<year>]` reader of our own; the date picker's own reader ([CMD-14], which already reads "the next one"); written with or without its year.
- **Picked:** the date picker's reader (so `until fri`, `until 2027-01-31`, `until dec 31` read too); written always with its year (`until 31 Dec 2026`); `1 time` to `999 times`.
- **Why:** one reader of typed dates (owners), whose "next on or after today" is decision 39's meaning; a text without a year would read as another date next year, so the canonical form couldn't round-trip. An end before the first occurrence is the engine's check (decision 20's ten years), not the reader's.

## D128 — the canonical phrase ([CMD-59], ADR 200 decision 39, 2026-11-10)

- **Question:** decision 39 wants one canonical form per rule, shown in the pane, tooltips and the line; its examples are lower case (`every mon`), decisions 38, 40 and 41 show `Every week on Sat`, `every Mon`, `the first Sat`.
- **Options:** lower case throughout; weekdays and months capitalised as the app's dates are (`Mon`, `3 Mar`); ordinals as words or numerals; `every Sat` or `every week on Sat`.
- **Picked:** lower case but weekdays and months, short and capitalised (`every Mon, Wed and Fri`, `every year on 3 Mar`); numerals (`the 2nd Tue`, `the 1st`); `every Sat` for one week, `every 2 weeks on Tue` otherwise; Monday to Friday as `every weekday`; days in week order from the week start, month days ascending with the last day last; pieces in the order rule, `after done`, end, `from …`. The reader is lenient: whole names, `first`, `every week on sat`, `after completion`, any order of the pieces.
- **Why:** the canonical text is shown, so it follows the app's own date forms (decision 40's "Repeats every Mon · from Mon 9 Nov"); numerals because decision 39's own list uses them and they line up with `15th` and `31st`; a lenient reader with one writer is [FILT-05]'s pattern. A screen that starts a sentence with it capitalises its first letter itself.

## D129 — what the closed rule set's reader takes ([DATA-52], ADR 200 decision 20, 2026-11-10)

- **Question:** decision 20 says the reader accepts exactly the rules the grammar writes. Exactly as text, or any RRULE that means one of them (parts in another order, `INTERVAL=1`, lower case)? And when is `WKST` written ("from the week start when set")?
- **Options:** a parser that takes equivalent spellings; the text the writer writes for what was read, and nothing else. `WKST` on every weekly rule, or only where it changes an outcome (an interval over 1 with several days).
- **Picked:** exactly the writer's text (`writeRule(readRule(t)) === t`); `WKST` on every weekly rule, from the week start setting when the repeat is set; `BYDAY` in week order from it; `INTERVAL` 2 to 999 and `COUNT` 1 to 999.
- **Why:** only our writer writes `recurrence`, and an import that brings another spelling is refused (decision 33), so a strict reader costs nothing and makes "the closed set" a single check with no second grammar to keep in step. `WKST` on every weekly rule keeps the rule's form independent of its interval, so changing "every Tue" to "every 2 weeks on Tue" can't change its week start. The limits keep every number short; a rule with no occurrence within ten years (`every 20 years`, `every 999 weeks`) is the engine's refusal, as [DATA-52] says.

## D130 — `every week`, `every month`, `every year` without a day ([CMD-59], ADR 200 decisions 20 and 38, 2026-11-10)

- **Question:** decision 20 makes every part of a rule explicit (a weekly rule has `BYDAY`), but `every week` and `every month` are what people type. Refuse them, or fill the day in?
- **Options:** refuse ("Not a repeat"); fill the day from a date the reading is given (the anchor's date, else today), as decision 38's suggestions are made.
- **Picked:** fill it in: `every week` on that date's weekday, `every month` on its day of the month, `every year` on its day and month; the canonical form then names it (`every 2 weeks` read on a Tuesday is `every 2 weeks on Tue`).
- **Why:** the stored rule stays explicit, as decision 20 requires, while the phrase people type first works; the line shows the canonical text and the next dates as it reads (decision 38), so the day chosen is seen before it is set.

## D131 — the one writer of completions as built (ADR 200 decision 26, E-01, E-08, E-13, [DATA-58], 2026-11-10)

- **Question:** decision 26 puts the step-end hook on `CoreContext`, run by `inTx`, and makes `undoable`'s label a function of the change set "so labels closing over an operation's result don't compile". `context.ts` can't name `Tx` (which imports it: dependency-cruiser refuses even a type-only cycle); a TypeScript type can't stop a closure (`() => text` fits `(set) => string`); and E-13's refusal needs words.
- **Options:** for the cycle, type the hook loosely (`unknown`), or let `tx.ts` stop importing `context.ts` (`CoreError` to its own file, `Tx` taking the part of the context it uses); for the labels, a branded label type, or `label(set)` with the caller-list test as the guard; for E-13, ADR 157's programming error, or a `CoreError` with the task's title.
- **Picked:** `tx.ts` imports no context: `CoreError` moves to `errors.ts` (re-exported where it was), `Tx` and `inTx` take `StepContext` (storage, device, clock, ids, and the hook), which `CoreContext` extends; `createContext` moves to `wiring.ts`, the one place that supplies the writer. `label(set)`; the completion toast reads `set.completions`, and `tests/integration/completion-callers.test.ts` lists every caller of `setStatusesTx` and `tx.complete`, every reader of `completions`, every write of a task's status, and every caller of an operation whose result names the tasks it completed (`completeTasks`, `moveToView`, `applyViewToTasksTx`), so a new one is seen and read in review. The refusal: "Couldn’t complete “Water plants”: this step already changed whether it’s done."
- **Why:** a loose type would let a wrong hook compile, which is E-08's failure; moving the error class costs one import line per file that wants it. A brand on labels would be a type every command learns for one rule; the list doesn't stop a label closing over an operation's result (no test of text can), but it puts every place that could in front of the reviewer, who checks it reads the step (review F3 of 1f287bd). The drop's toast reads its own results until unit 7c gives a drop its next date (decision 27). The words name the task, as decision 26 asks, in the app's form for a command that can't finish.

## D132 — the done copy as built (ADR 200 decision 25, D-03, E-18, [DATA-57], 2026-11-10)

- **Question:** decision 25 says what a new copy holds and that "an upsert over an existing copy leaves `created_at`", but not: what else a rewrite of a live copy (an anchor moved back by hand onto a completed date, E-18) keeps or drops, its place and the tags, values and options it holds that the occurrence doesn't; which value a copy takes when the occurrence holds two live values of one property (only an import from before 2026-10-23 left two), both of which map to the copy's one row; how "deleted forever" is told from a creation undone, both purged rows; and which columns a copy copies.
- **Options:** for a rewrite, write the copy whole again (moved to the end, its creation time the new step's), or keep where the person keeps it and rewrite what the occurrence was; for its extra rows, leave them (a union) or remove them; for two values, refuse the completion, or take the one [DATA-15] reads; for columns, a list of those copied, or every column as stored but a list of those the copy sets itself.
- **Picked:** a live copy keeps its place (`parent_id`, `order_key`), `created_at` and `created_by`; its contents, dates and completion are rewritten, and its tag, value and option rows the occurrence no longer holds are deleted, so the copy is the occurrence as last completed. Of two values, the lowest row id's, as every reader shows. A copy whose creation was undone (`creation_undone` set) is brought back whole, place and creation included (D-03); a copy in the Trash, or purged without that mark, is left alone with its rows. The copy takes every column of the occurrence's row as stored but the storage's own, the id, and the ones it sets itself (completion, repeat, copy identity, lifecycle, place, creation, signature).
- **Why:** a rewrite is the same occurrence completed again, so its record should say what it was the last time, not a mix of two completions; moving it would reorder a list the person may have arranged, and its creation is when it first appeared. A refused completion over a stray old value would be a failure the person can't see the cause of; [DATA-15] already names the value shown. Copying all but a named few means a column added later reaches the copy without anyone remembering to list it; a test pins that every task column is either copied or set.

## D133 — a series' subtasks as built (ADR 200 decision 24, D-02, D-13, D-17, [DATA-56], 2026-11-10)

- **Question:** decision 24 says copies are never reset, copied or reopened by an advance, but not what happens to a task a person put below a copy (a subtask added in the Logbook), nor to a recurring task there completed in the same step; whether a rewritten copy (E-18) loses sub-copies the occurrence no longer has; and where a subtask's copy goes when its parent copy is in the Trash.
- **Options:** for a copy's subtree, walk through it as through any task, or treat all of it as history; for stale sub-copies, delete them as D132 deletes stray tags, or leave them; for a parent copy in the Trash, write the sub-copy under it, at the top level, or not at all.
- **Picked:** a copy and everything below it is history: nothing there is reset or copied by the series' advance, and a recurring task there completed in the same step moves forward on its own. A rewrite leaves a sub-copy the occurrence no longer has. A sub-copy whose parent copy is left alone (Trash, deleted forever) is left alone too.
- **Why:** a task under a copy was put in the record of a past occurrence; reopening it at the next completion would take it out of that record. Deleting a whole task from a rewritten copy is a removal to the Trash or for good, heavier than dropping a tag row, for a case (an anchor moved back by hand onto a completed date) that ADR 200 already calls rare; the copy's own rows are still exact. A sub-copy under a parent left alone keeps the deliberate delete of the branch whole.

## D134 — skip and remove as built; unit 7c split (ADR 200 decisions 27, 31, 37, [DATA-61], 2026-11-10)

- **Question:** decision 31 says what *Skip this one* and *Remove repeat* do to a task that repeats, not what they do to one that doesn't, to a done task, or to the series' subtasks; decision 37 names the operations `setRepeat(ids, rule | null)` and `skipOccurrence(ids)`, but setting a rule (decision 22's anchor rules) is unit 8's; and unit 7c holds both these small writes and decision 27's drops, whose changes must be folded into the copy before it is written (ADR 157 refuses a second write of a column in a step).
- **Options:** skip what can be skipped and leave the rest silently, or refuse the step naming the task; on a skip, reset the done subtasks as a completion does, or leave them; build `setRepeat` now with only `null`, or `removeRepeat` now and `setRepeat` with unit 8; build 7c whole, or split it.
- **Picked:** a task that is done, has no repeat, has one that can't be read, or lacks its anchor's own date is refused, naming it ("“Water plants” has no repeat to skip."), before anything is written; a skip leaves subtasks as they are; `removeRepeat(ids)` now (the command's operation), `setRepeat` with unit 8; 7c split into 7c-1 (skip, remove, undo and reopening) and 7c-2 (drops, decision 27), as 7a was.
- **Why:** the commands run only on what they apply to (`when`), so a task that can't be skipped reaches the operation only from the agent, which should hear why rather than see nothing happen. Nothing was completed on a skip, so nothing of the occurrence is kept or reset: a done step stays done into the next one, visibly. A `setRepeat` taking only null would be a type promising what it can't do. Drops need their own design and review (the copy's values with the rules folded in); the small writes shouldn't wait on it.

## D135 — a drop that completes a recurring task, as built (ADR 200 decision 27, [DROP-13], 2026-11-10)

- **Question:** decision 27 sends a drop's other changes to the done copy (`tx.complete(id, { copy: changes })`, applied by the step-end writer), but ADR 157 refuses a second, different write of a column in a step, so the copy can't be written and then edited; and it doesn't say where a move rule puts the copy, which form the changes travel in, or which disagreements between the drop's plan and the writer are refused.
- **Options:** let the copy's writes be re-planned (ADR 157's `replan`, today `rekeyTwins`' alone), or fold the changes into the copy's values before its one write; hand the writer the rules' changes (keys, labels) or their stored form; refuse only a planned copy that isn't one, or every disagreement.
- **Picked:** folded: the drop works out the rules' result as it does for any task (`afterRules`, `changedOwnValues`) and turns it into stored form there, where the schema and the encoders are (`CopyEdits`: the date groups as `editedGroups` writes them over the stored row, the yes/no columns, tags to add and remove, each changed value as its JSON or a multi-select's options, as `propertyWrite` makes them for every writer, and a move's parent); the copy writer lays them over the occurrence's values and rows. A move puts the copy under the rule's parent, appended last, a live copy too. The drop records each completion with its plan (`plain`, or the copy's edits), decided by `completionPlan` and `seriesTreesTx` on the stored rows before it writes; the writer refuses a step where either disagrees with its own outcome.
- **Why:** `replan` exists for one re-key and would let any copy write be silently replaced; folding keeps one write per column. Stored form means the writer needs no schema and the encoding is the writers' own (`propertyWrite`), not a second copy. Both directions of the check keep a drop from losing its changes silently (a plan of a copy that turns out plain) or writing them to the live task (the reverse).

## D136 — 1,000 recurring tasks completed at once, measured (ADR 200 decision 36, unit 7d, 2026-11-11)

- **Question:** decision 36 asks for 1,000 recurring completions at 10,000 tasks to be measured, with no bar. Measured in the built app: 6.8 s in Chromium and 1.1 s in WebKit, against 1.85 s and 0.5 s for 1,000 plain tasks. In core, 1,882 queries (each copy's parent's children read alone), now 30. Is the 6.8 s to be engineered down?
- **Options:** leave it; write fewer rows (a copy without its tag, value and option rows); batch Evolu's writes differently.
- **Picked:** left as it is, with a soft budget of about twice the measured time in `tests/perf/browser.spec.ts`, after fixing core's per-parent reads (guarded by query count).
- **Why:** what remains is Evolu's write, about 1.8 ms a row either way (3,828 rows against 1,000), the rate B-94 found and the owner left for plain bulk writes (B-96, "Working…" turning its ring). The rows are the copies [DATA-57] asks for. Completing 1,000 recurring tasks in one step is rare; one or a few take milliseconds.

## D137 — the repeat commands as built; unit 8b split (ADR 204 decisions 10, 12, 13, 20, [CMD-58], [UI-102], [UI-104], 2026-11-11)

- **Question:** ADR 204 left four points to the build: how a set, skip or removal hands its outcome to `undoable` for the `series` event (decision 20); what "Already repeats every Mon" says for several tasks that all already repeat so; whether `repeatSelected`'s answers are unknown together or each alone (decision 10); and whether 8b's picker and builder land as one unit.
- **Options:** for the event, `undoable`'s callback returning a value (every caller's type changes), an extra getter argument, or a sibling `undoableSeries` whose operation returns the step; for several, ADR 204's one-task words or a count; for `repeatSelected`, one `undefined` for all or one per answer; for the unit, one or two.
- **Picked:** `undoableSeries(ctx, fn, label)` beside `undoable`, both through one `recorded`, the `series` event a union by `step` (completed, skipped, set, removed); the skip's and removal's operations return each task's title, which the label and the toast both say. Several: "3 tasks already repeat every Mon" (no Undo). Each of `repeatSelected`'s answers is known as soon as a loaded row settles it (a done row makes `anyDone` true whatever else isn't loaded), as `selectionInInbox` reads. 8b in two: 8b-1 the commands, `repeatSelected`, their toasts and the picker without *Custom…*; 8b-2 the builder (*Custom…*), its warnings and the phone's sheets.
- **Why:** a sibling keeps every existing `undoable` caller as it is and makes forgetting the event impossible for the three new steps; one writer of a step's record keeps "no step, no event" in one place. The several-tasks words follow the set toast's own pattern ("3 tasks repeat every Mon"). Per-answer knowledge is what ADR 204's types say (each `boolean | undefined`). The builder is a component and a state of its own, reviewed better alone.

## D138 — the repeat builder as built (ADR 204 decision 14, [UI-102], unit 8b-2, 2026-11-11)

- **Question:** decision 14 leaves open how the builder sits beside the picker, what *Repeats* offers several tasks whose dates differ, the end date it starts with, and when Q8's warning shows.
- **Options:** the builder over an open picker, or in its place; for several tasks a default per task or one choice; an end date of today, a month on, or a year on; Q8's warning for every weekly rule after done, or only one of several weeks.
- **Picked:** in the picker's place (the picker closes; *Back* and `Esc` open it again, on the same tasks), its own overlay in [CMD-28]'s order; the builder writes the canonical phrase and sets it through `task.setRepeat`, so it has no write of its own. *Repeats* offers "each one's date" when the tasks follow different dates with none named. *Ends on* starts a year after the anchor's day. Q8's warning only for a rule of several weeks: "every Thu after done", done on a Wednesday, giving the next day is what anyone expects. The controls of several tasks are those of the first's day (the builder can't say "each on its own day"; the picker's day-free phrases can).
- **Why:** one overlay at a time keeps the picker's key scope simple, and one write path (the phrase) keeps the preview and the write the same function. The rest follow the design's renders and ADR 200 decision 23's example.

## D139 — unit 8c split; the ↻ chip as built (ADR 204 decisions 15–18, [FILT-24], [UI-103], unit 8c-1, 2026-11-11)

- **Question:** 8c holds the field, its chip and filter, and every place a repeat is shown (the pane's row, the bulk pane, the row menu, the phone's task screen and "⋯", `task.openSeries`, the toasts for reopening a copy and deleting a series). Is it one unit? And the build leaves open: the ↻ drawing, whether Repeats is listed in Settings → Properties, where it sits in the catalogue, and how the decoder and the flag lists tell a read-only yes/no from a settable one.
- **Options:** one unit or two; for the drawing, Lucide's `Repeat` (a loop), `RefreshCw` (sync's own) or `RotateCw` (↻); Settings listing it or not; a hand-written exclusion of `repeats` from the flag lists, or a type that derives them from `settable`.
- **Picked:** two units: 8c-1 the field, [FILT-24], the chip and its words (`repeatShown`), Help's filter rows; 8c-2 the pane's row, the bulk pane, the menus, the phone's screen and `task.openSeries`; 8c-3 the two toasts (reopening a copy, deleting a series), whose operations must return their series first. *Open its series* opens the series as the palette opens a task (`openTask`), so it stays open where the view doesn't show it ([UI-48]); a done task's Repeat row offers no picker, since *Repeat…* isn't offered there (Q5). ↻ is `RotateCw`, the glyph the ADR names, apart from sync's two-arrowed `RefreshCw`. Repeats is listed in Settings → Properties after Someday ("yes / no", its "chip" box), which is where a built-in chip's default is set ([PROP-13]); in the catalogue after Someday, so it follows Notes among the chips. `FlagField` and `FLAG_FIELDS` are the settable yes/no fields (`YesNoField`, `YES_NO_FIELDS` all of them, which the row decoder reads), so every flag list leaves `repeats` out by its type, pinned by a type test.
- **Why:** 8c-1 is a field and a drawing, 8c-2 the screens; each reviewed better alone, as 8b was. A derived type can't forget a new read-only yes/no; a hand list could.

## D140 — a repeat that can't be read, in the reopen and delete toasts (R-426, [UI-104], 2026-11-11)

- **Question:** the scoped review's R-426: deleting an open task whose repeat can't be read said "it no longer repeats", while reopening an occurrence of such a series said nothing of it. Does a repeat that can't be read count for these two toasts?
- **Options:** count it for both (it is a stored repeat, and `repeats` is yes); count it for neither.
- **Picked:** neither, as a completion treats it ([DATA-51]: nothing acts on a repeat that can't be read; `completionPlan` completes it as a plain task). "Still repeats" and "no longer repeats" are said only of a repeat that reads; `hasRepeat` (set, read or not) stays what the field, *Remove repeat* and `repeatSelected` ask.
- **Why:** the toasts report how the series moves; a repeat nothing can act on moves nothing, and the two toasts then agree.

## D141 — the builder opens on the picker's reading of a day (R-423, [UI-102], 2026-11-11)

- **Question:** on a month's last day the picker suggests *Every month on the last day*, while *Custom…* opened on "every month on the 30th" with its own warning. Should the builder start where the picker's suggestion is?
- **Options:** keep the date; start on *Last day* (and on a 5th weekday, the last one), as the suggestions do.
- **Picked:** start where the suggestions are: one function (`dayParts`) says what a day gives a repeat, and both build from it.
- **Why:** *Custom…* opens on the rule the picker would have suggested; one reading of a day, two callers.

## D142 — the builder's *Repeats* row offers the date the phrase names (R-422, ADR 204 decision 14, Q6, 2026-11-11)

- **Question:** "every mon from deadline" on a task with no deadline (Q6: the deadline gets the first occurrence) drew *do date* as chosen, while the phrase, the preview and the write used the deadline; pressing *do date* did nothing. Offer the named date, or drop it to the default when the builder opens?
- **Options:** offer it; drop it.
- **Picked:** offer it: core's `anchorChoices` always includes the date the controls name, and says which choice is on; the component draws what it is given.
- **Why:** the row shows what will be written, and pressing another date changes it; dropping it would silently undo what was typed.


## D143 — quick entry's repeat: the split's base module, the piece's form, the toast's note (ADR 204 decisions 9, 19, 20; [CMD-60], 2026-11-12)

- **Question:** decision 19 splits `quick-entry.ts` into `quick-end-pieces.ts` and `quick-repeat.ts`, but the stages read one another (the markers need a value reader, the end pieces need the markers' types, the parser needs both); and the ADR leaves open where a repeat piece may start, how long it may be, what `/repeat`'s completion inserts, and what a created task's toast says when it has a repeat but went nowhere unusual.
- **Options:** (split) keep the shared reading in `quick-entry.ts` with a cycle, or a fourth module for it; (piece) any words, or only from `every`; (completion) the phrase lower case, or as shown; (note) "Repeats every Mon" alone, or after the undo label.
- **Picked:** a fourth module, `quick-scan.ts` (tokens, fields, values), so the four import one way (dependency-cruiser refuses cycles); a repeat piece starts with `every`, at most 30 words (`REPEAT_WORDS`, its time included), which keeps the reading back cheap; completion inserts the phrase as shown (`every Thu `), which reads back the same; a new task's note is the undo label or the Inbox note, then " · Repeats every Mon" (`repeatsText`, the words the ↻ chip's tooltip and the set toast use).
- **Why:** each is the smallest choice that fits the code: no cycle; the phrases all start with `every` ([CMD-59]); the canonical form is what the app shows everywhere; the toast keeps naming the task, as [CMD-30] does, and adds what the summary line promised.


## D144 — the hold after completing a repeating task: its spec ID, how its step is named, what the list leaves out (ADR 204 decisions 8, 21–25; [CMD-61], 2026-11-12)

- **Question:** ADR 204 amends [CMD-33] for the hold, a rule of its own as long as [CMD-33] already is; it leaves open how *Undo completion* learns which step to take back (the handle is an object of the app's undo history), where the handle travels ("the `undoable` event"), how the hold knows which held subtasks were completed with the series, and what the list does with a held task's live rows where it is also drawn as a parent's context.
- **Options:** (spec) more words in [CMD-33], or an ID of its own; (step) an argument the checkbox passes, or a context field from the pinned target; (handle) on the plain `undoable` event, or on the `series` event `undoable` emits (decision 20's "one event, from `undoable`"); (subtasks) a count, as the toast needs, or their ids; (live rows) leave out only the matched row, or every row of a held task.
- **Picked:** [CMD-61], named from [CMD-06], [UI-17] and [UI-48]; `heldStep` on the command's context, worked out from the pinned target as `repeatSelected` is, so no undo handle passes through a component; the handle on the `series` event's completed step, the event the hold already reads; `others` as ids (the toast takes their count); every live row of a held task left out while held (`withHeld`), for its 2 seconds. (8e-2) A held row's `updated_at` is read right after the step, not at the first refresh after it (decision 22's words): that refresh can bring another device's change with it, which the hold would then never see.
- **Why:** a reader finds the rule and its tests by one ID; a context field keeps the ui free of core's undo objects and lets `when` refuse a step no longer held; the plain `undoable` event is read by every command's tests, which would all change for a field one reader needs; ids are what drawing them checked needs; a held task's row is the snapshot alone for 2 seconds, which a parent's context row elsewhere doesn't change in a way a person notices.

## D145 — a reminder for a task with no title; the planner's "full" sentence (ADR 200 decisions 43, 44, 46; [UI-105], [UI-106], 2026-11-13)

- **Question:** ADR 200 names a reminder's title as the task's title and the summary's names as titles, and says Settings "says so when full", without the words; a task may have no title (lesson 6: a synced row holds anything).
- **Options:** (no title) a stand-in word ("Untitled"), or the body alone; in the summary, named by a stand-in or counted in "N more"; (full) a count of what was left out, or a sentence that the rest follow.
- **Picked:** a reminder with the body alone (macOS shows the app's name above it); in the summary such a task is counted, never named; "Up to 60 reminders are planned at a time; the rest follow as these pass."
- **Why:** the app names no untitled task anywhere with a word of its own (an empty row is empty), and a stand-in would be a new word to translate and to keep in step; the count left out changes at every plan and says nothing a person can act on, while the sentence says why a far reminder isn't listed yet and that nothing is lost.

## D146 — Settings → Notifications: the morning time's control, the switch's commands, the section's place (ADR 200 decision 44; [UI-106], 2026-11-13)

- **Question:** decision 44 names *Morning summary at* and *Notify on this device* without their controls; the time is shown in the time format ([UI-98]).
- **Options:** (time) a native time field, the picker's time box ([CMD-57]), or a list of times; (switch) one command with an argument, or two as Sync's (`sync.resume`/`sync.pause`); (place) a section of its own, or rows in General.
- **Picked:** a list of every quarter of an hour (and the stored time when another device or an import set one off it), each in the time format; `settings.notifyOn`/`settings.notifyOff` under a `CommandSwitch`, with `settings.notifySettings` for the link, none in the palette; a section *Notifications* after General.
- **Why:** a native time field follows the system's 12/24-hour, not the setting, and the time box is a typing field made for a task's dates; a list is a keyboard path and a finger's on the phone; two commands are ADR 164's switch; a palette entry in a browser would turn on nothing ([UI-107]); the spec names Settings → Notifications.

## D147 — the Mac's scheduler: which reminder each number macOS holds is; the plugin's permissions; System Settings (ADR 200 decision 49; [UI-106], [UI-108], 2026-11-13)

- **Question:** the plugin at 0.5.0-rc.16 lists pending notifications with their number, title, body and schedule, never their `extra`, so the scheduler can't read back which planned reminder each is; the plugin's default permission set allows push, channels and more; there is no opener plugin for System Settings' link.
- **Options:** (keys) work each key out again from the title, body and time macOS lists, or keep the keys on this device beside its list; (permissions) the default set, or those used; (link) a new opener plugin, or a command of the app's own.
- **Picked:** the keys kept on this device (`REMINDER_KEYS`, a device's own local value, changed under the windows' lock), read against macOS's pending list: a number macOS no longer holds is gone, a number with no key kept is withdrawn; the nine permissions the scheduler and the click use, in a capability for macOS alone; `open_notification_settings` in `lib.rs`, running macOS's `open` on the pane's fixed address.
- **Why:** a time macOS lists comes back in its own form and a title can repeat, so a key worked out again could replace what didn't change or keep what did; macOS's list stays the truth for what is still to come; least privilege for a plugin new to the app; one fixed address needs no plugin.

## D148 — notifications kept on while the OS has no answer for the app (R-456; [UI-106], 2026-11-13)

- **Question:** the switch reads on when notifications are on and macOS isn't refusing; the planner plans only when macOS allows. With the setting on and macOS's answer forgotten (a reset, a new signature, B-75) the switch is on and nothing is planned, silently.
- **Options:** (a) the switch reads off, and a tap asks again; (b) on, with a line "Notifications need allowing again".
- **Picked:** (a), through one core `notifyState` the planner and Settings both read.
- **Why:** it needs no new words, the tap that turns it on is already the one that asks, and the switch never claims what isn't happening.

## D149 — a date property's fixed time set in another zone, in the pane (R-465; [PROP-27], [UI-98], 2026-11-13)

- **Question:** a deadline set at 17:00 in Kolkata shows "in Kolkata" beneath it in the pane (D108); a date property's fixed time doesn't.
- **Options:** the zone line for date properties too, or built-in dates only.
- **Picked:** the zone line for date properties' fixed times, in the pane's row; the chip keeps one line.
- **Why:** [PROP-27] says such a time is "fixed like a deadline's", and [UI-98] gives the zone line to the panes' date rows without exception.

## D150 — where the repeat builder's focus starts under a finger (R-467; [UI-102], 2026-11-13)

- **Question:** the builder focuses its phrase line on open; on the iPhone that likely raises the keyboard over its toggles, *Ends* and *Repeat*.
- **Options:** the phrase line everywhere; the form under a finger and the phrase line with keys.
- **Picked:** the form under a finger (`pointer.finger`), the phrase line with keys; the phone test asserts no text field has the focus.
- **Why:** the builder is a form of choices first; the other sheets where nothing need be typed choose their own focus; a finger taps the line when it wants to type.

## D151 — a reminder clicked at a cold launch against text kept from the last run (R-442; [UI-110], [UI-90], 2026-11-13)

- **Question:** a cold launch both opens a clicked reminder's task and restores the entry's kept text in its view; today the restore runs last and undoes the click.
- **Options:** (a) the click wins: its task opens; the kept text comes back as the entry's draft without switching the view; (b) the kept text wins, the click selecting the task only if that view shows it.
- **Picked:** (a): the restore is queued before clicks are listened for.
- **Why:** the click is the person's latest act and [UI-110] promises the task opens; [UI-90] promises the text survives, which a draft keeps.

## D152 — a repeat with no second date within the horizon (R-458; [DATA-53], [DATA-54], ADR 204 decision 5, 2026-11-13)

- **Question:** "every 11 years" or "every 3 years on 29 feb" is accepted and ends at its first completion, the engine finding nothing past ten years.
- **Options:** refuse it ("has no second date in the next ten years"), or allow it with a builder warning.
- **Picked:** refused in `repeatPlan`, like a repeat with no first date; a repeat with an end is unaffected.
- **Why:** a repeat that quietly becomes a one-off is worse than a clear no, and the refusal is the same kind [DATA-53] already makes.

## D153 — a reminder's click from a screen or the view editor (R-441; [UI-110], [UI-67], 2026-11-13)

- **Question:** a warm click opens its task behind Settings, Help, the Trash or the view editor, skipping [UI-67]'s question.
- **Options:** the click's own path closing what it finds; one action shared with the palette.
- **Picked:** one "open from outside the list" action (leave the editor, asking about changes; close a screen; open the view or task), used by the palette, the click and B-90's path.
- **Why:** [UI-110] says "as choosing it in quick find does"; one path, so the agent and a phone's deep link get it too.

## D154 — the notification words until Phase 7 (R-444; [UI-106], [UI-107], 2026-11-13)

- **Question:** the words name macOS and write the display name by hand; Phase 7's words per platform wait on Q128.
- **Options:** neutral words now; macOS's words now with the name from `APP_DISPLAY_NAME`.
- **Picked:** macOS's words, the name from `APP_DISPLAY_NAME`, the 60 from `PLANNED_AT_MOST`, the button showing its command's title.
- **Why:** only the Mac reminds today, so its words are right; the fixed point is fixed now and the guard added; Q128 decides the rest with the iOS build.

## D155 — the scheduler's first plan in each process (R-439; ADR 200 decision 49, [UI-106], [UI-108], 2026-11-13)

- **Question:** the plugin's pending list holds only what this process scheduled, so after a relaunch earlier reminders can't be seen or withdrawn.
- **Options:** cancel everything this app has pending at each process's first plan; keep the numbers in local state and cancel them by number; wait for an upstream fix.
- **Picked:** the first plan of each process cancels all of this app's pending reminders and clears `REMINDER_KEYS`, then schedules; dropped at a reviewed plugin bump that lists what the OS holds.
- **Why:** it is exact whatever an earlier process left (a number kept locally misses one an older build scheduled), costs one call per launch, and the plan rebuilds everything at once anyway.

## D156 — re-planning on waking and on a clock change (R-457, R-453; [UI-108], ADR 200 decision 46, 2026-11-13)

- **Question:** [UI-108] promises a re-plan on waking and when the clock changes; the app re-plans on a refresh and a focus only, and its day tick runs only while shown.
- **Options:** reword [UI-108] to what is built; build the triggers.
- **Picked:** built: the one minute ticker (R-453) posts a plan when the wall clock has moved more than a minute from what it expected (a wake, a clock change) or the day changed, and keeps ticking for this check while the Mac app is hidden; the permission is re-read on a page shown as well as a focus.
- **Why:** the plugin turns each time into a span from now, so a clock change shifts every pending reminder; the check is a comparison in a tick that already runs.
- **Amended (2026-11-13, building R-457; review F2 of 759dd94):** no tick while the page is hidden. The minute's tick runs only while shown (`whileShown`, R-306) and notices a wake, a clock set or a zone change at its next turn, the page shown again included; a second timer path for a hidden Mac window would be the only one in the app, for a case the next shown minute catches. The cost, accepted: a zone or clock change while the Mac app's window is hidden (minimised, or behind a full-screen app) leaves the reminders the OS holds shifted, as spans planned before it, until the window is shown; a sync change arriving meanwhile plans them again. [UI-108] says so.

## D157 — the chooser and the coverage map retired with the end-to-end step of `verify:fast` (R-445; ADR 205, 2026-11-13)

- **Question:** the owner chose Q122 (a): no end-to-end test in `verify:fast`. Whether the coverage map and the chooser stay (for a later chooser) or go.
- **Options:** keep the map recorded and the chooser's code, unused; retire both, keeping `verify:fast`'s docs-only rule and its "already passed" skip.
- **Picked:** retire both (`choose.ts`, `record.ts`, `coverage.ts`, `syntax.ts`, `imports.ts`, the fixture's JS coverage, the map in the report); `verify:fast` keeps the docs-only plan and ADR 122's skip, now keyed by HEAD; the run log keeps old records, their modes named as the chooser's.
- **Why:** unused code and a recording that costs Chromium ~40% of a full run every 10 commits buy nothing; a chooser, if ever wanted again (Q122's (b)), would be redesigned and measured first, and git keeps the old one.

## D158 — the deploy's override and what counts as a passing full run (R-446; ADR 205, [SYNC-14], 2026-11-13)

- **Question:** Q123 said the deploy refuses a commit with no passing full run unless overridden with a reason. The override's form, where its reason is kept, and whether a docs commit after a pass needs a run of its own.
- **Options:** an environment variable or a flag; the reason printed only, or kept in the deployment; any later commit needs its own run, or the full run's own rule (only docs since a pass needs none).
- **Picked:** `--without-full-run "<reason>"` (a flag without a reason refused), its reason in the Pages deployment's commit message (Pages' dashboard lists it); the full run's own `fullRunPlanFor` decides: a pass on the commit, or only docs (docs/spec too) since one; the run log is this machine's, where deploys run.
- **Why:** a flag is seen in the command the owner runs; the deployment's own record keeps the reason beside what it shipped; the full run already treats a docs-only change after a pass as tested, so the deploy agrees with it rather than asking for a run that would run nothing.

## D159 — ADR 103's strict snapshot comparison after `verify:fast`'s snapshots went (review F2 of c9eba67; ADR 205, 2026-11-14)

- **Question:** ADR 103's guard (the owner's, in conversation) compared strictly, in `verify:fast`, the stories rendering a changed component; with no snapshot in `verify:fast` (Q122 (a)) it ran nowhere but `visual -- --update`.
- **Options:** say the guard is lost and ask; carry it into the full run.
- **Picked:** carried into the full run: its `visual` step compares strictly the stories rendering a component changed since the last passing full run (`fullRunPlanFor`'s `since`; the commit itself when none), set through `STRICT_STORIES_ENV` (`fullRunEnv`); `npm run visual -- --update` adds the same base's changes to what is unpushed (`strictBase`, review F1 of af9f390), so it rewrites what the full run fails.
- **Why:** the owner accepted the guard and Q122 moved the snapshots, not the guard; the full run is where snapshots run now, and before every deploy, so the guard keeps its effect with no new mechanism.

## D160 — the word for ADR 191's row under a finger (R-466, 2026-11-14)

- **Question:** R-466 asked for ADR 191's "held" row to become "lifted", `row-press.ts`'s own word; but `lifted` already names another signal there (the raised row, until it drags or is let go), while the held key stays through a drag.
- **Options:** `lifted` (two meanings again); `underFinger`.
- **Picked:** `underFinger` (and `rowUnderFinger` for its maker), leaving `lifted` as it is and "held" to [CMD-61].
- **Why:** the finding's aim is one meaning per word in one component; reusing `lifted` would move the clash, not remove it.

## D161 — how the series hold tells a held row changed (R-471; ADR 204 decision 22, [CMD-61], 2026-11-14)

- **Question:** the hold ends when a held row's `updated_at` moves; §3 tells a change by a counter or an identity, and this device's own later edit of a held row also ends it, which decision 22 didn't say.
- **Options:** a per-row counter in the change tracker (none exists: it counts changes for the whole account); comparing the rows' values; keep `updated_at` as a reasoned exception and state the own-edit case.
- **Picked:** keep `updated_at`, the exception reasoned in `series-hold.ts`; decision 22 (as built) and [CMD-61] say that a later command here ends the hold too, drawing the row as it is now; a store test of it.
- **Why:** the stamp moves with every write that wins, from any device; its one miss (an older edit arriving late to another column) shows when the hold's 2 seconds end anyway, so a per-row counter in the tracker would buy nothing a person sees. An edit made here to a held row is one the person wants to see, so ending the hold is right, now stated.
## D162 — which tests run under three host zones (R-474; ADR 073 decision 8, 2026-11-14)

- **Question:** the three-zone run was four hand-listed files; about 20 of Phase 6's zone tests were outside it. Derive it, and how wide, at what cost.
- **Options:** every core and filter test (141 files: about 88 CPU-seconds, 9 s on the Mac, per zone, so about 4 minutes of CPU over three zones in every tier); those that read dates or times: import a module of dates, times, the clock, reminders or repeats, make a clock, an instant or a JS `Date`, ask `Intl` or `toLocale…`, or name a time zone (38 files after review F2 of 410972f: about 24 CPU-seconds, 5 s, per zone).
- **Picked:** the second, `READS_TIME` in `vitest.config.ts` over filter's, core's and ui logic's tests, in every tier as before; `tests/integration/three-zones.test.ts` holds the four old files and three of Phase 6's in it and tests the pattern both ways.
- **Why:** a reader of the host's zone sits where dates and times are handled, and those files say so in their imports; the whole of core would quadruple the cost for tests that never touch a date. All 38 pass in Kolkata, UTC and Los Angeles today.

## D163 — when `AppOptions` takes the host description (R-443, ADR 207 decision 2's guard, 2026-11-15)

- **Question:** the guard says `AppOptions` takes the host and the notifier and phrase store are built only from it; in unit 0 nothing in the store reads the host.
- **Options:** pass `host` into `AppOptions` now, unread; move the notifier's construction into the store; build both only from the host in the app's wiring and add `host` to `AppOptions` with its first reader.
- **Picked:** the third: `devicePhrases(host, …)` and `deviceNotifier(host, …)` are the only ways to build them (`tauriNotifier` no longer exported); `AppOptions` takes the host in unit 3, with the words per OS (B-153).
- **Why:** an option no code reads is dead code (rule 6); the store tests inject fake notifiers, which stay as they are; the type half that matters (nothing builds the shell's notifier or Keychain store but from the host) holds now.

## D164 — iOS's notification words and settings link (ADR 207 decision 3 and unit 3, [UI-106], 2026-11-15)

- **Question:** what the iOS app's Settings → Notifications names, and where its button goes; how the words learn the OS.
- **Options:** the words: *iOS* on both, or *iPadOS* on the iPad (the shell's `os` is `ios` on both; telling them apart means reading the user agent or UIKit's idiom); the link: the notifications page itself (`UIApplicationOpenNotificationSettingsURLString`, iOS 16 on), or the app's page in Settings (`UIApplicationOpenSettingsURLString`, any iOS), whose first row is Notifications; the OS's name carried by `AppOptions` (B-153), or by the notifier.
- **Picked:** *iOS* on both; the app's page in Settings, the button titled *Open notification settings* on every OS (the command's one title); the `Notifier` carries its `os`, so the store reads the words from the notifier it already has, and `AppOptions` takes no host (B-153 closed: its first reader is served without it).
- **Why:** the spec's examples and ADR 207 name iOS, and one name per shell keeps the host from reading the user agent (R-443); the app runs on iOS 15 (decision 1), where the notifications page's constant doesn't exist, and a missing data symbol stops an app at launch; the words exist only where a notifier does, so the notifier is their natural owner.
- **Amended (the owner, 2026-11-26, B-218, 40e74e0d):** with the minimum iOS at 17 (ADR 207's amendment), the button opens the app's notifications page itself (`UIApplicationOpenNotificationSettingsURLString`, iOS 15.4 on, not 16 as written above); the words are unchanged.


## D165 — the word a repeat over the Workdays is shown with (ADR 210 decision 5, 2026-11-17)

- **Options:** keep `every weekday` as the shown form and use it for the monthly one too ("the last weekday"); or show `workday` in both, reading `weekday` as well.
- **Picked:** `workday` shown (`every workday`, `every month on the last workday`); `weekday` and `workday` both read, in any phrase.
- **Why:** the setting is *Workdays*, and the word now means its days, not Monday to Friday; "the last weekday" reads to some as "the last Mon–Fri" and to others as "the last of the seven"; Todoist reads both words. A repeat already set shows `every workday` from now on; typing `every weekday` still works.

## D166 — which workdays a monthly rule can name (ADR 210 decision 2, 2026-11-17)

- **Options:** the first and the last only (Todoist's); the 1st to the 5th and the last (a monthly weekday's set); any position (`BYSETPOS` 1 to 23).
- **Picked:** the 1st to the 5th and the last.
- **Why:** the same ordinals as a monthly weekday, so one reader, one picker control and one phrase pattern serve both; the 2nd or 3rd workday is a common payroll date; past the 5th is rare enough to wait for a request (the ADR's *Revisit if*).

## D167 — how the Workdays are stored (ADR 210 decision 3, 2026-11-17)

- **Options:** one setting holding the set (a list or a mask), a whole value under §4 rule 2, needing the owner's approval; or one yes/no row per weekday, as each built-in field's chip row.
- **Picked:** one row per weekday, `workday:MO` … `workday:SU`; a day never set reads as the default (Monday to Friday a workday, the weekend not).
- **Why:** each day is changed on its own (a toggle), so two devices changing different days both keep theirs; it needs no new kind of setting, and its reader is the chip rows' yes/no.

## D168 — a numbered-workday rule whose days aren't the current Workdays (ADR 210 decision 5, 2026-11-17)

- **Options:** show it as `workday` anyway (wrong when the setting has changed); or name its days.
- **Picked:** name them: `every month on the last of Mon, Tue, Wed, Thu and Sun`, which reads back as the same rule; a weekly rule names its days as it always has.
- **Why:** decision 4 makes a rule mean its stored days; a phrase that says otherwise would mislead and wouldn't read back to the same rule.

## D169 — where the two new forms are offered (ADR 210 decision 7, 2026-11-17)

- **Options:** quick entry and typing only; or also the picker's suggestions and the builder.
- **Picked:** both. The picker suggests, from the date the repeat follows, `every year on the 4th Thu of Nov` after its day of the year, and `every month on the 1st workday` or `… on the last workday` when that date is its month's first or last workday. The builder's monthly *On* adds *a workday* beside *days* and *a weekday*; its yearly row adds *a weekday* beside the date.
- **Why:** [UI-102]'s suggestions are made from the date the repeat follows, each form it can hold; a form only typed would be hidden.

## D170 — the cleared-storage screen's words beyond the iPad (ADR 211 decision 3, 2026-11-18)

- **Options:** the ADR's words as written ("by iOS or by you"; "this account never synced"); or the OS the app runs on, and words that stay true when sync was removed before the clearing.
- **Picked:** "by <OS> or by you", <OS> being iOS or macOS (the screen shows on the Mac too, when only the web data was cleared); with no relay in the mark, "This device wasn’t syncing, so its tasks can’t come back.", as the mark holds the relay this device used last, none once sync was removed.
- **Why:** "by iOS" on a Mac is false; "never synced" is false for an account whose sync was removed on this device and may live on elsewhere, while "this device wasn't syncing" is true in both cases.

## D171 — Help's page on removing Cinnabar from a Mac (ADR 211, 2026-11-18)

- **Options:** a page in every build; or only in the Mac app. Its steps: the owner's list (Erase first, the WebKit and Caches folders, the Keychain item); or that list with the tasks kept first and the shell's mark's folder.
- **Picked:** only in the Mac app, the last of Help's pages; the owner's steps, after "keep your tasks first" and with `~/Library/Application Support/<bundle id>` (ADR 211's mark), ending with what a reinstall without them does.
- **Why:** the folders and the Keychain item are the Mac app's alone (a browser's data is the browser's to clear, an iPhone's goes with the app); erasing deletes the tasks, so the way to keep them comes first; the mark's folder is data the app leaves too, and its own ADR added it.

## D172 — the native app's back swipe (2026-11-19)

- **Question:** the owner, on TestFlight build 1867: a swipe from the left edge, which in the installed web app goes back from a view to the views screen, does nothing in the native app.
- **Options:** leave it (ADR 207's check only asked that the swipe do nothing harmful), or turn on WKWebView's back-forward gesture, off by default, from the shell.
- **Picked:** turn it on, on iOS (`allowsBackForwardNavigationGestures`, set on the main web view when the shell starts); the Mac app has no edge swipe to gain.
- **Why:** [UI-83] already relies on iOS's back gesture (its picture of the views screen, P2): the web view's own gesture runs the same history the installed web app's does, so the native app behaves as the owner uses the web app, with no app code of its own.

## D173 — the background wake's words and log (ADR 208 and its amendment, 2026-11-19)

- **Options:** Q133's line as the owner wrote it ("…reach this iPhone…"), or with *this device*; the log's lines as raw event names, or words.
- **Picked:** *this device* (the iPad shows the line too, as [UI-106]'s iOS words do, D164); the log in plain words, one line per step, each layer's own, at most 50 lines; *Copy* oldest first, to read as a sequence.
- **Why:** the owner reads the log on the road, so it says what happened; one line per layer is what tells a web view that didn't run from a wake iOS never gave (the amendment's point).

## D174 — what a key typed ahead queues in its field runs in its turn (ADR 053's amendment, B-160, 2026-11-20)

- **Question:** review F3 of 043eabb: the fix for B-160 (an Enter typed ahead made its task behind a later Esc, the task lost) runs work queued from inside a job, which ADR 053 decision 3 forbids.
- **Options:** the runner's `within`, around the one place a typed-ahead key is replayed (`type-ahead.ts`); or pinning the entry row at the Enter's dispatch so its submit runs at the tail even when a later Esc has closed the row (fixes the entry row only, not the row editor's save or a picker's choice behind later keys, nor the quick filter's narrowing behind a ↓).
- **Picked:** `within`: one place, every field a replayed key reaches; decision 3 stands elsewhere.
- **Why:** the class is "work a typed-ahead key starts in its field runs behind keys pressed after it"; one fix at its one source covers every field, where the other would fix one field and leave the rest.


## D175 — the entry row’s line before anything is typed (ADR 212’s amendment, point 7, 2026-11-20)

- **Question:** point 7 says the line shows the group's value "before anything is typed"; the line's form with a title missing is "Needs a title · …", which reads as a complaint before the person has typed a letter.
- **Options:** "Needs a title · Priority P2"; the value alone, "Priority P2"; a lead such as "New task · Priority P2".
- **Picked:** the value alone; once anything is typed the line is the usual one ("Creates “…” · Priority P2", or "Needs a title · #home · Priority P2" when only parts are typed).
- **Why:** nothing has been typed, so nothing is missing yet; the value is the one piece of news, and the usual lead returns as soon as there is a title or a part to speak of.

## D176 — reordering the built-in views (ADR 218, 2026-11-22)

- **Question:** ADR 218 lets a view move up and down "within its group" and keeps built-in views out of groups, but doesn't say whether the built-in views can be reordered among themselves.
- **Options:** the built-in views keep their seeded order (*Move view up* and *down* refused or disabled on them); or they form a section of their own and move within it, as a group's views do.
- **Picked:** a section of their own: `moveView` moves a built-in view among the built-in views, never out of them ([DATA-66]).
- **Why:** the sidebar, ⌘1–9 and Settings → Views draw the built-in views as one block, and a person who uses Today more than the Inbox wants it first; it costs nothing beyond the one rule every section already follows, and a disabled *Move view up* on Today would read as a bug. Built-in views still never go into a group (ADR 218's *Revisit if*).

## D177 — `next 0d` once a span of N days covers N days (ADR 220, 2026-11-22)

- **Moot:** ADR 222 superseded ADR 220 the same day; `next 0d` stays today.

- **Question:** the owner chose that `next Nd` covers N days, today included (ADR 220). Today `next 0d` and `past 0d` are allowed and mean today alone; under the new counting they cover no day. What happens to them, typed and stored?
- **Options:** keep 0 meaning today (two ways to write one span, and a rule that counts N days except at 0); read 0 as an empty span (a saved view shows nothing, without a word); refuse 0 when typed or saved, and read a stored 0 as needing repair, as any stored filter this version refuses.
- **Picked:** refused when typed or saved ("A span needs at least 1 day: `next 1d` is today."), as `next 0h` already is; a stored 0 reads as needing repair with that reason.
- **Why:** one counting with no exception, the same as the hour spans; a view saved with `next 0d` says what is wrong and how to fix it instead of quietly showing nothing. `next 0d` is rare (none in the built-in views or the fixtures).

## D178 — ADR 221's stored forms for days and day names (2026-11-22)

- **Question:** ADR 221's stored form writes an offset as `{ offset, unit }`, with `{ offsetDays }` "still read, written as the new form only when the filter is saved again", and numbers a day's name 0–6. Two details it doesn't weigh: a device not yet updated reads any form it doesn't know as needing repair (P5's decoders), and the app numbers days 1–7 everywhere else (the week start, [DATA-27]; `weekday`, `weekdayNamed`).
- **Options:** as written (a view merely saved again on an updated device, its words unchanged, reads as needing repair on the owner's Mac app until it is rebuilt); or days keep their stored forms (`{ offsetDays }`, `{ nextDays }`, `{ pastDays }`), and only the new units take new ones (`{ offset, unit: 'w'|'m'|'y' }`, `{ next|past, unit: 'w'|'m'|'y' }`), so one form per meaning and nothing that reads today stops reading; a day's name numbered 0–6 or 1–7.
- **Picked:** days keep their forms, the new units and spans their own; a day's name `{ weekday: 1–7, which: 'coming' | 'next_week' | 'last' }`, 1 = Monday, as the week start counts (`next_week` after the owner's amendment of decision 3, 2026-11-23).
- **Why:** P5 asks only that a view keep its period; rewriting a form an older device reads gains nothing and breaks that device for a view nobody changed. One numbering of weekdays in the code leaves no off-by-one between the filter and the settings.

## D179 — how far a relative date may reach (ADR 221, 2026-11-23)

- **Question:** review F3 of a1852af: unit 1 bounds every date and span from today at ten years, the old forms (`today+Nd`, `next Nd`, `past Nd`) included, which had no bound; no decision said so.
- **Options:** bound only the new units; bound every form at ten years, as `now` is ([FILT-22], D121).
- **Picked:** every form, ten years (3660 days, 522 weeks, 120 months, 10 years); a stored view past it reads as needing repair with "A date can be moved by at most ten years."
- **Why:** an offset past the calendar's end made the date code throw (`today+99999999d`: "Invalid time value", checked 2026-11-23), so the old forms had a silent crash, not a freedom; one limit for every unit, the one `now` already has; no view in the fixtures or built-ins comes near it.

## D180 — a summary's kinds for a task Today lists without a date that day (ADR 225 decision 3, 2026-11-23)

- **Question:** ADR 225 lists Today's tasks in the summary "each with its kinds that day … and overdue for a date before that day", but doesn't say what a task with a date that day and another before it says, nor one Today lists with no date at all (a Today narrowed to a tag).
- **Options:** the kinds that day and "overdue" beside them ("Send invoice (due and overdue)"); the kinds that day, else "overdue" when a date is before it, else nothing.
- **Picked:** the kinds that day; when none falls that day, "overdue" for a date before it; with neither, the title alone ("Notes").
- **Why:** "due and overdue" reads as a contradiction; a task due today is today's whatever else it missed; a title alone is what a Today of undated tasks lists.

## D181 — how each morning's Today is read (ADR 225 decision 2, 2026-11-23)

- **Question:** ADR 225 (and the owner's request) said one query, each day's tasks chosen from it by `evaluateFilter`, and raw SQL a query per day, within the planner's 200 ms at 10,000 tasks. Built so, the plan took 455 ms (1,425 ms in raw SQL) on the loaded Mac: Today matches about 4,000 of the 10,000 tasks every day (overdue ones), and judging them in JavaScript per day, with their whole rows read, was most of it.
- **Options:** keep the ADR's mechanism and raise the budget; one query whose columns say, for each day, whether a task matches (the filter compiled with that day as today, as `viewCounts` counts several views), only a task's id, title and dates leaving the database.
- **Picked:** the one query with a column per day, raw SQL included (no query per day); each task's dates read once for all the days. 105 ms (raw SQL 90 ms) at 10,000 tasks.
- **Why:** the budget is the owner's (OQ-28); SQL already judges Today for the list itself (`compileFilter`, §3's one way), so the summary and the list use the same compiler, and raw SQL needs no second path. Decision 2's substance stands: Today's own stored filter, one definition, raw SQL supported.

## D182 — what a filter that doesn't read says about another app's words (ADR 227's neighbour, item 1y (e), 2026-11-23)

- **Question:** the filter review (item 1y (e), every recommendation taken by the owner, 2026-11-22) asked for messages for other apps' words and a "did you mean"; which words, what each says, and how near a typo must be.
- **Options:** rewrite each form silently into this language's (Todoist compatibility); refuse it with what to write instead; leave the parser's raw message.
- **Picked:** refuse with what to write instead ([FILT-30]): `p1`–`p4`, `no date`, `@tag`, `overdue`, `not done`/`not open`, `and`/`or`, `in (…)`, a bare `today`/`tomorrow`; only when the filter doesn't read, never inside quotes; and, for an unknown field, the one name at most two edits away (insert, delete, change, swap), none on a tie.
- **Why:** one way to write each thing keeps saved views and Help simple, and teaches the language at the moment it is needed; rewriting would make two spellings stored as one and hide the language. Two edits catch the review's typos (`priorty`, `todya`) without guessing wildly.

## D183 — the details of ADR 229's words (2026-11-23)

- **Question:** the owner accepted the principle (a change reads the same before, after and whichever way) and its five cases; how a built-in field is named, several tasks, a reorder, where the words come from, and what is left out.
- **Options:** word each command's label by hand from its arguments; word every value change from the step's `ChangeSet` through the drop toasts' describer.
- **Picked:** from the `ChangeSet`, through `describeChange` (ADR 229 decision 1); a built-in field by its name as Settings shows it ("Due date"), a property by its name; "3 tasks: …" for several; "Moved" for a reorder alone; a change of time alone left as it is (B-194), and the tints out of scope.
- **Why:** words from what was written make two paths to one change read the same by construction, and say which way a toggle went; the name a person sees, not the key, is "the person's words"; the time format isn't known to the toasts yet, so time words would be wrong for a 12-hour setting.


## D184 — how ADR 224's phone build changes Evolu for its measure (2026-11-23)

- **Question:** the owner said yes to Evolu changed for diagnostics only; how the change is carried.
- **Options:** a patched copy of Evolu's files (`patch-package` and a `postinstall` step, a new tool and an install script to approve); a fork; a Vite plugin of ours that inserts the timing into Evolu's files as the iOS build bundles them.
- **Picked:** the Vite plugin (`scripts/lib/evolu-trace.ts`), applied when `TAURI_ENV_PLATFORM` is `ios`, to the page's and the workers' bundles; each insertion at a line of Evolu's that must occur exactly once, which a test checks against the installed Evolu, so an upgrade that moves one fails the test, never the build silently.
- **Why:** no new tool or install script (rule 11), nothing changed in `node_modules`, the web and Mac builds untouched, and the change removed at the launch by deleting one plugin.

## D185 — a repeat's given date, and the repeat picker's line, in ADR 229's words (2026-11-24)

- **Question:** the owner accepted the series' toast saying a moved date as "Do date → …" (ADR 229's amendment of 2026-11-24); review F1 and F2 of 873183c asked about a date the repeat gives a task that had none, and the picker's line before it ("Do date moves to …", "Due date set to …").
- **Options:** leave both as built ("Do date Mon 16 Nov" for a given date; "moves to" / "set to" in the picker); or both in the one describer's words.
- **Picked:** both "Do date → …": a given date is a change of value, and the picker's line says beforehand what the toast says after.
- **Why:** ADR 229's principle, which the owner accepted: one wording for a change, the same before (decision 3) and after (decision 1), whichever way it was made.

## D186 — ADR 233's thresholds (2026-11-25)

- **Question:** the owner chose to reload when the database is stuck and nothing waits; after how long a hide, and how long unanswered.
- **Options:** a hide of any length, 30 s, 60 s; unanswered after 1 s, 1.5 s, 3 s.
- **Picked:** a hide of 60 s or more; unanswered after 1.5 s; at most one reload a showing.
- **Why:** the Mac's stalls came only after sleeps of minutes, the phone's after a few minutes locked; a sound database answers the probe in milliseconds (the slowest sound answer logged after an unlock was 0.4 s, build 2217, 07:50), and a stuck one on the phone answers one message per ~4 s, so 1.5 s sits clear of both. The first logs after the launch revisit both (ADR 233 decision 3).

## D187 — Diagnostics' *Copy* as a key, not a command (2026-11-26)

- **Question:** Q143 was answered "commands with keys, hidden from the palette" for Diagnostics' *Copy* and *Clear*; but a command runs in the queue, after the click or key has been handled, and iOS allows the clipboard only while it is (ADR 144).
- **Options:** *Copy* a queued command (its copy refused on iOS); a command that runs at the key, outside the queue (a second way to run commands, against §3); *Copy* a declared key (⌘C while no text is selected) and a button, as the sync dialog's and Settings → Sync's copies are.
- **Picked:** *Copy* a declared key in `DIAGNOSTICS_KEYS` and its button; *Clear* the command `help.clearDiagnostics` (not in the palette), run by its button and ⌘⌫ in the same scope.
- **Why:** the copy has to start in the handler to work on the phone, and every copy of the app already works this way; *Clear* has no such limit, so it is a command, as Q143 asked.

## D188 — the iOS app's export when the share sheet doesn't open (2026-11-26)

- **Question:** R-556: in the iOS app, a share sheet refused (the tap too long past) or failing fell back on an `<a download>` click that the web view gives no sign of honouring, then said "Exported all data". What should it do instead?
- **Options:** keep the download and say nothing; skip the download and say nothing was saved, to try again; a toast with a button that opens the sheet again (a new tap; the toasts have no such action yet).
- **Picked:** where the host has no download the person sees (`Host.downloads`, false in the iOS app), `saveFile` uses the share sheet whatever the pointer (an iPad with a trackpad has no other way), answers `unsaved` when it doesn’t open, and the toast says "The export wasn’t saved: the share sheet didn’t open. Try Export again." ([UI-91]). Browsers, iOS Safari included, keep the download.
- **Why:** a person must never believe a backup exists that may not; the share sheet works (the Simulator, ADR 236), so the fallback is rare, and a second try is the simplest way on. A toast action would be new UI for a rare case.

## D189 — a reminder's number never handed out twice (2026-11-27; [UI-108])

- **Question:** the owner's Mac delivered an 8:00 reminder, then it vanished from Notification Center: at 11:01 a new plan gave the next day's morning summary number 1, the lowest free once the 8:00 one had fired, and macOS (as iOS) replaces a notification it has shown by a new request under the same identifier (its log: "found delivered … Removing"). How should numbers be chosen? The owner asked what happens when the numbers run out, and whether to restart from 1 at a limit.
- **Options:** the lowest free number (as before: reuses a fired reminder's number within hours); a counter kept on the device, from 1 to the most the OS takes (2,147,483,647), then from 1 again past any still held; a number made from the reminder's key (stateless, but distinct reminders can collide).
- **Picked:** the counter (`REMINDER_NEXT`), wrapping after 2,147,483,647, skipping numbers the OS still holds; with none kept (a device from before, or an unreadable value) it starts past every number with a kept key (`firstReminderNumber`); a fired reminder's key is let go at the next hand-over, so the kept keys stay as many as the plan's. The owner's choice of a limit-and-restart is this, at the OS's own limit: at a few hundred new reminders a day it takes millions of years to come round, and a lower limit would only bring the replacing back sooner.
- **Why:** a reminder someone didn't see in time is exactly the one Notification Center must keep; the counter is the simplest rule that never replaces one, and its state is one number on the device.

## D190 — the Mac app's update notice: where it asks, how, when, and its words (ADR 219 amendment 2, 2026-11-28)

- **Question:** the first amendment left the notice's words and its check to its unit; the owner chose to release now (amendment 2, points 1–3).
- **Options:** the page fetching the address (the Content-Security-Policy opened to https, and GitHub's release files send no CORS headers, so a fetch from the page fails) or the shell; in the shell, a Rust HTTP crate or the system's `curl`; the address GitHub's API or the website's domain.
- **Picked:** the shell, with `curl`, behind an `update-check` feature only the release command turns on; the website's domain forwarding to GitHub's latest release (decision 1); decision 7's times; the web app's banner words adapted, *Download* opening the Install page.
- **Why:** no new dependency and no change to what the page may reach; the host can move without stranding installed copies; one banner and one set of words for both kinds of update.

## D191 — the detail pane closes when nothing is selected (2026-11-29; [UI-119])

- **Question:** opening another view empties the selection but left the pane "open", unseen; the next single click on a row then opened that task's details, and a click on a checkbox showed them for one frame before [UI-48] closed them (seen at 91 s in the quickstart video's v4). The spec said nothing about the pane across a selection that empties.
- **Options:** close it in each path that empties the selection (opening a view, ending the selection mode, the phone's stack), or once, wherever the selection empties.
- **Picked:** once: the pane's owner closes it whenever the selection is empty.
- **Why:** one rule covers every path, the ones not yet written too; a single click selecting is [UI-69]'s promise.

## D192 — ADR 243's details: the lines' words, how often a repeated line is written, the thresholds (2026-12-01)

- **Question:** the owner chose the lines (ADR 243: "Let us do all six", then more for the iPhone, and Q151); their wording, how a repeating error or sync failure is kept from filling the 1,000 lines, and the start's sync budget were left open.
- **Options:** every occurrence written; a rate per (where, kind) with a count carried forward; only changes written.
- **Picked:** the wording of each line, the start's sync budget (30 s, by the clock), a slow showing on the Mac from 1 s, as iOS's (ADR 223's second amendment), and the shell's reload of a page whose process ended at most once a minute (ADR 243 decision 11: without a bound, a page dying as it starts would reload without end; the design review's second pass). The rule for repeats was first picked here as once a minute; the design's independent review showed it could fill the log in a night, and the owner chose grace and backoff instead (ADR 243 decision 2).
- **Why:** the thresholds are those the log already uses, so the Mac's lines read as the iPhone's.

## D193 — how the task's footer marks an agent's change (2026-12-06; [UI-05], [AGENT-06])

- **Question:** ADR 250 decision 2 says a task an agent changed last names it, "the name marked as an agent's", with the example "Changed by Hermes · agent"; the footer's sentence is "Created 27 Sep · updated by <who> <when>".
- **Options:** "updated by Hermes · agent 2h ago" (the example's mark, inside the sentence); "updated by Hermes (agent) 2h ago" (collides with names such as "Claude (Mac)"); "updated by agent Hermes 2h ago"; an agent's label whose name is empty, "updated by an agent".
- **Picked:** "updated by agent Hermes 2h ago", and "updated by an agent" for an empty name; the ADR's example left as written.
- **Why:** the mark reads as part of the sentence for any name a token is given, and the footer keeps its one form.

## D194 — the home time zone's controls (2026-12-06; [DATA-42], ADR 128 decision 6)

- **Question:** [DATA-42] says Settings → General shows "a picker of the platform's zones with this device's first (with none set it says so and offers this device's)" and the palette has "Set home time zone…"; their shape and words were left open.
- **Options:** a native list of about 420 zones in Settings beside the palette's picker (two lists, the native one matching only first letters); Settings opening the palette's picker; the zones named as the platform names them, or by a table of current names.
- **Picked:** one picker for both, as *Change theme…*'s: Settings shows the zone ("Not set" while none is) and the command's button; the picker lists this device's zone first, marked "(this device)", then the current one if the platform's list lacks it, then the platform's zones, the current one ticked, typed text narrowing it. Names as the platform gives them, underscores as spaces. The note under the row: "The zone an AI agent uses for “today”; each device keeps its own." A device whose reported zone the setting refuses starts the account unset, with a warning in the log.
- **Why:** one list to search by typing, on the keyboard and the phone alike; the platform's names need no list kept by hand (Chromium's old names: B-246).

## D195 — what `get_task` lists beside the task (2026-12-06; [AGENT-22], ADR 250 decision 13)

- **Question:** decision 13 and [AGENT-03]'s table name "its open subtasks" and "its recent done copies" without saying how many or how deep, nor what a task not live answers.
- **Options:** every open task below it, or its open children with their counts; a number of occurrences or a time window; properties without a value listed or left out; an error or an answer for a task not live.
- **Picked:** its open children, each with how many are open below it (the agent reads further with `get_task`); the last 10 done occurrences; only properties it has a value for (a yes/no's no is none, as its chip); a task in the Trash or gone answers which.
- **Why:** the list's shape (a task and its open count, [UI-10]), small answers the model can act on, and the chip's rule for what has a value, so the agent and the list agree.

## D196 — how a stale edit is told (2026-12-06; [AGENT-23], ADR 250 decisions 4 and 17)

- **Question:** decision 4 says a field "whose stored value differs" is refused, the expected value being "the field as `get_task` returned it"; it doesn't say which part of a value read with its context (an inherited date, a flag following its parent) is compared, how the notes are digested, nor what "differs" can see under sync.
- **Options:** the effective value alone, or with the task's own setting; a whole date group or the member set; a hash from the platform or one in core; a promise of no lost edit, or one bounded by what has synced.
- **Picked:** a flag compared as its value and own setting, a date as its whole group (date, time, zone, source), a property as its value with its source and a date's zone, since that is what the write replaces; the notes by FNV-1a 64 in core (a change detector, no platform crypto in core); the check bounded by what this device has heard, said in [AGENT-23] with `get_context`'s caught-up answer.
- **Why:** an own setting changed under the same effective value is a change the person made; a write can't promise more than the replica knows, and saying so lets the agent check it has caught up first.

## D197 — the agent's words where no command makes the same change (2026-12-06; [AGENT-24], [UI-72])

- **Question:** the owner's answer to the unit 4 plan's question 5 is the commands' words, new ones only where none exist; some agent steps have no command: an update of several fields of several tasks, an update setting a repeat with other fields, `move_task` changing nothing (two commands disagree), a whole undo.
- **Picked:** "Edited 3 tasks" beside the row editor's "Edited “X”"; a repeat in an `update_task` call of its own (refused with other fields: it may move a date, and its words are the repeat's); `move_task` unchanged as a drop says it, "Already there: nothing changed."; a whole undo's words left to 4g-2.
- **Why:** each is the nearest existing sentence or keeps the agent's step to one the app words already. An update whose change the words can name only in part (a priority beside a title) keeps its fallback whole, as the app's commands do; saying the named part too would be new behaviour for the app as well, for the owner if wanted.


## D198 — removing an agent's token (2026-12-07; [AGENT-25], ADR 250 decisions 1 and 9)

- **Question:** the unit 5 plan's review (S1): removing a token, the person's first move when one leaks or misbehaves, would delete its undo list, the one thing that repairs what it did.
- **Picked:** removing a token revokes it and nothing else: its steps, ceiling counts and answers stay and age out with the day, and the command line can still undo its steps; only `forget` (the whole installation) removes them.
- **Why:** principle 4 ("nothing an agent does is beyond undoing for a day") holds even for a token taken away; it also removes the purge and its races with calls already accepted.

## D199 — reading tasks with no home time zone (2026-12-07; [AGENT-15], ADR 128)

- **Question:** the unit 5 plan's review (S9): [AGENT-15] refuses "a tool that needs today" without a home zone; deciding per filter whether it reads today has no owner, and every task's dates read in a zone anyway.
- **Picked:** without a home zone every tool reading tasks or counts (`list_views`, `run_view`, `query`, `get_task`, `list_trash`) refuses with [AGENT-15]'s words; `get_context`, `list_properties` and `list_tags` answer. Repairs run in the host's zone until one is set.
- **Why:** one simple rule, no reader of the host's zone behind the person's back; setting the zone is one choice in Settings, made once.

## D200 — the full run's memory thresholds (2026-12-07; ADR 252)

- **Question:** the owner accepted that the full run checks free memory before it starts and stops its own steps when memory runs low; the thresholds were left to the author.
- **Picked:** start only at 35% free or more; stop below 10%; a sample every 30 s.
- **Why:** on the 48 GB Mac, 35% leaves the run about 16 GB before the 10% line, more than its dozen browsers were seen to need; 10% is above where macOS starts ending its own services. A first calibration: the memory record of the next runs says whether they hold.

## D201 — the agent's paging cursor (2026-12-07; [AGENT-35])

- **Question:** the unit 5 plan's review asked for a cursor holding the last item's (order key, id), so a page resumes after it even when it has left the list. A list's order is not always (order key, id): the Trash is newest first, then title; a view sorted by date or grouped lists in its own order.
- **Picked:** the cursor names the page's last item by its id; the next page starts after that item in the list as read now. A cursor whose item has left the list since (restored, deleted forever, or from another list) is refused with words saying to start again.
- **Why:** resuming "after a sort key" would mean comparing in each list's own order outside the query that orders it, a second copy of every sort that could disagree with SQLite's. An id needs no such copy, and items added or removed before it move nothing. The cost, starting over when the last item itself went, is rare and said plainly.

## D202 — where a write tool's meaning lives (2026-12-07; ADR 250 decision 14, unit 6's plan)

- **Question:** a write tool turns its call into an operation: phrases read, [AGENT-10]'s Inbox default, [AGENT-16]'s deltas, `expected` pairs, a choice needed. In the tool (`apps/agent`) or in core?
- **Picked:** core's `agent/steps.ts`, a step per tool, run only by `runner.step(token, request, input)`; `apps/agent` holds the schemas, the words for the model and the answer's layout. The guard: `runner.step` takes an input, never an operation, and the import rule (renamed `agent-writes-through-runner`) keeps operations out of `apps/agent`.
- **Why:** each of those decides a value (architecture §2's test: a phone reimplementing it could answer differently), and with no operation reachable from `apps/agent` a write can't go around the runner's checks.

## D203 — `update_task` and a status (2026-12-07; [AGENT-12])

- **Question:** [AGENT-12] reopens through `update_task`'s `status: "open"`; ADR 250 added `reopen_task`.
- **Picked:** `update_task` takes no status; `complete_task` and `reopen_task` are the one way each.
- **Why:** one way per job (architecture §3); `updateTasks` already refuses a status; the words and checks of a completion or a reopening are those tools'.

## D204 — a choice needed, as the model reads it (2026-12-07; [AGENT-04], ADR 250 decision 5)

- **Question:** the spec says a choice (open subtasks, a tag merge, a tag's deletion) is "returned as an error"; decision 5 says "results the model can act on".
- **Picked:** a tool result marked `isError`, saying how to call again, with the ids; never a protocol error. Like a stale edit, it writes nothing and keeps no `request_id`.
- **Why:** both texts hold; a protocol error is not shown to every model, and a kept `request_id` would make the real call answer "already done".

## D205 — the person's allowance past the ceiling (2026-12-07; [AGENT-30])

- **Question:** the person allows "240 tasks"; run again, the step may change more or fewer.
- **Picked:** the allowance is the count asked about: a step within it goes through and counts; one changing more is asked about again.
- **Why:** the person answered a number; a step larger than it was not what they allowed.

## D206 — binding the person's answer to one call (2026-12-07; ADR 250 decision 8)

- **Question:** how the answer to 2026-07-28's *input required* is bound so it can't be replayed or moved.
- **Picked:** a request state signed by the SDK's codec with a key made at start (never stored: a restart asks again), holding the token's id, a digest of the call's arguments, the count and a nonce used once, for 10 minutes; checked inside the tool's handler, so every failure is a refusal the audit log records.
- **Why:** decision 8: "bound to that one call and can't be replayed"; checking in the handler keeps [AGENT-07]'s rule that every call with a token is recorded.

## D207 — the 2025-era sessions' limits (2026-12-07; [AGENT-37])

- **Picked:** 8 open sessions per token, 64 in all (past which a new one is refused, never closing another token's), 30 minutes idle; another token's request on a session answers as an unknown one (404); a session reads its token afresh on each request and closes when the token's entry changes.
- **Why:** Hermes opens one or two; limits keep a token from holding memory without bound; a session id must tell another token nothing.

## D208 — `cinnabar-agent undo` (2026-12-07; ADR 250 decisions 9 and 23)

- **Picked:** the command asks the running service through a Unix socket in the installation's 0700 folder; the person's undo checks no preset or `request_id` (it is the person's, not the token's), only the home zone; a name a removed and a live token share is refused, listing both.
- **Why:** decision 23 says the command line asks the running service, so one process holds the replica; a socket in the folder reaches only the folder's user, with no new port. A token lowered to Look after a mistake must not stop the person undoing it.

## D209 — the write tools' hints (2026-12-07; ADR 250 decision 5)

- **Picked:** `destructiveHint` true for `update_task`, `delete_task`, `delete_view`, `rename_tag`, `delete_tag`, `update_property` and `undo`; false for the rest; `idempotentHint` false for every write.
- **Why:** each of those can take away what is there; a retry is safe through `request_id`, not by the call's nature.

## D210 — `update_view` and the sidebar section (2026-12-07; [AGENT-23])

- **Picked:** `section` only in a call of its own (through `moveViewToGroup`, checked against what `list_views` gave); with another field, refused, nothing written.
- **Why:** a section is not a field of a view's edit; two steps' words for one call would mislead. As a repeat is alone in `update_task`.

## D211 — `update_property`'s input (2026-12-07; ADR 250 decision 4)

- **Picked:** changes (`add`, `relabel`, `order`), made into the new options list in core from the stored one inside the step; an order missing a stored option is refused; nothing removes one.
- **Why:** the options are a whole value (§4 rule 2); a list read minutes ago would drop an option another device added since.

## D212 — one way to ask the person (2026-12-07; ADR 250 decision 8, spike §5)

- **Picked:** the SDK's *input required* for both revisions: on a 2025-era session its legacy shim asks with a real elicitation. The client's capability is checked first, so a client that can't ask is told how the person raises the ceiling.
- **Why:** the spike described two paths; the SDK already carries the second, so one path is less code and one set of checks.

## D213 — which token `cinnabar-agent undo --token <name>` means (2026-12-07; [AGENT-28], unit 6's plan S12)

- **Question:** S12 says the name resolves "to the live token first" and that "an ambiguous name (a removed and a live one)" is refused listing both; for that very case the two disagree.
- **Picked:** a name one token has had (live, or removed within its day) means that token; a name several have had is refused, listing each with when it was added and removed, and `--added <time>`, as `token list` shows it, picks one.
- **Why:** a removed token's steps stay reachable for its day ([AGENT-25]), so a live token reusing the name mustn't hide them, nor be picked silently in their place; `token list` already shows each token's added time, so the person can name the one they mean.

## D214 — the ceiling's words for a step that changes no task (2026-12-09; ADR 250 Amendment 3, [AGENT-30])

- **Question:** a step that changes no task now counts as one toward the ceiling; the refusal ("This would change 1 task") and the person's question ("Hermes wants to change 1 task") would say what isn't so.
- **Picked:** the ceiling stays counted in tasks, and such a step's words say what it is: "This changes no task but counts as one; this token can change 0 more this hour (its ceiling is 100)." and "Hermes wants to make a change that counts as one task (New view); its ceiling is 100 an hour, and 0 are left. Allow this once?"
- **Why:** one unit for the ceiling keeps `token set --ceiling`, `get_context`'s `ceilingLeft` and the README as they are; a second unit ("changes") would rename all of them for a rare case.

## D215 — the bytes a token's steps add: the bound and its words (2026-12-09; ADR 250 Amendment 4, [AGENT-45])
- **Question:** Q153's (b) bounds the bytes a token adds per hour, as sync measures them, asked about past it as past the task ceiling; it left the number, whether it has a setting, and the words.
- **Picked:** 10,000 bytes for each task of the token's ceiling, per rolling hour (1,000,000 at the default 100), with no setting of its own; the words in bytes, as [SYNC-02] states its limit: "This would add 500,000 bytes; this token can add 300,000 more this hour (its byte limit is 1,000,000)."
- **Why:** one number for the person to choose (`--ceiling`), already in the README, `token set` and `get_context`; a second setting would add a flag, a settings field and a reader for a need not seen. Ten thousand bytes a task is about thirteen times what a new task with a paragraph of notes takes (742 bytes, measured), so ordinary use doesn't meet it, and it holds a runaway to about 24 MB a day against a 100 MB quota. Bytes in digits match the one size limit the person can already meet ([SYNC-02]).


## D216 — ADR 253's stored-forms gate and its feed's forward (2026-12-09; ADR 253 decisions 3 and 4)
- **Question:** decision 3 refuses a release whose commit writes a stored form the latest app can't read, without saying how that is seen; decision 4's forward must name the version, as GitHub's "latest" is the app's.
- **Picked:** the schema diff of synced tables against the latest app release, plus a refusal when the commits since it touch a stored form's owner (derived from the code: storage's schema, core's repairs, the modules whose write checks the readers' test pairs) unless the person gives `--stored-forms-checked "<reason>"`, kept in the release's notes; the website's forward moved by one line each release, `release:agent -- --check-feed` refusing until it answers the new version.
- **Why:** the home time zone was a setting's value with no column, which a schema diff alone misses; a catalogue of every value form is new work with no owner; the trip-wire is derived and asks the person at the one moment it matters. The forward follows the ADR's words and is checked; a fixed feed release would swap its file in place.


## D217 — ADR 254's plan as revised by its design review (2026-12-09; ADR 254 decisions 1–5)
- **Question:** the plan's five questions and the review's B1 (the Mac release waits days for Apple while `main` moves on) and S3 (a guard counted from the mark asks on nearly every web deploy late in a cycle).
- **Picked:** the mark names the App Store build, and `release:mac -- --publish` judges the files it built (their commit's version, changelog and build number) instead of HEAD (Q1 (c), B1); `deploy:web` with no mark refuses unless the reason is given (Q2 (a)); a reason given is recorded with the commit it covers and the guard counts from the later of the mark and that record (S3); the Mac-only set is the shell but the iOS project, plus test code, the Mac's release scripts, a version bump and docs (Q3 (c)); the Mac's switch is a sentence in [UI-81], its row named in [UI-22] (Q4 (a)).
- **Why:** each keeps ADR 254 as accepted. Judging the built files ties the iOS build, the Mac release and `v<X>` to one commit without freezing `main` for a review of days; a reason recorded once per change stops the guard from becoming a rubber stamp; the Mac-only catalogue follows decision 4's words ("the Mac's release files") with `storedFormOwners` as the safety rule.


## D218 — ADR 256's details: the agent's locks held by the system (2026-12-17; ADR 256 decisions 1–7)
- **Question:** the owner chose a lock the system holds over patching the takeover race or deferring it (B-269); its mechanism, file names, the move from the old lock, the words and the wait were left.
- **Picked:** Node’s own SQLite, an exclusive transaction left open on `service.lock.sqlite` and `settings.lock.sqlite`, never removed (the design review's D1: not exclusive locking mode); the paths only `lock.ts` can read; Linux's update stops the service before replacing the program; a taker waits up to a second; asking takes and lets go at once, never creating the file; the words lose the process id; the old names removed by `forget` as leftovers; `ProcSubset=pid` left to B-270.
- **Why:** SQLite is already the agent's, in the Node it ships, and its locking is the file system's own on both systems, with no native module to sign; new names keep an old JSON lock from ever being opened as a database, and an update never runs two versions side by side; a lock file removed while held would let a second taker lock a new file of the same name, so none is removed; a second's wait keeps `status`'s check from refusing a starting service; the process id was only for the words, and keeping it would need a file of its own read without the lock.


## D219 — ADR 257's design check (2026-12-17; ADR 257 decisions 2 and 3)
- **Question:** the design check of ADR 257's plan (after the owner accepted it) found the guard hook would throw, and so block every command, on a run whose record isn't written yet (E1); a process id reused could exempt a stray step (E4); a hung run would hold the lock with no hour's limit (E5); a brief check could send a taker to sleep 5 s (E6).
- **Picked:** a run is named by one phrase `runningFullRun` makes (`words`), "a full run (just started: its commit not yet known)" when its record isn't there, which the hook's refusal uses; the exemption is a random run id in `CINNABAR_FULL_RUN`, matched against the record, a run not yet named exempting nothing; the waiting words say a hung run holds the lock until its process is stopped, naming its pid; taking the lock waits a second first.
- **Why:** each keeps the owner's decision (the system's lock, the record for words and exemption only) and closes a way it could fail: one phrase means one place that can't throw on missing details; an id made for the run can't be matched by a leftover variable or a reused pid; a time limit would bring back the stale-lock guess the ADR removed.

## D220 — R-738: what a reminder's click says of a task in the Trash (2026-12-19)

- **Question:** the scoped review of 2026-12-19 (R-738) found two readings of a task that isn't live, opened from outside the list: a reminder's click says "That task is deleted" for one in the Trash, gone for good or not synced here; a link (B-227, [UI-124]) tells the Trash from gone.
- **Picked:** one reading (`readTaskWhere`) and one pair of sentences for both: "That task is in the Trash", and "That task isn't on this device: deleted for good, or not synced here yet"; [UI-110]'s sentence changes to them. A done task stays as it is: a reminder says it's done, a link opens it (ADR 250 decision 18, the owner's answer 3).
- **Why:** ADR 239 makes opening from outside the list one way; the click and the link name the same states, and the link's words are the more exact, so the click takes them. The click's diagnostic line ([UI-113]) follows: "its task was in the Trash" or "its task wasn’t on this device", as a link's line already says (its fix, 3c34c0e).

## D221 — ADR 267's figures: ESLint's memory per thread and its margin (2026-12-29; ADR 267 decisions 1 and 3)
- **Question:** the owner chose to cap `arch:check`'s ESLint threads by free memory; the memory a thread needs, the base and the margin kept free were left.
- **Picked:** 2.5 GB a thread over a 5 GB base, rounded up from the 2026-12-07 measurement (25 GB at ten threads, 12.5 GB at four: about 2.1 a thread over 4.2); ADR 252's stop line (10% of the total) kept free; never fewer than one thread, never more than the cores but four.
- **Why:** rounding up predicts 30 GB at ten threads against 25 measured, a margin for a larger codebase; keeping the stop line free means ESLint alone can't make a full run stop itself; one thread is slow (206 s) but never fails, and a squeezed machine is rare.

## D222 — ADR 268's two details: what names no day, and a small word after a date (2027-01-02; ADR 268 decisions 3 and 4)
- **Question:** the owner chose to read dates at the start of quick entry as at the end, a month alone excepted. Two readings weren't discussed: chrono reads a length of time as a date ("3 days", "a day", "2 weeks"), and the date reader lets a phrase end in a filler word ("friday at").
- **Picked:** a length without "in", a period (`this month`, `next year`, a bare `weekend`) a part of the day (`morning`) and a span of days (`monday - friday`) stay title text at the start, while `next week`, `next month` and `this weekend` are read; a date read forward never ends in a filler word, after a marker (`/do fri at the gym`) as well as at the start, and neither does a repeat. At the end of the text both read as before.
- **Why:** a length names no day, the reason the owner accepted for a month; "A day at the zoo" as a task called "the zoo" is the harm that exception prevents. A word dropped from the title is a loss nobody asked for, and the marker's case is the same mistake, so one rule closes both.
