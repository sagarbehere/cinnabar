# Architecture Decision Records

| # | Title | Status |
|---|---|---|
| [001](001-tauri-2-shell.md) | Tauri 2 shell, one Vue 3 + TS codebase | accepted; amended by 016 |
| [002](002-vue-3.md) | Vue 3 (not React) | accepted |
| [003](003-sqlite-on-every-device.md) | Storage: SQLite on every device | accepted |
| [004](004-evolu-sync.md) | Sync: Evolu, subject to Phase 0 gates | accepted |
| [005](005-no-app-backend.md) | No app backend | accepted; amended by 214 if accepted |
| [006](006-filters-json-ast-compiled-to-sql.md) | Filters are a JSON AST compiled to SQL | accepted |
| [007](007-no-project-entity.md) | No Project entity | accepted |
| [008](008-view-model.md) | View = filter + layout + display + drop rules | accepted; amended by 074; amended by 100; amended by 212 |
| [009](009-detail-pane.md) | Details in a right-hand pane; inline edit only for the title | accepted |
| [010](010-hermes-full-replica.md) | Hermes runs as a full replica on the VPS | accepted; amended by 196; amended by 250 |
| [011](011-relay-behind-cloudflare-bypass.md) | Relay on its own hostname with a Cloudflare Access Bypass policy | accepted |
| [012](012-paper-visual-direction.md) | Visual direction "Paper" | accepted |
| [013](013-command-registry.md) | Keyboard: a single command registry | accepted; amended by 061, 064; amended by 080; amended by 102 |
| [014](014-evolu-spike-results.md) | Evolu spike results (gates G1–G6) | accepted; amended by 049; amended by 084; amended by 135 |
| [015](015-npm-workspaces-instead-of-pnpm.md) | npm workspaces instead of pnpm | accepted |
| [016](016-iphone-as-pwa.md) | iPhone ships as a PWA, not a Tauri iOS app (amends 001) | accepted; amended by 136, 147, 148 and 207 |
| [017](017-phase-1-storage-and-dependencies.md) | Phase 1 storage: plain-SQL tasks_v, runtime dependencies | accepted; amended by 059 |
| [018](018-phase-2-ui-dependencies.md) | Phase 2 UI stack and dependencies (Vite 7 for Histoire) | accepted; amended by 109 |
| [019](019-inbox-flag-and-view-membership.md) | The Inbox is an explicit flag; Today includes due and deadline; leaving tasks linger with a countdown | accepted; partly superseded by 020, amended by 021, 025, 036 and 037 |
| [020](020-inherited-fields.md) | Inherited fields; Inbox, Anytime and Someday as plain filters; All tasks view | accepted; amended by 037; amended by 031; amended by 216 |
| [021](021-edits-linger.md) | Edited tasks linger too; the countdown pauses only while editing | accepted; amended by 025 and 036 |
| [022](022-date-library-for-the-calendar.md) | `@internationalized/date` for the date picker's calendar | accepted; amended by 072 |
| [023](023-views-show-only-their-matches.md) | Views show only what their filter matches; parents show their open subtasks | accepted |
| [024](024-no-cancelled-status.md) | Tasks are open or done; no cancelled status | accepted; amended by 037 |
| [025](025-five-second-linger.md) | Tasks leaving a view linger for 5 seconds | accepted; amended by 036 |
| [026](026-enter-finishes-entry.md) | In the entry row, Enter finishes and ⇧Enter adds another | accepted |
| [027](027-agent-facing-names-use-cinnabar.md) | The MCP server and the agent's system user are named after the app | accepted; last point superseded by 029 |
| [028](028-task-created-at-column.md) | Tasks keep their own creation time, so an import restores it | accepted |
| [029](029-identifiers-renamed-to-cinnabar.md) | The permanent identifiers are renamed to Cinnabar, once, before sync | accepted; amended by 091 |
| [030](030-quick-filter.md) | A quick filter narrows the open view; the filter pill only shows the filter | accepted; amended by 193 |
| [031](031-no-this-week-view.md) | No built-in This week view | accepted; its migration replaced by 032; amended by 090 |
| [032](032-built-in-views-can-be-deleted.md) | Built-in views can be unpinned and deleted; retired ones become yours | accepted; amended by 083 |
| [033](033-trash-for-deleted-tasks.md) | Deleted tasks go to a Trash; "Delete forever" hides them for good; Help gets its own screen | accepted; amended by 090 |
| [034](034-no-sql-tab.md) | No SQL tab in the view editor; raw SQL lives in the text filter, with relative dates | accepted |
| [035](035-times-of-day-and-timezones.md) | Dates can carry a time of day (floating for do, fixed for due and deadline); a synced home timezone | accepted; amended by 069, amended by 128 |
| [036](036-completing-is-instant.md) | Completing or reopening a task is instant; the countdown is only for edits | accepted; amended by 044; amended by 192; amended by 241 (superseded); amended by 242 |
| [037](037-old-migrations-removed.md) | The one-time migrations from development builds are removed before Phase 4 | accepted |
| [038](038-tags-typed-several-at-once-and-managed.md) | Tags: typed several at once, completed from existing ones, managed in Settings | accepted; amended by 077; amended by 090 |
| [039](039-quick-entry.md) | Quick entry: tags, dates and properties typed or dictated with the title | accepted; amended by 040, 268 |
| [040](040-edit-in-the-row.md) | Editing a task in its row: a second click, with quick entry and its fields as tints | accepted; amended by 072 |
| [041](041-help-creating-tasks.md) | A "Creating tasks" Help page: quick entry, the values each type accepts, editing in the row | accepted; amended by 268 |
| [042](042-test-tiers-and-impact-analysis.md) | Tests in two tiers: affected tests before a commit, everything after; tests chosen by recorded coverage | accepted; amended by 045, 048, 051, 054, 058, 062, 065, 067, 070, 121, 122, 161; superseded by 134; amended by 205 |
| [043](043-export-encryption-and-format.md) | Exports: optional encryption with age, a documented format, and a save dialog | proposed; implementation deferred; decision 4 replaced by 265 |
| [044](044-completing-asks-about-subtasks-and-finished-branch-views.md) | Completing a parent asks about its subtasks; a view of a finished branch says so | accepted; amended by 077, amended by 131 |
| [045](045-no-total-time-budget-for-the-full-run.md) | No total time budget for the full run; tests that get slower are reported instead | accepted; amended by 066, 122; superseded by 134 |
| [046](046-architecture-rules-guard-rails-and-review.md) | Architecture rules, mechanical guard rails with a ratchet, and a review of every commit | accepted; decision 4 amended by 047, decision 5 by 065, 122, 123, 170; amended by 133; superseded by 134 |
| [047](047-review-each-unit-of-work-before-push.md) | Review each unit of work before it is pushed, not each commit | accepted; amended by 070, 121, 123; superseded by 134 |
| [048](048-what-the-test-tiers-run.md) | What the test tiers run: the chooser's holes, docs-only runs, and retries | accepted; amended by 058, 067; amended by 103; superseded by 134; amended by 205 |
| [049](049-sync-test-harness-and-adapter-contract.md) | Testing on Evolu: an adapter contract, two-replica sync tests, and tests that read through core | accepted; amended by 096, 120, 123, 162 |
| [050](050-seed-datasets-live-in-core.md) | Seed datasets live in core and are built through its Tx functions | accepted; amended by 056 |
| [051](051-performance-budget-runs-alone.md) | The performance budget runs alone in the full run, and opening a view gets 150 ms | accepted; amended by 178 |
| [052](052-where-errors-are-shown.md) | Where errors are shown: a screen only without a database, a banner for storage faults, `report()` for the rest | accepted; amended by 177 |
| [053](053-one-serial-queue.md) | Input and commands run through one serial queue | accepted; amended by 055, 057, 127, 159, 177 |
| [054](054-the-commit-hook-checks-verify-fast.md) | The commit hook checks that `verify:fast` passed on what is committed | accepted; amended by 122; superseded by 134 |
| [055](055-pinned-targets.md) | A command acts on the target pinned when it was queued | accepted; amended by 177 |
| [056](056-large-dataset-through-import.md) | The browser gets the large dataset through import | accepted; amended by 060 |
| [057](057-one-change-signal-one-refresh.md) | One change signal from the adapter, one refresh, repairs in their own job | accepted; amended by 159, 181 |
| [058](058-e2e-helpers-by-job-chooser-follows-imports.md) | End-to-end helpers by job; the chooser follows what a spec loads in Node | accepted; superseded by 134; amended by 205 |
| [059](059-tasks-view-in-core-adapter-interface-trimmed.md) | The `tasks_v` projection lives in core; the adapter interface holds only adapter concerns | accepted; amended by 179 |
| [060](060-undo-bookkeeping-and-toasts.md) | Undo bookkeeping (R-28): the plan, and the toast's Undo follows the undo history | accepted; amended by 101 |
| [061](061-commands-return-their-events.md) | Commands return their events; one function in core words the toast (R-28 unit 2) | accepted |
| [062](062-removed-text-looks-like-shown-words.md) | The chooser's removed-text rule takes only words a person could see, matched as words | accepted; superseded by 134; amended by 205 |
| [063](063-import-is-one-undoable-step.md) | An import is one undoable step (R-28 unit 3) | accepted; amended by 080; amended by 090; amended by 088 |
| [064](064-commands-say-how-they-behave.md) | Commands say how they behave on screen; the store reads that, not lists of ids (R-28 unit 4) | accepted; amended by 102 |
| [065](065-test-tiers-lock-and-review-pause.md) | The test tiers never run at once on a machine; the periodic review waits for the last one's findings | accepted; amended by 085; superseded by 134; decision 3 by 170; amended by 252; amended by 257 |
| [066](066-webkit-faults-explain-slower-tests.md) | The full run says when WebKit logged its own faults, so a SLOWER WebKit test explains itself | accepted; amended by 078; superseded by 134 |
| [067](067-tiers-check-browsers-first.md) | Both test tiers check that Playwright's browsers launch before their end-to-end steps | accepted; superseded by 134 |
| [068](068-ui-rules-after-the-architecture-review.md) | UI rules settled after the architecture review: field names, panes, ⌘ numbers, the new-task preview, list selection | accepted; amended by 102; amended by 218 |
| [069](069-property-keys-reserved-names-and-raw-sql.md) | Property keys: reserved names, a key the app now uses, and renames inside raw SQL | accepted; amended by 127 |
| [070](070-review-head-and-tests-that-never-started.md) | A review is recorded only for the commit it read; a test that never started isn't counted | accepted; superseded by 134 |
| [071](071-values-written-and-read-the-same-way.md) | Values are written and read the same way everywhere: yes/no, durations, one codec | accepted |
| [072](072-next-week-follows-the-week-start.md) | "Next week" follows the week start: the pickers, the completion list, typed text and the filter | accepted |
| [073](073-one-clock-for-today.md) | One clock for now, today and the start of a day; today advances on its own | accepted, amended by 128 |
| [074](074-views-group-by-top-level-task-or-a-built-in-date.md) | Views group by top-level task or a built-in date; core enforces it | accepted; amended by 124; amended by 212; amended by 266 |
| [075](075-what-may-live-in-ui-logic.md) | What may live in ui/logic: a test for core vs presentation, and the moves R-16 needs | accepted |
| [076](076-core-checks-a-views-rules.md) | Core checks a view's rules; one way to change a view | accepted |
| [077](077-domain-operations-by-id.md) | Domain operations by id | accepted; amended by 125, amended by 129 |
| [078](078-the-full-run-keeps-traces-of-slower-webkit-tests.md) | The full run keeps the traces of WebKit tests that came out SLOWER | accepted; superseded by 134 |
| [079](079-the-snapshot-run-is-parallel.md) | The snapshot run is parallel | accepted; superseded by 134 |
| [080](080-undo-under-sync.md) | Undo under sync: undoing a creation removes it for good; undo skips what changed since (R-52) | accepted; amended by 089 |
| [081](081-order-keys-under-sync.md) | Order keys under sync: no twins, twins re-keyed, several tasks move as one block in order (R-49, OQ-20) | accepted; amended by 157, 166 |
| [082](082-lifecycle-columns-move-together.md) | A task's lifecycle columns move together; one precedence for readers (R-48) | accepted; amended by 087 |
| [083](083-built-ins-seeded-when-an-account-is-created.md) | Built-in views are seeded when an account is created; only listed ones retire (R-45) | accepted; amended by 181 |
| [084](084-synced-values-two-devices-edit.md) | Synced values two devices edit: changed columns only; adding an option adds to what is shown; rows per value (R-50) | accepted; amended by 087, 090, 126, 157, 158 |
| [085](085-checks-started-by-hand-wait-for-the-full-run.md) | Checks started by hand wait for the full run; a test name's straight apostrophe is named before the type checker | accepted; superseded by 134; amended by 257 |
| [086](086-a-cycle-repairs-to-the-top-level.md) | A parent cycle is repaired by moving the lowest-id task to the top level, with a toast (R-47) | accepted; amended by 087; amended by 169, 181 |
| [087](087-invariants-under-sync.md) | Invariants under sync: deterministic repairs, signed `repair` (R-51, R-54, N2) | accepted; amended by 090; amended by 088 |
| [088](088-values-of-an-old-type-and-checked-imports.md) | Values of an old type after a type change, and imports through core's checks (R-51, ADR 087 decision 7) | accepted; amended by 251 |
| [089](089-bringing-a-row-back-clears-the-undone-mark.md) | Bringing a row back clears the "creation undone" mark | accepted |
| [090](090-no-code-kept-only-for-old-data.md) | No code kept only for data or files from older versions | accepted |
| [091](091-device-label.md) | The device label: chosen per device, stored on it, never an identity (R-53, Q31, N1) | accepted; amended by 095 |
| [092](092-full-run-names-stray-test-processes.md) | The full run names test processes left running from before it started | accepted; superseded by 134 |
| [093](093-times-order-never-identify-and-a-csp.md) | R-55's rest: a deletion's time groups its branch, times may order rows, a strict CSP for the Mac app | accepted, amended by 130 |
| [094](094-sql-that-cannot-run.md) | No SQL that SQLite may refuse ever reaches the database (R-24's rest) | accepted; revisited 2026-10-18 (Evolu fixed #734) |
| [095](095-android-platform-name.md) | "Android" is a platform's name (ADR 091's question) | accepted |
| [096](096-failing-query-contract.md) | The adapter contract covers a failing query; Evolu's case runs apart until #734 is fixed | accepted; revisited 2026-10-18 (#734 fixed) |
| [097](097-tests-type-checked-and-linted.md) | Every test file is type-checked, and no test leaves a promise floating | accepted; amended by 122; superseded by 134 |
| [098](098-a-view-that-needs-repair-shows-its-problem.md) | A view that needs repair shows its problem, and opens in the editor to be fixed | accepted |
| [099](099-the-view-editor-owns-its-draft.md) | The view editor's draft lives in one state module (R-11 d) | accepted; amended by 126 |
| [100](100-a-view-shows-default-or-chosen-chips.md) | A view shows the default chips or its own (R-11 e) | accepted |
| [101](101-one-command-per-control.md) | One command per control; commands for the theme and for closing the pane (R-19) | accepted; amended by 104; amended by 132; amended by 164 |
| [102](102-keyboard-scopes.md) | Keyboard scopes: one dispatcher, a stack of scopes, every key in the registry's notation (R-25) | accepted; amended by 105, 165 |
| [103](103-changed-components-snapshots-rerecorded.md) | A changed component's snapshots are compared strictly before a commit | accepted; amended by 110; superseded by 134; amended by 205 |
| [104](104-confirm-button-and-danger-commands.md) | One two-step button, and a destructive command's look declared on the command (R-26) | accepted; amended by 132 |
| [105](105-the-view-editors-question-in-confirm-dialog.md) | The view editor's question is drawn by ConfirmDialog, over the editor (R-26) | accepted |
| [106](106-settings-panels-alike.md) | The Settings panels are spaced alike (R-26) | accepted |
| [107](107-the-entry-rows-completion-list.md) | The entry row's completion list keeps its own keys (R-26) | accepted |
| [108](108-the-p-key.md) | The `P` key sets one property, chosen by id (R-31, Q18) | accepted |
| [109](109-tailwind-out-its-reset-kept.md) | Tailwind out, its reset kept as our own (R-32, Q19, Q20) | accepted |
| [110](110-visual-update-compares-changed-stories-strictly.md) | `npm run visual -- --update` compares a changed component's stories strictly | accepted; superseded by 134 |
| [111](111-type-scale-radii-shadows.md) | One type scale, a few radii, named shadows (R-32's rest) | accepted; amended by 132; amended by 237 |
| [112](112-app-state-in-modules.md) | The app's state in modules, each tested in Vitest (R-30) | accepted; amended by ADR 113 (unit 4's status typing), 159 |
| [113](113-one-reading-of-status.md) | One reading of a task's status, typed, with a repair (R-07's last part) | accepted; amended by 251 |
| [114](114-no-test-tools-beside-a-full-run.md) | The agent's hook refuses test tools while a full run goes | accepted; superseded by 134; amended by 257 |
| [115](115-ratchet-names-spec-ids.md) | The ratchet names the spec IDs it takes off the e2e-only list | accepted; superseded by 134 |
| [116](116-dead-code-and-drift.md) | R-33: dead code, doc drift, every component drawn in a story, ui's exports held by knip | accepted |
| [117](117-knip-holds-every-package-barrel.md) | knip holds core's, filter's and storage's exports, as it holds ui's | accepted |
| [118](118-guard-refuses-ere-word-boundary.md) | The agent's guard refuses a word boundary in an extended-regex grep | accepted; superseded by 134 |
| [119](119-filter-text-has-one-writer.md) | Filter text has one writer: the Builder edits values through filter | accepted |
| [120](120-tests-write-from-elsewhere-through-one-helper.md) | Tests write "from elsewhere" through one helper, signed by another device | accepted |
| [121](121-testing-calibrated-to-what-it-catches.md) | Testing calibrated to what it catches: no second whole suite before a commit, a full run per batch, a second review only after a code fix | accepted; superseded by 134; amended by 205 |
| [122](122-the-check-before-a-commit-measured.md) | The check before a commit, measured: no fixed 90 s budget, one structural check per commit, the type-aware lint in the full run, no repeats between full runs | accepted; superseded by 134; amended by 205 |
| [123](123-test-helpers-duplicates-and-evolu-failures.md) | Test helpers, duplicates and failures only Evolu finds | accepted (1–3); 4 proposed |
| [124](124-readers-tolerate-what-they-cant-use.md) | Readers tolerate what they can't use: settings, sorts, order keys, option colours | accepted; decision 1 built |
| [125](125-property-commands-by-id.md) | Property commands are addressed by id | accepted; built; amended 2026-10-20 (values by id, Q69) |
| [126](126-edits-send-what-changed.md) | Edits send what changed | accepted; built |
| [127](127-screens-in-the-lists-place.md) | Screens in the list's place, the sidebar's right-click, and screen switches in the queue | accepted; built; amended by 164 |
| [128](128-the-home-time-zone.md) | The home time zone: one synced setting, the agent's "today", and every context given its clock | accepted |
| [129](129-the-agents-tool-contract.md) | The agent's tools: list changes as deltas, unknown fields refused, ids everywhere, a SQL expression | accepted; amended by 250 |
| [130](130-the-relay-belongs-to-the-build.md) | The relay belongs to the build: onboarding doesn't ask for one, and the CSP names its host | accepted; superseded by 137 |
| [131](131-a-drop-that-completes-asks.md) | A drop or "Move to…" that completes tasks asks about their open subtasks, as completing does | accepted |
| [132](132-shared-looks-layers-and-the-command-control.md) | Shared looks are one class, the stacking order is named layers, one way to hide text, and every command control a `CommandButton` (R-64, R-65, R-81, R-83) | accepted (Q53–Q56 by owner; the rest by owner's delegation, D5; decision 3's reversal of Q54 confirmed by owner, D6) |
| [133](133-docs-check-holds-links-and-paths.md) | docs:check holds ADR back-links and the paths the docs name (Q64, R-89) | accepted (Q64 by owner; details by owner's delegation, D12); superseded by 134 |
| [134](134-lean-steering.md) | Lean steering: a small reading set, checks over habits, and the class fixed in one unit | accepted; amended by 161, 170; amended by 205 |
| [135](135-the-relay-on-the-vps.md) | The relay on the VPS: its own user, a systemd service, a tunnel, and only our owner | accepted; amended by 162 |
| [136](136-phones-before-the-agent.md) | The phone before the agent; the web app on Cloudflare Pages | accepted; amended by 196; amended by 199 |
| [137](137-sync-on-a-device.md) | Sync on a device: the account, the relay setting, adding a device, status, pausing and deleting | accepted; decision 3 amended by 139, decision 6 by 142 and 143, decision 5 by 146, decision 9 by 147, decisions 8 and 10 by 152 |
| [138](138-typed-command-arguments-and-changed-patches.md) | Typed command arguments, then patches only a diff can make (`Changed<T>`) | accepted; amended 2026-10-20 (Q69) |
| [139](139-sync-is-set-up-in-a-dialog.md) | Sync is set up in a dialog, not a first-launch flow | accepted; decision 3 amended by 140 |
| [140](140-where-the-recovery-phrase-is-kept.md) | Where the recovery phrase is kept, and what joining leaves behind | accepted; amended by 160 and 207; decision 4 by 209 |
| [141](141-the-qr-code-library.md) | The QR code for adding a device: uqr | accepted; amended by 146; amended by 171 |
| [142](142-a-refused-relay-reads-as-unreachable.md) | A refused account and an unreachable relay are one status, for now | accepted; amended by 143 |
| [143](143-how-the-sync-status-shows.md) | How the sync status shows: quiet when well, one status for every lost connection | accepted; amended by 145 |
| [144](144-copying-is-a-key-not-a-command.md) | Copying to the clipboard is a declared key and a button, not a palette command | accepted |
| [145](145-pausing-and-stopping-sync.md) | Pausing and stopping sync on a device: a switch, a box, one question | accepted; amended by 160 |
| [146](146-adding-a-device.md) | Adding a device: a warning, then the code until Done, and the words on request | accepted; amended by 149; amended by 171 |
| [147](147-the-web-app-on-cloudflare-pages.md) | The web app: a direct upload to Cloudflare Pages, its headers, a precaching service worker, an update banner | accepted; amended by 171 |
| [148](148-keeping-data-in-the-browser.md) | Keeping data in the browser: asked for when sync starts, and from Settings → Data | accepted; amended by 168, and 2026-10-31 (the installed app on iOS asks at launch) |
| [149](149-copying-the-join-text.md) | Add a device copies the code's text; a selection of the words copies only the words | accepted |
| [150](150-the-version-line.md) | Settings → General shows the build's version: its commit date and short hash | accepted; amended by 235 |
| [151](151-flags-for-several-tasks.md) | Inbox and Someday for several tasks; "As parent" says what the parent gives; flags in the palette and the menu | accepted; amended by 195 |
| [152](152-deleting-from-the-relay.md) | Deleting an account's data from the relay: how, and when | proposed (deferred) |
| [153](153-one-evolu-protocol-across-the-running-copies.md) | One Evolu protocol across the running relay and apps | accepted |
| [154](154-a-stable-signature-for-mac-debug-builds.md) | A stable signature for the Mac app's debug builds | accepted; amended by 219 |
| [155](155-ci-off-phase-4s-exit-the-mac-app-stays.md) | CI stays manual, out of Phase 4's exit; the Mac app stays | accepted; amended by 246 |
| [156](156-the-chaos-tests-and-the-idle-check.md) | The chaos tests on core and in the browsers; the idle check by hand | accepted |
| [157](157-one-write-per-value-in-a-step.md) | One write per value in a step, enforced by `Tx` | accepted |
| [158](158-a-move-in-a-plan-takes-the-new-branchs-values.md) | A move in a view's plan takes the new branch's values; a typed option adds to what a new task shows (R-171, R-172) | accepted |
| [159](159-the-store-is-built-in-layers-and-starts-as-a-job.md) | The store is built in layers, and starts as the queue's first job (R-145, R-144) | accepted; amended by 181 |
| [160](160-device-local-state-has-one-catalogue-of-readers.md) | Device-local state has one catalogue of readers; the relay and the pause are one value (R-142, R-181) | accepted; amended by 167 |
| [161](161-the-full-run-records-the-coverage-map-when-it-ages.md) | The full run records the coverage map when it is ten commits old (R-194) | accepted; superseded by 205 |
| [162](162-the-tests-run-on-the-relay-that-ships.md) | The sync and chaos tests run on the relay that ships (R-196) | accepted |
| [163](163-a-test-run-owns-its-temporary-folder.md) | A test run owns its temporary folder, and a test's folder has one maker (B-33) | accepted |
| [164](164-every-control-names-its-command.md) | Every control names its command: switches, selects and Settings' view buttons (R-148) | accepted |
| [165](165-a-hint-names-the-declared-key.md) | A hint names the declared key, never the key written out (R-132) | accepted |
| [166](166-moves-follow-the-drawn-order.md) | Several tasks move, and indent finds its parent, in the order the list draws them (R-175, Q79) | accepted |
| [167](167-every-window-follows-this-devices-state.md) | Every window of the app on a device follows what the device keeps (R-212, Q99) | accepted |
| [168](168-a-safari-tab-says-how-to-keep-its-data.md) | A Safari tab on iPhone or iPad says how its data is kept (Q97, OQ-19) | accepted |
| [169](169-a-loop-in-the-trash-is-repaired.md) | A loop in the Trash is repaired as a live one is (the chaos test) | accepted |
| [170](170-reviews-during-the-phase.md) | Reviews during the phase: a scoped review every 6 units, findings by severity, a fix reviewed against its finding | accepted; amended 2026-11-15 (a report's own fix-up not counted) |
| [171](171-scanning-the-add-a-device-code.md) | Scanning *Add a device*'s code: a scanner in the web app, behind a camera allowed for the app itself | accepted; amended by 207 |
| [172](172-the-phone-layout.md) | The phone layout: the same components, stacked as full screens by the shell | accepted; amended by 193; amended by 237 |
| [173](173-the-phones-input.md) | The phone's input: a tap opens, a long-press is the menu, swipes, a selection mode, a touch path for every command | accepted; amended by 191 |
| [174](174-the-phones-tests.md) | The phone's tests: a phone project for the tagged tests, phone-width snapshots, checks by hand at the exit | accepted; amended by 205 |
| [175](175-the-pages-lifecycle.md) | The page's lifecycle: what is typed survives the app being hidden or closed | accepted; amended by 177 |
| [176](176-erasing-this-devices-data.md) | Erasing this device's data: Settings → Data starts this device over with a fresh, empty account | accepted |
| [177](177-a-slow-job-holds-the-queue.md) | A slow job holds the queue: no watchdog releases it, and slowness is never a storage fault | accepted; amended by 182 |
| [178](178-indexes-on-evolu-and-a-browser-benchmark.md) | Indexes on Evolu by id, one index list for both adapters, and a benchmark in the browser | accepted; amended by 181, 183 |
| [179](179-tasks-v-for-known-tasks-and-one-pass-grouping.md) | `tasks_v` for known tasks is built from their own branches, and lists are grouped in one pass | accepted; amended by 183 |
| [180](180-a-new-row-writes-no-empty-content.md) | A row this device creates writes no empty content column; its lifecycle columns are always written | proposed; not to be built (by owner, measured too small a gain) |
| [181](181-the-list-first-at-start-and-on-refresh.md) | The list first: the start repairs after the first view, and a refresh counts after the rows | accepted |
| [182](182-a-long-command-says-what-it-does.md) | A long command says what it does: "Importing N tasks…" while an import runs | accepted |
| [183](183-a-refresh-reloads-only-the-rows-in-view.md) | A refresh reloads only the rows in view | accepted |
| [184](184-text-size.md) | Text size: a setting per device, and larger text by default | accepted; amended by 237 |
| [185](185-sync-liveness.md) | Sync notices a dead connection: a sync check when shown, online and every 5 minutes; "synced" from the relay's last answer | decisions 1, 4 superseded by 189; decision 3 superseded by 194 |
| [186](186-checks-for-hidden-slow-work.md) | Checks for hidden slow work: a reviewer item, per-action ceilings, 1,000 against 10,000, and a sweep at 10,000 | accepted; wiring amended by 226 |
| [187](187-a-new-task-always-within-reach.md) | A new task always within reach, and seen once made: the floating + on touch, *New task* in the view's header with a mouse | accepted |
| [188](188-collapse-all-and-a-view-menu-on-the-desktop.md) | Collapse all and expand all, kept per view; the desktop's view menu; the drop rules beside the filter | accepted |
| [189](189-evolu-notices-a-dead-connection.md) | Evolu notices a dead connection; the app checks only when shown (supersedes 185's decisions 1 and 4) | accepted; decision 2 superseded by 194 |
| [190](190-notes-as-a-chip.md) | Notes as a chip: a built-in field a row can show | accepted; amended by ADR 206 (its chip box on the panel) |
| [191](191-a-finger-drags-a-row.md) | A finger drags a row: hold to lift, move to drag, lift without moving for the menu (amends Q93, ADR 173) | accepted |
| [192](192-a-completed-task-lingers-briefly.md) | A completed task stays ticked for 2 seconds before it leaves; the phone's toast is 2 seconds | accepted; amended by 241 (superseded); amended by 242 |
| [193](193-the-phone-view-header-is-one-bar.md) | The phone's view header is one bar and a date line, without the filter pill | accepted; amended by 237; amended by 264 |
| [194](194-up-to-date-since.md) | The sync status says "Up to date since", from Evolu 8.27.1; no sync request when shown | accepted |
| [195](195-mark-processed-for-inbox-tasks.md) | *Mark processed* is offered only for a selection holding a task in the Inbox | accepted |
| [196](196-one-agent-for-any-mcp-client.md) | One agent program for any MCP client: Hermes on the VPS, Claude Code and Claude on the Mac | accepted; amended by 199; amended by 202; amended by 250 |
| [197](197-agpl-with-an-app-store-exception.md) | AGPL-3.0 with an App Store exception | accepted |
| [198](198-value-boxes-suggest-tags-and-options.md) | The view editor's value boxes suggest tags and options as you type | accepted |
| [199](199-recurrence-before-the-agent.md) | Times of day, recurrence and notifications (Phase 6) and a native iOS and iPadOS build (7) before the agent (8) | accepted; amended by 202 and 207 |
| [200](200-times-recurrence-and-notifications.md) | Phase 6's design: times of day, recurring tasks and notifications | accepted; amended by 204; decisions 20 and 39 by 210; decision 45 by 214 if accepted; decision 46's planner by 224 if accepted; decisions 43 and 44's morning summary by 225; decision 6 by 251 |
| [201](201-date-chips-you-choose.md) | Do date, Due date and Deadline as chips you choose | accepted; amended by ADR 206 (their chip boxes on the panel) |
| [202](202-phase-6-delivered-unit-by-unit.md) | Phase 6 delivered to the owner's devices unit by unit; Phase 5's exit a rolling week | accepted; amended by 205 |
| [203](203-times-first-in-a-view-sorted-by-hand.md) | Times first in a view sorted by hand | accepted |
| [204](204-the-repeat-ui.md) | The repeat UI (Phase 6, unit 8) | accepted; amended by 268 |
| [205](205-end-to-end-tests-in-the-full-run-and-the-deploy-needs-one.md) | End-to-end tests run in the full run only; a deploy needs a passing full run | accepted |
| [206](206-built-in-fields-open-in-the-panel.md) | A built-in field opens in Settings → Properties' panel, its locked parts as text | accepted |
| [207](207-phase-7-a-universal-ios-app-on-a-free-apple-id-first.md) | Phase 7: one universal iOS app from the same code, on a free Apple ID first; its units, spike and exit | accepted; decisions 4 and 9 amended by 208, decision 3 by 209; decision 9 and unit 2 by 211 |
| [208](208-the-ios-app-plans-again-when-ios-wakes-it.md) | The iOS app plans again when iOS wakes it in the background (best effort), after a spike | accepted; decision 5 by 213 if accepted; the wake's hand-over by 231; amended by 236, 232, 243 |
| [209](209-a-reinstalled-native-app-starts-as-a-fresh-install.md) | A reinstalled native app starts as a fresh install: a phrase left in the keychain is forgotten | accepted; amended by 211 |
| [210](210-yearly-weekdays-workdays-and-the-workdays-setting.md) | A year's numbered weekday, a month's numbered workday, and the Workdays setting | accepted |
| [211](211-no-storage-pressure-test-two-safeguards-instead.md) | No storage-pressure test on iOS; two safeguards instead | accepted |
| [212](212-views-group-by-a-choice-property.md) | Views group by a choice property, such as priority | accepted; amended 2026-11-23 (15–17, not built); amended by 266 |
| [213](213-the-relay-wakes-the-ios-app-with-a-content-free-push.md) | The relay wakes the iOS app with a content-free push when the account changes | proposed |
| [214](214-sealed-reminders-the-relay-sends-web-reminders-it-cannot-read.md) | Sealed reminders: the relay sends the web app's reminders at their time, unable to read them | proposed |
| [215](215-a-formatter-and-comments-that-explain-the-code.md) | A formatter, and comments that explain the code rather than its history | accepted |
| [216](216-a-decision-takes-a-task-out-of-the-inbox-and-someday.md) | A decision about a task takes it out of the Inbox for good; a do date and Someday exclude each other | accepted |
| [217](217-time-limits-judged-by-the-machine-s-load.md) | Test time limits: a wait catches a hang, a budget is judged only on a quiet machine | accepted; amended by 252 |
| [218](218-arranging-the-sidebar-groups-and-the-order-of-views.md) | Arranging the sidebar: groups, and the order of views | accepted |
| [219](219-the-mac-app-updates-itself.md) | The Mac app updates itself | accepted; amended 2026-11-27 (a direct download first, then the store or the self-updater); release order by 254 |
| [220](220-a-span-of-n-days-covers-n-days.md) | A span of N days covers N days, today included | superseded by 222 |
| [221](221-calendar-periods-in-the-filter-language.md) | Calendar periods in the filter language | accepted |
| [222](222-a-day-span-ends-on-the-day-today-plus-n-names.md) | A day span runs from today to the day `today+Nd` names | accepted |
| [223](223-a-page-shown-again-refreshes-only-what-the-time-moved.md) | A page shown again the same day refreshes only what the time moved; slow jobs measured on the iPhone | accepted; decision 2 amended 2026-11-23; its measure amended by 226; amended by ADR 224 (the trace); amended by 232 |
| [224](224-the-os-reminder-calls-run-outside-the-queue.md) | A wake's slow database: find which hop waits, then fix it there | accepted (rewritten 2026-11-23; decision 1 built as the trace; amended 2026-11-24: WebKit's timer work-around, find the trigger); amended by 232 |
| [225](225-the-morning-summary-is-todays-list.md) | The morning summary is Today's list as it will stand that morning, with a switch on each device | accepted; built (decision 2 as built, D181) |
| [226](226-diagnostics-user-timing-and-an-inspectable-testflight-web-view.md) | Diagnostics: each job's steps as User Timing, and the TestFlight build's web view inspectable from Safari | accepted; built; amended by 232 |
| [227](227-one-case-rule-in-filters.md) | One case rule in filters | accepted (not built) |
| [228](228-a-view-s-icon-chosen-by-the-person.md) | A view's icon, chosen by the person | accepted (not built) |
| [229](229-a-change-reads-the-same-before-after-and-whichever-way.md) | A change reads the same before, after, and whichever way it was made | accepted (the principle by owner; details D183) |
| [230](230-fewer-round-trips-to-the-database-after-an-unlock.md) | Fewer round trips to the database after an unlock | accepted (amended: memory on every host) |
| [231](231-a-wake-run-as-the-shell-s-own-script.md) | A wake run as the shell's own script, to keep the web content running | accepted; amends 208 |
| [232](232-diagnostics-at-the-launch.md) | Diagnostics at the launch | accepted; amends 208, 223, 224, 226; amended by 235, 243 |
| [233](233-a-stuck-database-worker-the-app-reloads-when-shown-again.md) | A stuck database worker: the app reloads when it is shown again, only when nothing unsaved waits | accepted |
| [234](234-a-backup-restored-onto-a-new-phone-opens-the-account-as-it-was.md) | A backup restored onto a new phone opens the account as it was | accepted |
| [235](235-the-about-page-and-the-apps-version.md) | The About page and the app's version | accepted; amends 150, 232 |
| [236](236-the-ios-app-adopts-the-scene-lifecycle.md) | The iOS app adopts the scene lifecycle | accepted; amends 208 |
| [237](237-one-design-system-type-spacing-and-components.md) | One design system: type as iOS scales it, a spacing scale, and one family of rows, controls and headers | accepted; amends 111, 172, 184, 193 |
| [238](238-a-task-opened-from-the-palette-is-shown-in-a-list.md) | A task opened from the palette is shown in a list that holds it | accepted; amended by 239 |
| [239](239-a-task-opened-from-outside-the-list.md) | A task opened from outside the list, and what a notification opens | accepted |
| [240](240-the-web-app-between-releases-the-native-apps-together.md) | The web app between releases; the native apps released together | accepted; amended by 250; by 254 |
| [241](241-nothing-moves-under-the-pointer.md) | Nothing moves under the pointer while it is over the list | superseded by 242 |
| [242](242-a-click-right-after-the-list-moves-is-ignored.md) | A click right after the list's rows change is ignored | accepted; amended 2026-12-01 (a run of ticks leaves together, the guard watching for a week, the Mac's diagnostic log) |
| [243](243-more-lines-in-the-diagnostic-log.md) | More lines in the diagnostic log, on the Mac and the iPhone | accepted; amends 208, 232 |
| [244](244-a-context-parent-sorts-by-what-it-is-shown-for.md) | In a sorted view, a parent shown for context is drawn above each run of its tasks | deferred (245) |
| [245](245-the-logbook-is-flat.md) | The Logbook is flat | accepted; defers 244 |
| [246](246-no-github-workflow.md) | No GitHub workflow and no pull request template | accepted |
| [247](247-a-free-public-relay.md) | One relay for everyone: a free public relay on the second VPS, until paid sync | proposed |
| [248](248-counts-without-someday.md) | Counts without Someday: the heading shows both numbers, each view's badge chooses | accepted |
| [249](249-the-header-is-laid-out-by-the-list-s-width-alone.md) | The header is laid out by the list's width alone, never by its text | accepted |
| [250](250-the-agent-phase-8-design.md) | The agent (Phase 8): a device with guard rails, its tools, and the service | accepted; decision 11 by 251; decisions 11 and 20 by 253; decisions 20 and 23 by 256; decision 20 by 258 and 259 |
| [251](251-repairs-never-rewrite-what-they-cannot-read.md) | Repairs never rewrite a value this version can't read | accepted |
| [252](252-the-full-run-watches-free-memory.md) | The full run starts only with enough free memory, records it, and stops its own steps before the machine runs out | accepted; amended by 267 |
| [253](253-the-agent-released-on-its-own.md) | The agent is released on its own, and tells you when a newer one is out | accepted; amended 2026-12-09 (the check's switch); decision 3 by 254 |
| [254](254-releases-in-order-one-mark-of-what-every-app-reads.md) | Releases go out in order, and one mark says what every app can read | accepted |
| [255](255-a-device-only-setting-says-so-in-its-label.md) | A device-only setting says so in its label: a "This device" pill, and one sentence for the rest | accepted |
| [256](256-the-agents-locks-held-by-the-system.md) | The agent's locks are held by the system, ending with their process | accepted; amended by 257 |
| [257](257-the-full-runs-lock-held-by-the-system.md) | The full run's lock is held by the system too, through one lock owner | accepted |
| [258](258-connect-an-assistant-in-one-command.md) | Connecting an assistant is one command: `cinnabar-agent connect` | accepted |
| [259](259-the-macs-background-item-named-cinnabar-agent.md) | The Mac's background item is named Cinnabar Agent: the service starts from a small signed app | accepted |
| [260](260-a-reminder-is-a-task-with-a-bell.md) | A reminder is a task with a bell: dismissed, not completed | superseded by 263 |
| [261](261-the-phones-date-picker-opens-without-the-keyboard.md) | The phone's date picker opens without the keyboard; while typing, the calendar steps aside | accepted; amended 2026-12-21 (decision 4: the keyboard up however far iOS scrolled) |
| [262](262-progress-on-a-parent-task.md) | Progress on a parent task: how much of the work below it is done | accepted |
| [263](263-reminders-retired.md) | Reminders retired: a task is the one kind of thing | accepted |
| [264](264-every-phone-screen-has-a-views-bar.md) | Every phone screen has a view's bar: "‹" beside its title | accepted |
| [265](265-the-export-format-documented-and-promised.md) | The export format, documented and promised | accepted |
| [266](266-a-drop-into-a-date-group-sets-that-day.md) | A drop into a date group sets that day | accepted |
| [267](267-arch-check-eslint-threads-by-free-memory.md) | arch:check's ESLint threads by free memory | accepted |
| [268](268-dates-at-the-start-of-quick-entry.md) | Dates at the start of quick entry | accepted |

## Rules

- A new ADR (or one that supersedes an old one) is required for: any change to a decision above, any new dependency beyond a devDependency, and any deviation from the spec because of library reality.
- Status is `proposed`, `accepted`, or `superseded by NNN`.
- **Before the code** (owner's rule, 2026-09-30): an ADR is written before its implementation. When the conversation settled every point, it's written as `accepted (by owner, <date>, in conversation)`; when it holds details the owner hasn't seen, it's `proposed` and the code waits for the owner's acceptance. Unsettled points are asked about, not decided in the ADR.
- **Links both ways.** An ADR that changes an earlier one names it in its header (`- Amends: ADR NNN …` or `- Supersedes: ADR NNN …`), and the earlier ADR's status line gets a back-link (`; amended by ADR NNN (what)` or `; superseded by ADR NNN`), in the same commit. The index's Status column says the same.
- **The agent writes ADRs with status `proposed` only.** The owner flips them to `accepted`.
- Copy [000-template.md](000-template.md). Numbers are never reused.
