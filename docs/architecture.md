# Architecture

Binding, like the spec. The spec says *what* the app does; this says *where* each thing lives and *how* it is done. Change it in the same commit as code that adds, moves or replaces what it describes. It holds no history: reasons are in the ADRs, past findings in `docs/reviews/`.

## 1. Who owns what

Every concept has one owner. Before writing code: find the concept here, search the code for it, extend the owner. If it doesn't fit, change the owner in the same commit; a concept with no row gets one. *Guard* names the check that fails on a second copy (a signature in `scripts/arch/`'s signature files, a type, a test); "—" means only the reviewer.

### Domain (filter and core)

| Concept | Owner | Entry points | Guard |
|---|---|---|---|
| Built-in fields: names, labels, kinds, inheritance, which lists they appear in | `packages/filter/src/fields.ts` | `BUILTIN_FIELDS` and its lists (`DATE_FIELDS`, `BUILDER_FIELDS`, …; `isInheritableField`), `builtinName`, `propertyField` | `builtin-field-list` |
| A property's id and its key, as distinct types (a key can't be passed for an id; a function that looks up by key takes typed text, `string`) | `packages/filter/src/fields.ts` | `PropId`, `PropKey`; made from a string only by `asPropId`/`asPropKey` where a property is decoded (`packages/core/src/query.ts`) or created (`packages/core/src/operations/properties.ts`); text a person types reaches one through `propertyByKey` | the types, `prop-brand` |
| `tasks_v` columns, reserved names, property keys | `packages/filter/src/fields.ts` | `TASKS_V_COLUMNS`, `ownColumn`/`fromColumn`/`rankColumn`, `parentColumn`/`parentFromColumn` (a flag's parent's value, ADR 151), `RESERVED_NAMES`, `keyProblem` | projection test |
| A type's name; a select option's colour | `packages/filter/src/fields.ts` | `typeLabel`, `OPTION_COLORS`, `optionColor` | `type-word-list` |
| Whether two values are the same | `packages/core/src/json.ts`; a stored cell `sameValue` (`packages/core/src/tx.ts`) | `sameJson`, `canonicalJson` (ADR 126 decision 4) | `json-equality` |
| A value as text and text as a value | `packages/core/src/values.ts` | `parseValue`, `formatValue`, `notAValue`, `knownOptions` | `value-words` |
| Durations; literals, tags, yes/no | `packages/filter/src/durations.ts`, `packages/filter/src/literals.ts` | `parseDuration`, `formatDuration`, `literalProblem`, `tagProblem`, `normalizeTag`, `parseYesNo` | property tests |
| Now, today, time zone | `packages/core/src/clock.ts` | `ctx.clock`, `deviceClock` (per call, ADR 073), `zonedClock`, `dayOf`, `localIsoDate`, `dayStartIn`; tests `fixedClock` | `clock-zone` and the clock signatures |
| Date arithmetic, week start, relative ranges | `packages/filter/src/dates.ts` | `addDays`, `startOfWeek`, `startOfNextWeek`, `resolveRelRange`, `isIsoDate`; the setting via core's `weekStart(ctx)` | `iso-date-regex`, `weekday-names` |
| Typed dates; shown dates | `packages/core/src/dates.ts`; `packages/ui/src/logic/format.ts` | `parseDateInput`, `parseDatePhrase`; `formatDayDate` and siblings | `locale-date-format` |
| Text order (as SQLite compares) | `packages/filter/src/text-order.ts` | `ordinal` | `hand-written-ordinal`, `locale-compare` |
| Order keys, siblings, moving blocks | `packages/core/src/ordering.ts` | `keyBetween`, `appendKey`, `compareOrder`, `siblingsOf`, `movingBlock`, `readableKey` | `order-key-generation` |
| Filter text, parsing and formatting | `packages/filter/src/format.ts`, `packages/filter/src/parse.ts` | `formatFilter`, `formatConditionValue`, `readConditionValue`, `LIST_OPS` | `filter-text-surgery` |
| Walking a filter tree | `packages/filter/src/ast.ts` | `filterLeaves`, `mapFilterLeaves`, `hasRawSql`; code that needs what the groups mean walks the tree itself: `packages/filter/src/evaluate.ts`, `packages/filter/src/invert.ts`, `packages/filter/src/validate.ts`, compiling and formatting | `filter-leaf-walk` |
| Raw SQL: scanning, checking, quoting | `packages/filter/src/sql.ts`, `packages/filter/src/sql-grammar.ts`, `packages/filter/src/compile.ts`; storage's own scanner `packages/storage/src/evolu/sql-parts.ts`, held to the same corpus | `scanSql`, `checkReadOnlySql`, `quoteIdent`, `quoteLiteral`, `renameSqlKey` | `sql-tokeniser`, `sql-ident-quote`, `sql-literal-quote` |
| The fields a view refers to | `packages/core/src/view-fields.ts` | `viewFields`, `mapFilterFields`, `viewUsesKey` | — |
| The task tree | `packages/core/src/tasks-view.ts` (`ancestor_ids`, `depth`); `packages/core/src/tree.ts` | `walkDown`, `walkUp`, `topLevel`, `chainUp`, `ancestorsOf`, `MAX_DEPTH` | `tree-walk` |
| The `tasks_v` projection; a task's stored value in SQL | `packages/core/src/tasks-view.ts` | `tasksViewCtes`, `storedPropValue` | — |
| Decoding rows; reading in chunks | `packages/core/src/query.ts` | `decodeTaskRow`, `decodeOutlineRow`, `readOptions` (a property's options, for its reader and an import), `inChunks`, `propertyById`, `propertyByKey` (they throw), `findProperty`, `findPropertyByKey` (they tolerate one gone, R-136); a view's JSON columns `readViewJson` (`packages/core/src/views.ts`); a filter's form `isFilter`, a JSON object `isRecord` (`packages/filter/src/ast.ts`) | `property-lookup` |
| A task's status | `packages/core/src/status.ts` | `statusIs`, `readStatus`, `statusOf` | `status-read` |
| A view's sort; its grouping | `packages/core/src/sorting.ts`; `packages/core/src/grouping.ts` | `sortingOf`, `isManualSort`; `groupingOf` (stored shapes are `unknown`) | the types |
| An editor's save: a patch only a diff makes (ADR 138) | `packages/core/src/changed.ts` | `Changed<T>`, made by `asChanged` only in `changedFields` (`packages/ui/src/logic/view-editor.ts`; `updateView` lays `viewRepairPatch` of the stored row under it) and `rowEditOf` (`packages/ui/src/logic/quick-entry.ts`); `view.save` with an id, `updateView`, `task.rename`, `editTaskInRow` take it | the type, `changed-brand` |
| A row edit's result; completion while typing; tag ranking | `packages/core/src/row-edit.ts`; `packages/core/src/completion.ts`; `packages/core/src/tags.ts` | `previewRowEdit`; `completionItems`; `rankTags`, `tagChoices` | property test |
| Overdue | `packages/core/src/overdue.ts` | `isOverdue`, `dueState` | — |
| Own and inherited values; what a child of a task inherits | `packages/core/src/own-values.ts`; `packages/core/src/inherited-under.ts` (`tasks_v`'s rule in code, for the schema's `invert.inheritedUnder`, ADR 158) | `ownValues`, `holdsOwn`, `inheritedFrom`, `inheritedLists`, `inheritedFieldNames` (`inherited-fields.ts`), `changedOwnValues` (what a writer of own values writes, R-128), `inheritedUnderOf`; what following the parent gives a flag, `parentFlags`, worded by `followParentText` (ADR 151) | `own-column-in-ui` |
| A multi-select's rows; stored values; a stored JSON text read | `packages/core/src/task-options.ts`; `packages/core/src/stored-values.ts`; `packages/core/src/json.ts` | `writeOptionRows`, `clearOptionRows`, `optionLists`; `storedValues`; `parsedJson` | `task-option-table` |
| Drop and add rules; a task into a view | `packages/core/src/drop-rules.ts`, `packages/core/src/rule-changes.ts`, `packages/core/src/rule-check.ts`; `packages/core/src/into-view.ts`; the prediction filter's `applyChanges` (a move first, ADR 158) | `planViewRules`, `dropPreview`, `newTaskPlan`, `afterRules`, `parentAfter`, `ruleProblem`, `viewRuleCheck`; `isDropTarget`, `matchingIds`, `applyChangesTx`, `applyViewToTasksTx`, `createTaskInViewTx`, `newTaskValues` (every new task's typed values and rules) | property tests (`rule-changes.test.ts`: a drop with a move writes what `applyChanges` predicts) |
| Membership, counts, placement, destinations, chips, sidebar order | `packages/core/src/views.ts` (`matchingIds` in `into-view.ts`), `packages/core/src/view-counts.ts`, `packages/core/src/placement.ts`, `packages/core/src/destinations.ts`, `packages/core/src/view-chips.ts`, `packages/core/src/sidebar-order.ts` | `matchingIds`, `viewCounts`, `entryPlacement`, `destinationsOf`, `viewChips`, `sidebarOrder`, `jumpNumber` | `default-chips` |
| Domain operations, by id | `packages/core/src/operations/` | one function per operation, `(tx, ctx, schema, input)`; every domain rule and every write check (`…Problem`) lives here; a choice the person must make comes back as a result | `tx-call-in-command`, `property-command-by-key` |
| Commands, keys, menus | `packages/core/src/commands/` (`packages/core/src/commands/registry.ts`, `defaults.ts`, `kit.ts`; each command's arguments in `args.ts`, ADR 138) | `add({ id, title, keys, when, run })`, `CommandArgs` (every `run` is typed by it), `undoable()`, `screen`, `lingers`, `danger`, `registry.titleOf`/`keyOf`/`dangerOf` | `command-id-list` |
| Transactions and undo | `packages/core/src/tx.ts`, `packages/core/src/undo-rows.ts` | `inTx`, `Tx` (writes only what changed, signs every write, refuses a second, different write to one value in a step: ADR 157), `revert`, `reapply` | `hand-signed-write` |
| A row's lifecycle | `packages/core/src/lifecycle.ts` | `trashed`, `purged`, `revived`, `removedForGood`, `taskIs`, `lifecycleOf`, `notDeleted` | `lifecycle-write`, `lifecycle-read` |
| Synced settings; the `P` key | `packages/core/src/settings.ts`; `packages/core/src/property-for-p.ts` | `readSetting`, `settingProblem`, `setSettingTx` (typed by `SettingKey`: each key's one reader, which the check uses too), `weekStart`; `propertyForP` | `literal-property-key` |
| Opening Evolu | `packages/storage/src/evolu/open.ts` | `openEvolu` | — |
| The relay on the VPS | `infra/relay/` (ADR 135) | `relaySettings` (the admitted owners, the quota), `upgradeCheck`, `gateEveryServer` (B-15, and `/version`); `evoluVersion` ([SYNC-23], ADR 153); its `@evolu/nodejs` moves with the app's `@evolu/common` | `relay-settings.test.ts`, `relay-refusals.test.ts` |
| State on one device only ([DATA-13], ADR 160) | `packages/core/src/local-state.ts` (the catalogue), `packages/core/src/local-value.ts`; `LocalState` (`packages/storage/src/adapter.ts`) | `LOCAL_STATE`, each value beside its owner (`SYNC`, `DEVICE_LABEL`, `THEME`, `ASK_TO_KEEP`; `COLLAPSED`, `LAST_VIEW`), read only by `readLocal`, written by `writeLocal`; a join's `carryDeviceState` | `LocalState.get`'s `unknown`, `stored-readers.test.ts` |
| Wording the spec defines; plurals | core, beside its command or its state's owner (`packages/core/src/commands/toasts.ts`, `packages/core/src/commands/task-words.ts`, …); `packages/core/src/plural.ts` | `toastFor`, `plural` | `hand-written-plural`, `spec-words.test.ts` |
| Repairs; opening an account | `packages/core/src/maintenance.ts`, `packages/core/src/repairs/` | `startAccount`, `maintenance`, `REPAIRS`, `repairToast`; cycles in `packages/core/src/cycles.ts`, the rest one module each in `packages/core/src/repairs/**` | `repair-outside-maintenance` |
| Synced tables; deterministic ids | `packages/core/src/tables.ts`; `packages/core/src/ids.ts` | `SYNCED_TABLES`, `hasTrash`, `isSigned`; `taskPropId`, `settingId`, `builtinViewId`, …; the derivation is the adapter's `idFromString` (`packages/storage/src/sqlite-adapter.ts`, `packages/storage/src/evolu/adapter.ts`) | `Record<TableName,…>`, `id-formula` |
| This device's recovery phrase ([SYNC-21], ADR 140) | `apps/app/src/account-key.ts`; the Mac app's Keychain commands in `apps/app/src-tauri/src/lib.rs` | `devicePhrases` (`keychainPhrases`, `browserPhrases`), read and kept only by `openStorage` (`apps/app/src/storage.ts`) | `phrase-store` |
| Sync on this device ([SYNC-19], [UI-23], [UI-76]–[UI-80]; ADR 137–146, 149) | `packages/core/src/relay.ts` (its hosts `relay-hosts.ts`, which imports nothing: the build's config reads it), `account.ts`, `sync-status.ts`; `apps/app/src/state/sync.ts`; `apps/app/src/storage.ts`; the code `packages/ui/src/logic/qr.ts` | `relayProblem`, `readSync`, `setRelay`, `setSyncPaused` (the relay and the pause one value, ADR 160); `joinPlan`, `joinText`, `heldTaskCount`; `syncShown`; `syncConnection`; storage's `syncThrough`, `watchSyncStatus`, `accountId`, `isRecoveryPhrase`; `qrModules`; the `sync.*` commands | the `SyncStatus` type |
| Keeping the data in a browser ([UI-40], ADR 148) | `packages/core/src/keeping.ts`; the browser's half `apps/app/src/keep-data.ts`; `apps/app/src/state/keeping.ts` | `KeepState`, `keepWords`, `askToKeepOnOpen`/`takeAskToKeep` (a join's note); `browserKeeping` (`read`, `ask`), null in the desktop app; `createKeeping` (`ask` outside the queue); the `data.protect` command | `apps/app/src/state/keeping.test.ts` |
| This device's label; the display name; the build's version ([UI-82], ADR 150) | `packages/core/src/device.ts`; `packages/core/src/app-info.ts`; the facts `scripts/lib/build-info.ts` | `deviceLabel`, `renameDevice`; `APP_DISPLAY_NAME`, `AGENT_DEVICE`, `REPAIR_DEVICE`; `versionText`, `BuildFacts` (`buildFacts`, defined as `__APP_BUILD__` by `apps/app/vite.config.ts`, read by `apps/app/src/build-info.ts`) | `literal-device-label` |

### App and UI

| Concept | Owner | Entry points | Guard |
|---|---|---|---|
| The app's state and actions | `apps/app/src/state/` (one module per section), composed by `apps/app/src/store.ts` | `createAppState`, `createX(deps)`; state is `readonly` outside the store; tests `createTestStore` | the type, `no-restricted-globals` |
| Running work in order; what a job acts on | `apps/app/src/runner.ts`, `apps/app/src/target.ts`, `apps/app/src/state/commands.ts` | `enqueue`, `post`, `enqueueOrThrow` (start-up's alone), `run(id, args, target)`, `on(ids)`; only a key resolves its target at its turn | `hand-made-queue` |
| Knowing that data changed; refreshing | `StorageAdapter.onChange`; `apps/app/src/changes.ts`, `apps/app/src/state/loading.ts` | `trackChanges`, `refresh`, each module's `onRefresh` step | — |
| Reporting errors | `apps/app/src/errors.ts`; words in `packages/core/src/problems.ts` | `afterFault`, `problemText`, `CoreError`; storage's `StorageWriteError` is the banner's (Q72); the console only through `logRaw` (the app) and core's default `Logger` (`packages/core/src/context.ts`, `ctx.logger`) | `catch-to-fallback`, `no-console` |
| Esc and queued keys | `apps/app/src/escape.ts`; `apps/app/src/state/overlays.ts` | `closeInnermost`, `runsAtItsTurn`, `closeScreenAtItsTurn`; `OVERLAYS` | `overlays.test.ts` |
| Keyboard | `packages/ui/src/logic/keymap.ts`; scopes declared in `packages/core/src/commands/keymaps.ts` | `dispatch` (the window's one listener in `apps/app/src/App.vue`), `useKeymap`, `bindKeys`, `useFieldKeys`, `enterRunsDefault` (a dialog's Enter), `formatKeys`; declared hints (`packages/ui/src/logic/key-hints.ts`; data's: `ui/components/HelpText.vue`, `ui/components/ConfirmDialog.vue`) | `key-handler`, `literal-key-glyph`, `key-notation`, `key-written-out` |
| A control that runs a command | `packages/ui/src/components/CommandButton.vue`, `ui/components/ConfirmButton.vue`, `CommandSwitch.vue` | `useCommand().run` | `hint-with-command`, `danger-by-hand`, `command-wrapper-action` |
| Menus, questions, comboboxes, switches | `packages/ui/src/components/ContextMenu.vue`, `ConfirmDialog.vue`, `Combobox.vue`, `packages/ui/src/components/Switch.vue`; items from `apps/app/src/state/menus.ts` | — | `menu-parts`, `switch-by-hand` |
| List selection | `packages/ui/src/logic/list-cursor.ts`; Settings lists `packages/ui/src/components/SettingsList.vue` | `moveCursor`, `reconcile`, `extendRange`, `listCursor` | — |
| Dragging | `apps/app/src/drag.ts` | `startDrag`, `dragOver`, `endDrag` | — |
| Lingering | `apps/app/src/state/linger.ts` | `lingerTimers`, `lingerIfLeft` | — |
| Screens in the list's place | `apps/app/src/state/screens.ts` | `showScreen`, `toList` | `screen-assignment` |
| The view editor's draft; a field's draft | `packages/ui/src/logic/view-editor.ts`; `packages/ui/src/logic/draft.ts` | `createViewEditor`, `changedFields`, `validDraft`; `useDraft` | `changed-brand` |
| Toasts | `packages/ui/src/logic/toast.ts` | `createToasts`, `TOAST_MS` | — |
| Timings and layout numbers | `packages/ui/src/logic/timing.ts`; lengths from tokens | named constants, `timerNow` | `timer-literal` |
| Colours, type, radii, shadows, layers; shared looks | `packages/ui/tokens.css`; `packages/ui/src/styles/app.css` | CSS variables by role; one class per shared look | stylelint, `design.test.ts`, `visually-hidden-by-hand` |
| Side panes; icons; a view's look | `packages/ui/src/components/Pane.vue`; `packages/ui/src/logic/icons.ts`; `apps/app/src/view-style.ts` | `IconName`, `VIEW_TONES`, `viewIcon` | the types |

### Tests and tooling

| Concept | Owner | Entry points | Guard |
|---|---|---|---|
| A core for tests; rows written elsewhere | `packages/core/src/testing.ts` | `testCore`, `createTestCore`, `fixedClock`, `runOp`, `commandContext`, `readTask`, `writtenElsewhere`, `storedAs`, `storedRows` | `test-storage` (but `Tx`'s own tests, `packages/core/src/tx.test.ts`, `packages/core/src/undo-rows.test.ts`), `test-helpers-only-in-tests`, `command-context-by-hand` |
| Fixture and seed data | `packages/core/src/seed/`; `packages/filter/src/testing.ts` | `seedFixture`, `seedLarge`, `FIXTURE_TODAY` (a table of instants in `packages/core/src/clock.test.ts` is allowed its dates) | `fixture-date-literal` |
| Sync tests; the chaos tests (ADR 156) | `tests/sync/harness.ts`; `packages/storage/src/contract.test.ts`; `tests/chaos/` | `twoReplicas`, `replicas`, `settled`, `concurrently`, `offline`/`online` | the operations' coverage test |
| End-to-end helpers | `tests/e2e/support/` (one module per job) | `goToApp`, `openApp`, the landmarks, `entryRow`, `storedTask`, `syncedChange`, `withHooks` | `e2e-storage`, `e2e-landmark`, `e2e-wait-literal` |
| Temporary folders (ADR 163) | `scripts/lib/temp-dir.ts` | `tempDir`, `startTestRun`; tests `testDir`, `fileDir` | `temp-dir-by-hand` |
| Script helpers | `scripts/lib/` | `isCode`, `isTestFile`, `pathKind`, `REPO_ROOT`, `readSources`, `arg`, `changedPaths`, `git()`, `isAncestor`, `commitExists`, `SPEC_ID` | `name-only-outside-lib`, `git-question-outside-lib` |
| Which tests a change affects | `scripts/test-impact/` | `choose`, `fastSteps`, `DOCS_CHECKS`, the tier lock, `testKey`, `resultsFromFile` | its tests, `test-key-by-hand` |
| Architecture checks; the review gate; the agent's guard | `scripts/arch/`; `scripts/review/` | `arch:check`, `review:record`, `guard.mjs` | their tests |
| The web app's manifest, theme colours and icon; its service worker ([UI-39], ADR 147) | `scripts/lib/web-manifest.ts`, `scripts/lib/app-icon.ts`, the tokens read by `packages/ui/src/logic/tokens.ts`; `apps/app/vite.config.ts` (vite-plugin-pwa); `apps/app/src/service-worker.ts` | `webManifest`, `headTags`, `WEB_ICONS`, `FAVICON`; `squareIcon`, `macIcon`, `favicon` (`npm run gen`, then `npm run icons`); `readThemes`; `startServiceWorker` (a browser only) | `tests/integration/web-manifest.test.ts`, `gen:check`, `tests/e2e/offline.spec.ts` |
| A new version of the web app that waits ([UI-81], ADR 147) | `packages/core/src/updates.ts`, `packages/core/src/commands/update.ts`; `apps/app/src/service-worker.ts`; `apps/app/src/state/updates.ts`; `packages/ui/src/components/UpdateBanner.vue` | `UpdateState`, `UPDATE_READY`; `app.update`, `app.hideUpdate`; `startServiceWorker` (`onWaiting`, `apply`); `watchForNewVersions` (`packages/ui/src/logic/update-check.ts`); `createUpdates` | `apps/app/src/state/updates.test.ts`, `tests/e2e/offline.spec.ts` |
| The web app's deploy ([SYNC-14], ADR 147 decision 1) | `scripts/lib/deploy-web.ts`, `scripts/deploy-web.ts`; `infra/web/README.md` | `deployProblem` (a committed, pushed HEAD), `wranglerArgs`, `WRANGLER` (pinned); `relayVersionUrl`, `relayCheck` (the relay's protocol, [SYNC-23]) | `tests/integration/deploy-web.test.ts` |
| Every build's Content-Security-Policy; the web host's headers; the Mac app's config | `scripts/lib/csp.ts`; `scripts/lib/tauri-config.ts` | `cspFor` (the Mac app, the web build, the development server), `webHeaders`, `headersFile` (the build's `_headers`, written by `apps/app/vite.config.ts`); `tauriConfig`, `APP_CSP` | `gen:check`, `tests/integration/web-headers.test.ts`; the end-to-end fixture fails a test on a refusal |

## 2. What each layer may contain

Imports are checked by dependency-cruiser; these contracts say what a layer's code may *do*.
- **`packages/filter`:** pure functions over the filter language, values and dates. No I/O, no clock, no other package.
- **`packages/core`:** every rule that decides a value, a membership, an order, or what is written. Data only through the `StorageAdapter` interface; no Evolu system column but `isDeleted` (written only by `lifecycle.ts` and `Tx`). No Vue, Tauri, DOM or Evolu.
- **`packages/storage`:** adapters and the physical schema. No domain rules; Evolu's details stay behind the adapter.
- **`packages/ui/src/logic`:** presentation: text formats, tints, chips, layout, key maps, cursors, timers, focus. Anything that decides a stored value, what a value means, or which choice Enter takes belongs in core. The test: would the agent or the phone, reimplementing it, risk a different answer? A preview of a write calls the function the write uses.
- **Components (`.vue`):** bind props, emit events, run commands; UI state of their own only. Logic beyond a few lines goes to a tested `.ts` module. Behaviour is tested end to end, looks by snapshots.
- **The app (`apps/*/src`):** UI state, wiring, calls into core. No SQL, no domain decisions, no writes but through commands and `maintenance()`, no `document` or `window` in the state. Its `.ts` modules take ui only from `@cinnabar/ui/logic`.
- **Scripts:** an entry point only wires; every rule lives in a tested module beside it.
- **Tests:** behaviour through public APIs (core's reads, `testing.ts`, the UI end to end). They read rows through `storedRows` only for rules about rows themselves (the §4 rules, [DATA-20]–[DATA-25], columns no read exposes; ADR 049), and write a row only as it arrives from elsewhere (`writtenElsewhere`, `storedAs`); end to end through `storedTask`, `syncedChange`. A spec ID named only in a `scripts/` test counts for nothing (`spec:check` reads `packages/`, `apps/`, `tests/`): such a rule's test goes in `tests/integration/`. Every spec rule has a unit test at the layer that owns it; an end-to-end test proves the wiring and never stands alone.

## 3. One way per job

| Job | The way | Not |
|---|---|---|
| Change data | a command calling a core operation inside `undoable()` | a `…Tx` or `storage.mutate` from the app or UI |
| Change UI state | a store action, or a `ui.*` command | assigning to `store.state` |
| Run work that reads or changes list state | `enqueue`/`post` at the store's entry points, the target pinned when queued | `queue.then(…)` by hand; `enqueue` inside a job; reading `state.selection`, `state.activeId` or the open view, or calling `now()` outside `runKey` and the entry row, inside a job; selecting synchronously from a click |
| React to data changes | `onChange` → `trackChanges` → `refresh`; a new day | an extra refresh after a command; a repair in `refresh` |
| Report a problem | `problemText`, `afterFault`, `CoreError`; "needs repair" is `viewNeedsRepair`, checked before a query | `catch {}`, a fallback that hides an error, `console.*`, raw error text on screen |
| Handle or show a key | a registry command with `keys`; declared scopes with `bindKeys`; `formatKeys` | `@keydown`; a literal glyph |
| Menus, confirmations, pick lists | `ContextMenu`, `ConfirmDialog`/`ConfirmButton`, the combobox | a new hand-rolled one |
| Spec-worded text | a sentence that reports a state: core, beside that state's owner; `plural()`. A control's label that runs a command: the command's title (`CommandButton`). Text several components show: ui `logic/` (`paneText`). Other labels: their component, written once | a state's sentence built in the store or a component; a command's title written again |
| Wait or time | a named constant in `timing.ts` | a number in `setTimeout` or a test wait |
| Style | tokens and shared classes | a literal colour, size, radius, shadow or `z-index` |
| Decide which tasks a view shows | `compileFilter`/`evaluateFilter` and core's view functions | a query or check written in the app |
| Read data in the app | a core function | `storage.query` outside core and storage; naming `inTx` or a `…Tx` in the app or ui (`core-write-in-ui`) |
| Compare text or positions | `ordinal`; (`order_key`, id) | `localeCompare`; creation order |
| Tell whether something changed | a counter or an identity | comparing values that can repeat |

## 4. Rules for every write (sync safety)

Every device writes independently; Evolu merges column by column, the later write winning. *Guard* names what enforces each rule.
1. **Write only the columns that changed.** An editor sends only what the person changed since it opened, never its whole draft. *Guard:* `Tx.changed`; the `Changed<T>` type that only `changedFields` and `rowEditOf` make, `changed-brand`.
   An operation decides each value once, from what it read, and writes it once in a step (R-126). *Guard:* `Tx.write` refuses a second, different write (ADR 157); `replan` is `rekeyTwins`' alone.
2. **Never read, change and write back a value two devices could edit independently.** One row per independent value (a setting, a chosen option, a tag). Owner-approved whole values (ADR 084 decision 2): a property's options; a view's filter, settings (layout options, sort, grouping, chips) and drop rules. *Guard:* `tests/integration/json-columns.test.ts` (every JSON column classified: one value per row, an approved whole value, or edited by nothing yet); a setting's value is one scalar (`setSettingTx`'s type).
3. **A rule enforced only by the writer isn't enforced.** Every stored value is read by a reader that tolerates what its check refuses, and an invariant has a deterministic repair in `maintenance()` (lowest id wins, by id, signed `repair`). *Guard:* `packages/core/src/stored-readers.test.ts` (every write check has a reader test, or is exempt with a reason: refused values written as another device would, read by everything core reads, never throwing); the import checks ask the readers' own decoders.
4. **Nothing writes synced data at start-up or on refresh**, but repairs. Seeding happens only when this device creates the account (`startAccount`); repairs run in `maintenance()` at start and in the job each change posts, never in the read path, and write only what needs repair (ADR 057). *Guard:* `apps/app/src/state/second-start.test.ts` (a second start of a sound account writes nothing).
5. **Identity is an id or a counter**, never a label, a key, a value that can repeat, or a device clock. A time may order rows, with (`order_key`, id) breaking ties. The one named exception: a deletion's `deleted_at` groups a deleted branch in the Trash, since one transaction writes it to the whole branch (ADR 093). *Guard:* the `PropId`/`PropKey` types, `prop-brand`, `property-command-by-key`.
6. **Lifecycle columns move together:** `isDeleted`/`deleted_at`/`purged_at`; `status`/`completed_at`; `parent_id`/`order_key`. *Guard:* `lifecycle-write`, `COLUMN_GROUPS`.
7. **Positions are (`order_key`, id)**, new keys from `keyBetween`, which adds jitter, so two devices appending offline don't make twins. *Guard:* `order-key-generation`.
8. **Deterministic ids are permanent** once synced. *Guard:* `ids.test.ts`.
9. **Undo is a write like any other:** it reverts only rows that still hold what the command left, signed by this device. *Guard:* `revert`/`reapply`.
10. **Every write path has a two-replica test** on the sync harness. *Guard:* `tests/sync/operations.test.ts` (every exported operation driven inside `concurrently()`, or exempt with a reason).

## 5. Recipes

- **A command:** spec ID → the core operation, by id, with unit tests → `add({…})` in `packages/core/src/commands/defaults.ts` with `when` for several selected tasks → a control runs it by id → one end-to-end test by keyboard.
- **A setting:** synced (`setSettingTx`, one row per value) or `LocalState`; the default worked out when read; a command to change it; one reader in core.
- **A property type or value format:** the codec (`parseValue`/`formatValue`), `literalProblem`, the field catalogue, the grammar with round-trip tests, the type change's effect on values and views.
- **A screen or pane:** a state module; `Pane.vue`, the shared menus and questions; keys through the registry or a scope; a story; an end-to-end test.
- **A bug:** reproduce it; name its class; sweep every instance; fix all; guard it; a test that fails with the fix reverted.

## 6. Guard rails

What runs and when, and the size limits, are in `docs/process.md` (its checks table). `arch:check` counts every rule per file against `scripts/arch/baseline.json`; a count may only fall.

## 7. Exceptions

A rule may give a worse result in one case. Write the exception where it applies, always with a reason:

| Rule from | Exception |
|---|---|
| An ownership signature | `// arch-exception(<signature id>): <why>` on the line or the line above |
| ESLint | `// eslint-disable-next-line <rule> -- <why>` |
| stylelint | `/* stylelint-disable-next-line <rule> -- <why> */` |
| jscpd | `// jscpd:ignore-start -- <why>` … `// jscpd:ignore-end` |
| dependency-cruiser, knip | none: change the code or the rule |

An exception without a reason is a violation; the reviewer must agree with each reason; three exceptions to one rule mean the rule should change. No exceptions to §2 or §4 without the owner.
