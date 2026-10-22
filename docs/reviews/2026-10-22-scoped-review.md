# Scoped review, 2026-10-22 (ADR 170)

Reviewed up to: `86622bc`

This review follows [prompt.md](prompt.md), section "Scoped review". It covers 0c71825e..86622bc4: 146 commits, the two sessions that fixed the 2026-10-20 report's findings, plus B-31 (49bbd5c, a7ee6bb), ADR 168 (a6e5327), ADR 169 (ebeb906, 492cf57) and ADR 170 (86622bc). Ids continue from that report's last one, R-212.

**How it was done.** Six read-only reviewers each took a slice of the 2026-10-20 findings (R-126–R-140, R-141–R-154, R-155–R-162 with R-191–R-202, R-163–R-170 with R-185–R-190 and ADR 170, R-171–R-184, and R-203/R-212/B-31/ADR 168/ADR 169/R-154's press fix). Each reviewer checked that finding's Status against HEAD and searched the whole repo for the class in every form. The merge re-read the cited lines. The guard's two gaps (R-222) were confirmed by running `scripts/review/guard.mjs`'s exports in the scratchpad.

**Found fully fixed:** R-126–R-129, R-131–R-135, R-137, R-139–R-147, R-149, R-150, R-152–R-156, R-158–R-161, R-164, R-165, R-168, R-169, R-171–R-176, R-178, R-180–R-185, R-187–R-203. ADR 170's implementation (`scripts/arch/periodic.ts`) matches its decisions, and no trace of the 7-day review or its pause is left in `scripts/`. ADR 169's loop repair has no second copy, since the other walks over `parent_id` are bounded. B-31's banner classification has one owner (`apps/app/src/errors.ts`, `forwardFaults`). No finding is structural.

Half-fixed findings of the 2026-10-20 report: R-130, R-136, R-138, R-148, R-151, R-157, R-162, R-163, R-166, R-167, R-170, R-177, R-179, R-186, R-212 (each listed below under its new id).

## Findings

#### R-213 The row editor's save is still a store wrapper action around `task.rename` (R-148 half-fixed)
- **Status:** done, 2026-10-22: the list runs `task.rename` on the edited task through `useCommand` (`TaskList.vue`'s `saveRowEdit`, ADR 164) and emits `end-rename`; App.vue only ends the edit and moves focus; `saveRowEdit` is gone from `commands.ts` and `store.ts`; `command-wrapper-action` catches the `const x = (…) => run('…'` form.
- **Severity:** debt.
- **Evidence:**
  - `apps/app/src/state/commands.ts:230`: `const saveRowEdit = (id, edit) => run('task.rename', edit, on([id]))`, exported at `apps/app/src/store.ts:246`.
  - The path to it: `packages/ui/src/components/TaskRow.vue:80` emits `rename`, `TaskList.vue:363` re-emits it, and `App.vue:358` hands it to `rename()` (`App.vue:203-208`), which calls `s.saveRowEdit`.
  - The same command already runs the ADR 164 way in `DetailPane.vue:50` (`run('task.rename', { args: { title }, tasks: [id] })` through `useCommand`) and in `TaskList.vue:151`.
  - Signature `command-wrapper-action` (`scripts/arch/signatures.ts:458`) matches only an object-property wrapper (`name: (…) => d.run(…)`). It does not match a `const` arrow that calls `run(`. The signature tests even use this line as a let-through sample (`scripts/arch/signatures.test.ts:91`, `scripts/arch/arch.test.ts:275`).
- **Canonical:** the list runs `task.rename` with `{ args: edit, tasks: [id] }` through `useCommand`, as the detail pane does (ADR 164 decision 6). App.vue keeps only ending the edit and moving focus back to the list. `saveRowEdit` goes from `commands.ts` and `store.ts`.
- **Guard:** widen `command-wrapper-action` to the `const x = (…) => run(` form, with this line as its caught case. Change the two tests that use it as a let-through sample.
- **Spec/ADR:** none (ADR 164 decision 6 already says this).

#### R-214 The browser is read and classified a second time for ADR 168's Safari line (R-138 half-fixed)
- **Status:** done, 2026-10-22: core's `isIosSafari(platform, userAgent)` (`device.ts`) is the Safari rule, tested over the iOS browsers' user agents; the app's `BrowserHost` carries its answer and `installed`, from the platform App.vue read once, so nothing classifies the browser twice; ADR 168's "Where this lives" says so. Guards: the type (`BrowserHost` has no user agent to reread) and signature `platform-read-twice` (`platformName(` only in App.vue and device.ts).
- **Severity:** minor.
- **Evidence:**
  - `apps/app/src/App.vue:36-37` reads the browser once, with the comment "R-138: the browser read once": `platformName(navigator.userAgent, navigator.maxTouchPoints)`.
  - `App.vue:103` then builds `browserHost(navigator, window)`. `apps/app/src/keep-data.ts:23-24` reads `userAgent` and `maxTouchPoints` again.
  - `keep-data.ts:28-31` (`inSafariTab`) calls `platformName` a second time. It also adds a platform rule of its own in the app, `/CriOS|FxiOS|EdgiOS/`, beside core's `device.ts`.
  - Signature `navigator-platform` (`scripts/arch/signatures.ts:369-371`) sees only `navigator.platform`, so it missed both.
- **Canonical:** core's `device.ts` classifies the browser: either `platformName`'s answer tells a Safari tab apart, or an `isSafariTab(...)` sits beside `keyPlatform`, unit-tested over the user agents the tests already list. App.vue reads the host once, and the platform name, the key platform and the Safari answer all come from that one reading. `BrowserHost` carries the `PlatformName` instead of the raw user agent.
- **Guard:** the type (`inSafariTab` takes a `PlatformName`, so recomputing it doesn't compile), plus `platformName(` allowed only in `App.vue` by signature.
- **Spec/ADR:** a one-line amendment to ADR 168 decision 2 (where the rule lives).

#### R-215 ui still looks a property up by key by hand, out of `property-lookup`'s scope (R-136 half-fixed)
- **Status:** done, 2026-10-22: `ConditionRow.vue` asks filter's `findField`; signature `property-lookup` covers `packages/ui/src` too, with reasoned exceptions for Settings' display rows in `PropertySettings.vue`.
- **Severity:** minor.
- **Evidence:** `packages/ui/src/components/ConditionRow.vue:18`: `props.ctx.properties.some((p) => p.key === field)`. The line above it already uses filter's owner, `findField`. Signature `property-lookup` is scoped to `packages/core/src/**` and `apps/*/src/**` (`scripts/arch/signatures.ts:471-472`), not `packages/ui/src/**`. R-136's Status exempted only `PropertySettings.vue`'s display rows.
- **Canonical:** filter's owners, `findField` with `builtinField` (`packages/filter/src/fields.ts`), which ConditionRow already imports.
- **Guard:** add `packages/ui/src/**/*.{ts,vue}` to the signature's scope, with a reasoned exception for `PropertySettings.vue`'s display rows.
- **Spec/ADR:** none.

#### R-216 The number syntax is still written twice; the grammar doesn't call `parseNumber` (R-130 half-fixed)
- **Status:** done, 2026-10-22: the grammar's `Number` calls literals' `parseNumber` (an import in the grammar's initializer); the property test still holds them equal.
- **Severity:** minor.
- **Evidence:** `packages/filter/src/literals.ts:23` (`NUMBER = /^-?[0-9]+(?:\.[0-9]+)?$/`, behind `parseNumber`) and `packages/filter/src/grammar.peggy:124` (`"-"? [0-9]+ ("." [0-9]+)?` then `Number(n)`). Q70's decision (`docs/reviews/2026-10-20-decisions.md`) and ADR 071 decision 6 say both call one `parseNumber`. The property test at `packages/core/src/values.test.ts:36-39` holds the two equal, so this is drift the test would catch, not a bug.
- **Canonical:** the grammar's action calls `parseNumber` on the matched text. Alternatively, R-130's Status says why two copies held together by the test are enough.
- **Guard:** the existing property test.
- **Spec/ADR:** none.

#### R-217 An import in merge mode checks [TREE-01]'s depth over the file only (R-179 half-fixed)
- **Status:** done, 2026-10-22: `importData` hands `importProblems` the tree a merge would leave (`treeAfter`: the stored live tasks with the file's rows that would be written laid over them, by `written`, the rule `importTable` uses too); test in `import-checks.test.ts` (a file task under a stored chain at the limit, refused; fails without the fix).
- **Severity:** minor.
- **Evidence:** `nestedTooDeep` (`packages/core/src/operations/import-checks.ts:102-106`) calls `tooDeep` (`packages/core/src/tree.ts:127`) over the file's own live tasks (`:98`). In merge mode (`packages/core/src/operations/import.ts:84-98`), a file task whose parent is a stored task not in the file counts as top level. A newer file row that re-parents a stored task is also judged only within the file. So a merge can put a task more than 256 levels down. `docs/spec/hierarchy.md:12` ([TREE-01]) says an import that would do that is refused.
- **Canonical:** in merge mode, run `tooDeep` over the stored live tasks with the file's rows laid over them, the same view of the tree the write will produce.
- **Guard:** an `import-checks` test, `[TREE-01]`, that merges a file task under a stored chain 256 deep. It fails today.
- **Spec/ADR:** none.

#### R-218 "Is the list sorted by hand?" is answered three ways, and the operations take the answer as a flag (R-177 half-fixed)
- **Status:** done, 2026-10-22: one answer, `ordersByHand(view)` (`sorting.ts`: sorted by hand, or no view); `moveAmongSiblings` and `dropTasks` take the `view` and ask it themselves (no `manualSort` flag); the commands and `drag.ts` ask it too.
- **Severity:** minor.
- **Evidence:**
  - `packages/core/src/commands/tasks.ts:22` (`manualSort`): false without a view.
  - `commands/tasks.ts:300` (the drop): `!ctx.view || isManualSort(ctx.view)`, true without a view.
  - `apps/app/src/drag.ts:78-80` (`viewSorted`) agrees with the drop.
  - `moveAmongSiblings` and `dropTasks` take `manualSort: boolean` from their caller (`packages/core/src/operations/tasks.ts:113`, `:126-128`). So R-177's "the operation checks it" holds only as long as callers are honest, and the agent will be one.
  - Suspicion: the list probably always has a view, in which case `!ctx.view ||` defends against something that can't happen (rule 6).
- **Canonical:** the operations take the view's sort (or the view) and decide with `isManualSort` themselves. One helper answers the question for the commands and `drag.ts`.
- **Guard:** the type: no `manualSort: boolean` parameter on an operation.
- **Spec/ADR:** none.

#### R-219 A task's title is read outside core's decode in two other ways (R-162 half-fixed, in core)
- **Status:** done, 2026-10-22: one reader, `storedTitle` (`query.ts`), for every title core reads: `decodedText`, `LiveTask` (its `title: string`), `loadSchema`'s scan (`taskState`, the filter's `titleOf`), `paletteTasks`, the cycle and orphan repairs (and the orphan's parent), `listTrash` and the import's two task names; `pinTaskAsView` names the view `task.title`. `listTrash` reads `deleted_at` as text or none, and `formatDeletedAt` shows nothing for none or a text that isn't a time. Test: `stored-readers.test.ts` (a stored null title in each reader; a Trash row without a time), `format.test.ts`. Any other value that isn't text (a number Evolu's untyped columns keep as one) reads as '' by `storedTitle`'s construction; the test stores null, which every adapter holds.
- **Severity:** debt.
- **Evidence:**
  - `decodeTaskRow` reads a stored title that isn't text as `''` (`packages/core/src/query.ts`, `decodedText`).
  - `LiveTask` (`packages/core/src/tasks.ts:100`) decodes only `status` and `parent_id`, so `liveTask`/`liveTaskOrNull` leave the title `unknown`. `pinTaskAsView` names the view `String(task.title)` (`packages/core/src/operations/views.ts:165`), so a stored null makes a view called "null".
  - `listTrash` declares the row as `{ title: string; deleted_at: string | null }` (`tasks.ts:319`), then reads `String(r.title ?? '')` and `r.deleted_at as string` (`:329`). A numeric title shows as "5" in the Trash but `''` in the list.
  - Synced and imported rows can hold anything (lesson 6), so one row's title reads differently on different screens.
- **Canonical:** one reading of the built-in columns. `LiveTask` carries `title: string` from `decodedText`, and `listTrash` uses the same reader. The `String()` calls and the `as string` go.
- **Guard:** the `LiveTask` type with a decoded title. Add a non-text title case for `pinTaskAsView` and `listTrash` to `stored-readers.test.ts`. B-40's lint would catch the cast.
- **Spec/ADR:** none.

#### R-220 A second plain button look is still drawn, at a height no token gives (R-157 half-fixed)
- **Status:** done, 2026-10-22 (D31): 32px is `--control-h-dialog`, and `.dialog-button` is a modifier of `.button`; nothing moves on screen (the changed components' stories pass strictly).
- **Severity:** minor.
- **Evidence:** `packages/ui/src/styles/app.css:235-248` (`.dialog-button`) repeats `.button`'s declarations (border, radius, `--pane` background, ink, cursor) at a raw `height: 32px`. `.button` uses `--control-h` and `--control-h-small` (`packages/ui/tokens.css:33-34`). Its users: `ConfirmDialog.vue`, `SyncDialog.vue`, `AddDeviceDialog.vue`, `UpdateBanner.vue`. Q78 left whether `.dialog-button` joins the token to "the same render", and R-157's Status never settles it. A raw size outside `tokens.css` also breaks the fixed point.
- **Canonical:** the dialogs' buttons draw `.button` (with a modifier for the accent if needed). If the owner wants 32px kept, it becomes a token. The height is the owner's visual call, so render it first.
- **Guard:** `design.test.ts`'s fingerprint check, once one class is left.
- **Spec/ADR:** none, or one line in ADR 132.

#### R-221 Two small leftovers beside R-176 and R-177: an unread prop and a wrong spec ID
- **Status:** done, 2026-10-22: the `builtin` prop and its binding are gone; the comment names [TREE-03].
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/ViewEditor.vue:33` declares `builtin`, and nothing in the component reads it. `apps/app/src/App.vue:245` still passes it. R-176 made `builtinSeedOf` the answer to "does this version know this built-in view", so the prop is dead.
  - `packages/core/src/operations/tasks.ts:94` says `moveTaskTx` refuses a move into the task's own subtree under "[TREE-07]". That rule is [TREE-03] (`docs/spec/hierarchy.md:14`); [TREE-07] is "appended as the last child".
- **Canonical:** delete the prop and its binding, and correct the ID.
- **Guard:** reviewer. `vue/no-unused-properties` would catch the prop, but it is a new rule and needs the owner's yes (rule 11).
- **Spec/ADR:** none.

#### R-222 The agent's guard misses a command in quoted `$(…)`, and `startsTestTool` reads the program raw (R-163 half-fixed)
- **Status:** done, 2026-10-22: in the guard's parser, `$(` and a backtick inside double quotes open a nested command, as the shell runs them, and the double quotes resume after; `startsTestTool` reads the program through `programName`. `guard.test.ts` refuses both forms and lets single quotes and an escaped backtick through; it fails without the change. The parser keeps a stack: a substitution, quoted or not, saves the command it interrupts and restores it, with the substitution's text in its word, when it closes (review F1 of ec01753 and of ec1b951; compared with the guard before R-222 over 3,562 lines: none it refused is let through but lines bash rejects as syntax errors and the forms below). Not covered: any word whose value is a substitution's output, which isn't known without running it: the program or its subcommand (`$(echo git) commit -n`, `git $(date) commit -n`), a flag (`git push $(echo --no-verify)`), a path (`rm "$(git rev-parse --git-path hooks)/pre-commit"`), or quotes it brings that pair with those around it (`"cd \"$(echo \")\")\" && …"`); no version of the guard refused these.
- **Severity:** minor.
- **Evidence:**
  - `scripts/review/guard.mjs:39-42` keeps `$(…)` inside double quotes as plain text. Run in the scratchpad: `refusal('echo "$(git commit -n -m x)"')` returns `null`, while the unquoted form returns "it skips the git hooks". `startsTestTool('echo "$(npx vitest)"')` returns `false`. R-163's "Not covered" list doesn't name this case.
  - `startsTestTool` (`guard.mjs:273`) doesn't pass the program through `programName` (`:73`), unlike every other rule. Run: `startsTestTool('./node_modules/.bin/vitest run')` returns `false`.
- **Canonical:** a `$(` or backtick inside double quotes opens a nested command, as it does in the shell. `startsTestTool` uses `programName`.
- **Guard:** `guard.test.ts` cases for both forms, refused and let through.
- **Spec/ADR:** none.

#### R-223 `scripts/arch/check.ts` asks git whether a file exists with `allowFail`, so a git error skips the baseline check (R-166 half-fixed)
- **Status:** done, 2026-10-22: `fileAt(ref, path)` in `scripts/lib/git.ts` (null for no such commit or file; a broken repository throws), used by `scripts/arch/check.ts` and `scripts/review/check.ts`; signature `git-question-outside-lib` catches `show` with `allowFail`.
- **Severity:** minor.
- **Evidence:** `scripts/arch/check.ts:28` (`committed`) runs `git show ref:path` with `allowFail: true`. At `:41-42`, a `null` from `committed('HEAD', BASELINE)` returns `[]`, so any git failure (not only a missing file) silently skips the rule 7 check on a raised baseline. Signature `git-question-outside-lib` (`scripts/arch/signatures.ts:511`) doesn't see this form.
- **Canonical:** a helper in `scripts/lib/git.ts` asks `cat-file -e` through the existing yes/no helper (exit 1 means absent, anything else throws), then reads the file.
- **Guard:** extend the signature to `show` with `allowFail`, with a caught row in `signatures.test.ts`.
- **Spec/ADR:** none.

#### R-224 Test-file path classes are still written by hand outside `paths.ts` (R-167 half-fixed)
- **Status:** done, 2026-10-22: `TESTS_DIR` and `TESTS_TS` in `paths.ts` (`TEST_FILES` built from the first); the five `'tests/**/*.ts'` and `eslint.config.js`'s two globs use them; `paths.test.ts` refuses both written out.
- **Severity:** minor.
- **Evidence:**
  - `eslint.config.js:51` writes `'**/*.spec.ts', 'tests/**'` beside `TEST_CODE`.
  - `'tests/**/*.ts'` is written five times: `scripts/arch/scopes.ts:25`, `scripts/arch/collect.ts:107`, `scripts/arch/signatures.ts:505`, `scripts/arch/test-signatures.ts:19` and `:58`.
  - The checks in `scripts/lib/paths.test.ts` don't look for either pattern.
- **Canonical:** export the globs from `scripts/lib/paths.ts`, and have the config spread them.
- **Guard:** widen `paths.test.ts`'s scan to `.spec.ts` and `tests/**`.
- **Spec/ADR:** none.

#### R-225 Scripts and integration tests still read files relative to the working directory (R-170 half-fixed)
- **Status:** done, 2026-10-22: every listed read goes through `join(REPO_ROOT, …)`; signature `relative-path` (scripts and tests), `spec-check.ts` allowed by design (D9), two reasoned exceptions (a guard test's command line, the visual spec's preview build).
- **Severity:** minor.
- **Evidence:**
  - Scripts: `scripts/deploy-web.ts:36`, `scripts/docs-links.ts:17,19`, `scripts/gen.ts:22,27-29`, `scripts/test-impact/analysis.test.ts:103`.
  - Integration tests: `tests/integration/relay-refusals.test.ts:152-153`, `tests/integration/evolu-adapter.test.ts:53,143,145-146`, `tests/integration/web-manifest.test.ts:8`, `tests/integration/docs-examples.test.ts:10`.
  - These work only because npm runs from the repo root. 44b85198 says "the tests read REPO_ROOT", but its sweep looked for computed roots, not relative reads. `spec-check.ts:48` is a deliberate exception.
- **Canonical:** `join(REPO_ROOT, …)`.
- **Guard:** a signature for `readFileSync`/`existsSync` with a relative string literal in `scripts/` and `tests/`, with spec-check excepted.
- **Spec/ADR:** none.

#### R-226 The agent is still "Phase 4's" in two current places (R-186 half-fixed)
- **Status:** done, 2026-10-22: `docs/product.md`, `knip.jsonc` and one more found by the sweep (`docs/open-questions.md`, OQ-18) say Phase 6.
- **Severity:** minor.
- **Evidence:** `docs/product.md:26` ("once the agent ships (Phase 4)") and the comment at `knip.jsonc:43` ("the agent will read in Phase 4"). ADR 136 moved the agent to Phase 6. Older ADRs' context lines are history and stay.
- **Canonical:** "Phase 6".
- **Guard:** reviewer (no check can tell a current claim from history).
- **Spec/ADR:** none.

#### R-227 The property options' "not readable" sentence is written by hand beside `unreadableText` (R-151 half-fixed)
- **Status:** done, 2026-10-22: `unreadableText(column, number)` words a plural; `query.ts` calls it; signature `unreadable-words`.
- **Severity:** minor.
- **Evidence:** `packages/core/src/query.ts:64` (`OPTIONS_UNREADABLE = 'Its options aren’t readable.'`, used at `:73`, which the import's check also reaches through `readOptions`). The owner, `packages/core/src/json.ts:17` (`unreadableText`), can only write "isn’t", so it can't word a plural.
- **Canonical:** `unreadableText` takes the column's word with its number (or a plural word), and `query.ts` calls it.
- **Guard:** a signature for `/n[’']t readable/` in `packages/core/src` outside `json.ts`.
- **Spec/ADR:** none.

#### R-228 The view-only commands read `ctx.view` in two unchecked forms, and one fallback means "a new view" (beside R-152)
- **Status:** done, 2026-10-22: `viewCommand` (kit.ts) offers a command only with a view open and hands `when` and `run` the view typed; the eight view-only commands use it; signature `view-read-unchecked`.
- **Severity:** minor.
- **Evidence:**
  - `packages/core/src/commands/navigation.ts:34` (`view.editFilter`) and `commands/views.ts:9` (`view.edit`) call `openViewEditor(ctx.view?.id ?? null, …)`. In `openViewEditor`, `null` opens the editor on a new view.
  - `commands/views.ts:38,44,57,63` use `(ctx.view as View).id`.
  - Both are guarded by `onlyWhen((ctx) => ctx.view !== undefined, …)` (`commands/kit.ts:48`), and the registry refuses a command whose `when` is false. So the `?? null` defends against something that can't happen (rule 6), and if it ever did happen it would do the wrong thing.
- **Canonical:** a kit helper beside `onlyWhen`, say `viewCommand(...)`, that sets the `when` and hands `run` a context whose `view` is a `View`.
- **Guard:** that type. Afterwards, a signature for `ctx.view?.` or `ctx.view as` in `commands/`.
- **Spec/ADR:** none.

#### R-229 The window's copy of how the device syncs is set in four places beside `follow`, and the pause is a read-then-write (R-212 half-fixed; the race is a suspicion)
- **Status:** done, 2026-10-22 (D32): the device actions follow what is kept after each write (`follow()`) instead of copying it; a two-window test (a pause that reads after the other window's removal) shows the pausing window removed as soon as its job ends, which failed on the old code, and both windows removed after. The overlap within one storage round-trip is accepted as D26's was.
- **Severity:** minor.
- **Evidence:**
  - In `apps/app/src/state/sync.ts`, `follow()` (`:86-90`) is ADR 167's one reader: `connectionFor(readSync(…))`, then `state.sync`.
  - `startSync` (`:149-152`) calls `d.account.follow(kept)` with a string, not through `connectionFor`, and sets `state.sync.relay` by hand. It leaves `paused` alone, which is right only because `setRelay` unpauses.
  - `pauseSync` (`:174-177`) and `removeSync` (`:181-184`) each repeat `follow`'s work.
  - The window's own write then fires `onChange`, and `follow` (`:99`) sets the same fields again.
  - Suspicion, not tested: `setSyncPaused` (`packages/core/src/relay.ts:79-84`) reads the stored `sync` value and writes it back whole. If one window pauses while another removes sync, the pause can write `{ relay, paused }` over the `null` and bring sync back. This is R-212's class (a read-then-write of a value two windows edit), left in the one value ADR 160 merged.
- **Canonical:**
  - After each write, the device actions run `follow()` (or one `applySync(kept)` built on `connectionFor`) instead of copying it.
  - The pause writes only if the stored relay is still the one it read. Alternatively, `LocalState` gets an update-in-place that the adapter applies atomically.
- **Guard:** a two-window case in `apps/app/src/state/sync.test.ts`: pause in one window and remove in the other, on both adapters. Write it first, to confirm or drop the suspicion.
- **Spec/ADR:** none, unless the fix changes `LocalState`'s contract (then an amendment to ADR 160 or ADR 167).
