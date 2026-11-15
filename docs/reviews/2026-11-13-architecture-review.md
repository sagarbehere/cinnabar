# Architecture review, 2026-11-13 (Phase 6, before its exit)

This review follows [prompt.md](prompt.md), run at the owner's request (2026-11-13) before Phase 6's exit. It covers the code at `005f6c18`, most attention on what changed since the last review (`4b47f7fe`, 2026-11-01): all of Phase 6 (times of day, `now` in filters, date-property times, the recurrence engine and its UI, ADR 200 and ADR 204; notifications), 432 commits. Priority 7 was "Readiness for Phase 6's exit and for Phase 7, a native iOS and iPadOS build". **It stands in for the scoped review that was due** (ADR 170; 11 product commits since `ea7c3735`).

Reviewed up to: `005f6c18`

`perf:sweep` (ADR 186 decision 4): not run with this review; the Mac was under outside load all session (load average 8–16, another project's model checker). It runs alone, at a low load, before the findings below are called done; its result goes in D92 of `docs/reviews/2026-10-20-delegated-decisions.md`.

Ids continue the numbering: findings R-439 to R-476, questions Q121 to Q132. Decisions taken under the owner's delegation: D148 to D156.

**How it was done.** Six reviewers worked in parallel, read-only, on the strongest model: core, filter and storage (C); `apps/*/src` and the store (A); `packages/ui` (U); tests and tooling (T); spec and ADR agreement, readiness, `infra/` and the backlog (S); the Mac shell, `apps/app/src-tauri` and `scripts/lib/tauri-config.ts` (M). Probes ran in the session's scratchpad, never in the repo: C's `now-types.ts`, `horizon.ts`, `beirut.ts`; A's `click-screen`, `failing-notifier`, `cold-restore` tests; U's `hints.test.ts`; T's `shape`, `fits`, `clock`, `race` tests, `spec-refs.ts`, `e2eonly.ts`; S ran `spec-check.ts --phase-exit --no-diff` (read-only). M read the pinned plugin's Swift for macOS and iOS; the merger re-read its `NotificationHandler.swift` and confirmed R-439. Each finding says what was confirmed.

They wrote 46 findings and 25 questions. Merged: **38 findings**, **12 questions** (and 8 answered under delegation). The merges: "Tauri means macOS" (M-2, A-4, S-1, T-10, U-9: R-443); the notification words and the literal display name (C-1, U-1, A-4's words, S-1's words, S-7: R-444); the deploy before its full run (T-2, S-3: R-446); R-324 and Q113 lost (S-5, C's records: R-455); the copied picker words and the date formatter (A-7, U-9: R-469); the permission re-read on focus only (U-1, A-4, M-6.9, S-6: R-457).

## What held

The reviewers looked hard at Phase 6's riskiest rules and found them sound:
- **One writer of a date group** (`date-group.ts`); `Tx.insert`/`update`/`upsert` refuse a partial group (R-376), derived from `DATE_GROUPS`; only import's `upsertKnown` and `revert` skip it, as documented (C).
- **One writer of completions** (`statusesTx` → `tx.complete` → `writeCompletionsTx` at the step's end); drops, repairs and done copies agree; done copies' ids from one formula shared with the import's check (C). One exception, R-461.
- **`now` in filters:** the compiler and the reference evaluator share `nowTests`, `nowForms`, `passes`; a fixed time's local day is worked out the same way in both, probed across Beirut's midnight DST change (C). One gap, R-459.
- **No second copy** of date, time, zone or recurrence logic in ui, the apps or scripts; one time formatter; phrases, a rule's description, its preview, the builder's model and the toasts' words are all core's (C, U).
- **ADR 200 decision 28:** every one of its 16 two-device outcomes has a named two-replica test (S); 15 assert what the bullet claims (T; the gaps are R-448, R-450).
- **Notifications as decided:** decisions 43–49, D145–D147 and [UI-105]–[UI-110] are built as written (S); the planner is pure and in core (C, A).
- **The hold** (ADR 204): one timer owner, `COMPLETE_LINGER_MS` in `timing.ts`, a touch and a keyboard path (A, U).
- **Zones:** 22 Phase 6 test files pass under three other host zones; no Phase 6 test reads the machine's zone (T).
- `infra/` names nothing of the owner's; every backlog entry removed since `4b47f7fe` names its commit (S).

## Summary

1. **Reminders scheduled by an earlier launch can't be withdrawn** (R-439, confirmed in the plugin's source). The pinned plugin's `pending()` lists only what this process scheduled; after a relaunch the scheduler sees nothing, reuses numbers from 1 and leaves the rest to fire: reminders of tasks done elsewhere, or after notifications were turned off, with their titles. On iOS, where nearly every launch is cold, they also crowd the 64 pending.
2. **Notifications sit on the data path** (R-440, confirmed). The plan is a refresh step inside the start's own job: a notifier that throws stops the account opening, and with notifications on, fails every refresh before the counts. An optional device feature can take the list down.
3. **A reminder's click opens its task in the wrong place** (R-441, R-442, both confirmed). A warm click opens it behind Settings, Help, the Trash or the view editor (skipping [UI-67]'s question); a cold click is undone by the restore of kept text, leaving the Inbox and a pane open on nothing.
4. **"Tauri" is read as "macOS"** in four ways (R-443): Rust `cfg`s, the capability's platforms, a bare `isTauri` in JS, and a user-agent sniff for the Keychain. An iOS build would fail every refresh's plan, keep the phrase in `localStorage` and lose Join's scanner. Core's words say "macOS" and write the display name by hand, a fixed point nothing checks (R-444).
5. **`verify:fast` runs no end-to-end test in 98% of runs, and the escape count treats those runs as having chosen every test** (R-445). `process.md` says otherwise. With R-446 (ADR 202's full run before a deploy has no guard), unit 9 shipped with no end-to-end test run on it.
6. **Two-device tests share one clock** (R-448) and **the chaos tests leave out most of Phase 6's writes** (R-449): different days, different zones, undo against a late completion, a rule set midway, are never raced. One race is driven by a raw row write, and the real operation gives the other answer than [DATA-59] says (R-450).
7. **Phase 6's exit is blocked by three things** (R-447): [DATA-19]'s test, [UI-109]'s manual mark, and this report; `phases.md` has no exit line for Phase 6. Two records went missing: R-324 and Q113, approved by the owner, are neither done nor in the backlog (R-455).

## Findings

### Duplicate sources of truth

#### R-439 ★ The plugin's `pending()` lists only what this process scheduled: after a relaunch, earlier reminders can't be seen or withdrawn
- **Severity:** structural (★: the owner's week on the Mac; on iOS every cold launch). Reviewer M-1; confirmed by reading the plugin's Swift (the merger re-read it).
- **Evidence:** `~/.cargo/registry/src/*/tauri-plugin-notifications-0.5.0-rc.16/macos/Sources/NotificationHandler.swift:7` `notificationsMap`, in memory, filled only by `show` in this process (`NotificationPlugin.swift:194`); `:163-166` `toPendingNotification` returns nil for a request not in it; `NotificationPlugin.swift:278-286` `getPending` maps the OS's list through it. iOS the same (`ios/Sources/NotificationHandler.swift:8,168-172`). The app takes the list as the OS's truth: `apps/app/src/tauri-notifier.ts:25-28` `held()`; `apps/app/src/state/reminders.ts:38` diffs against it, `:61-62` `turnOff` cancels only it; `packages/core/src/reminders.ts:229-247` hands out the lowest free numbers from 1. The test's fake lists everything the "OS" holds (`tauri-notifier.test.ts:10`, "left by an older build"), the OS's behaviour, not the plugin's.
- **What happens:** launch A schedules 1..N; launch B's `held()` is `[]`, it schedules 1..M over them; M+1..N fire with A's content (a task done or deleted elsewhere while the app was closed; a reminder twice). [UI-106]'s "turning off withdraws every reminder this device planned" fails across a relaunch, and the titles shown are the ones the Settings line says sit outside the encryption. ADR 200 decision 49's spike ("the pending list held exactly what was left") held only within one process.
- **Canonical:** the first plan of each process cancels everything this app has pending (`cancelAll`, the OS's `removeAllPendingNotificationRequests`, scoped to the app; grant `notifications:allow-cancel-all`), clears `REMINDER_KEYS`, then schedules; from then on `held()` is right for the process. The `Notifier` contract says so. Upstream, `PendingNotification` should be built from the request itself; drop the first-plan cancel at the reviewed bump that fixes it (Q124).
- **Steps:** a per-process fake (its `pending` lists only what this fake instance scheduled); tests: schedule 3, a new process plans 1 → the OS holds 1; turn off across a relaunch → the OS holds none; then the fix.
- **Spec/ADR:** a correction note on ADR 200 decision 49's spike; [UI-108] is then true as written. D155.
- **Guard:** the per-process fake; the bump check as a comment at the plugin's pin in `Cargo.toml` (as built; review F2 of 5123375, and note F1 of acca64f: the JS package's pin is tied to it by R-464).
- **Lessons:** 9 and 11: the fake was built from the OS, not the plugin, and the spike never relaunched between scheduling and listing. Lesson 11's guard covers sync claims only.
- **Status:** done (this unit): a run's first notifier call withdraws everything the app has pending (`cancelAll`, `startFresh` in `tauri-notifier.ts`); with notifications off a plan withdraws what is held; the fake lists only its own run's; ADR 200 decision 49 corrected; the bump check in a comment at the plugin's pin in `Cargo.toml` (review F2 of 5123375). Q124: filed upstream as Choochmeque/tauri-plugin-notifications#406 (2026-11-13).

#### R-443 ★ "The Mac app" is decided four ways; an iOS build would fail every plan, keep the phrase outside the Keychain and lose the scanner
- **Severity:** structural (★ Phase 7). Reviewers M-2, A-4, S-1, T-10, U-9.
- **Evidence:** Rust `cfg(target_os = "macos")` (`apps/app/src-tauri/Cargo.toml:24-28`, `src/lib.rs:4,29,42-45`); the capability's `"platforms": ["macOS"]` (`capabilities/notifications.json:5`); a bare `isTauri` (`apps/app/src/platform.ts:5`) for the notifier (`App.vue:148`: on iOS the plugin isn't compiled in, `permission()` rejects, and with R-440 every refresh fails), the camera (`App.vue:52-53`: "the desktop app shows codes, it doesn't scan them"; no Join scanner in any native app, ADR 171), keeping (`App.vue:147`) and the service worker (`main.ts:12`, `service-worker.ts:23-24`; right for iOS by accident of the same boolean); a user-agent sniff for the phrase store (`account-key.ts:62-67`, `tauri && platformName(userAgent) === 'Mac'`: iOS would keep the phrase in the webview's `localStorage`). Comments read Tauri as the Mac (`App.vue:148`, `notifier.ts:2`). `scripts/lib/tauri-config.ts` emits one macOS-shaped config; `scripts/lib/paths.ts:98` `isCode` misses `Cargo.toml`, `build.rs`, an iOS config, `Info.plist` and entitlements (T-10, probed).
- **Canonical:** one host description, resolved once at launch from the shell (a `shell_offers` command answered from the same `cfg`s that compile the plugins, so JS can't believe in a plugin Rust doesn't have), never from the user agent: `Shell = {kind:'browser'} | {kind:'tauri'; os:'macos'|'ios'}` and what it offers (phrase store, notifier, scanner, updates, keeping, the OS's name), in `apps/app/src/host.ts`. Every gate reads it; `isTauri` stays only for Evolu's SharedWorker workaround (ADR 014). The iOS row says "none" until Phase 7's ADR decides (Q125–Q131).
- **Steps:** the command and `host.ts`; each branch to a capability; `isCode` over all of `src-tauri/` but `target/` and `gen/schemas/`; Phase 7's first unit does the Rust and config side (the readiness list below).
- **Spec/ADR:** Phase 7's ADR (amends [SYNC-21], [UI-23]/ADR 171, [UI-106], [UI-107], ADR 016, ADR 140).
- **Guard:** a type (`AppOptions` takes the host description; `Notifier` and `PhraseStore` built only from it); signature `is-tauri-outside-platform`.
- **Lessons:** 1 and 14 (one concept, several owners; "the shell" taken as "macOS"); no guard covered platform checks.
- **Status:** done (ADR 207 units 0 and 1). Unit 0: `shell_offers` in `lib.rs` (on every target), `host.ts` (`resolveHost` once in `main.ts`; the shell's `os` also `'other'`, for a fork's Linux or Windows build), every gate reads it (the phrase store and the notifier built only from it, `devicePhrases`, `deviceNotifier`; the scanner, the keeping ask, the service worker), no user-agent sniff; signature `is-tauri-outside-platform`; `isCode` over all of `src-tauri/` but `target/` and `gen/schemas/`. the store's words per OS come from the notifier, built only from the host (unit 3, D164; B-153 closed); unit 1 (972bae2, 01f3bab): `cfg(apple)` for the crates and commands, the capability's `"iOS"`, the three configs, `gen/apple`.

#### R-444 ★ Core's notification words name macOS and write the display name by hand; the button's text isn't its command's title; nothing guards the display-name rule
- **Severity:** debt (★: breaks a fixed point today; wrong on every phone). Reviewers C-1, U-1, A-4, S-1, S-7.
- **Evidence:** `packages/core/src/reminders.ts:32,33,35` (`NOTIFY_WORDS`: "…which macOS keeps outside Cinnabar's encryption", "macOS has notifications off for Cinnabar", "Reminders come from the Mac app. A browser can't remind you while Cinnabar is closed"), the only literal display names in product code outside `app-info.ts` (`git grep`); everywhere else core uses `APP_DISPLAY_NAME` (`keeping.ts:23`, `account.ts:13`, `erasing.ts:26`). `:34` writes "Up to 60 reminders" beside `PLANNED_AT_MOST = 60` (`:39`). `core/commands/notify.ts:20` "Open macOS notification settings"; `ui/src/components/SettingsScreen.vue:253` shows "Open System Settings" in its slot, the tooltip the title (`CommandButton.vue:27-29`): two labels for one command (§3). Job labels shown in failure toasts: `apps/app/src/state/reminders.ts:79,108` ("Ask macOS…"). `scripts/arch/signatures.ts` has no signature for the display name.
- **Canonical:** now: `${APP_DISPLAY_NAME}`, the 60 from the constant, the button through `v-slot="{ label }"` (as `RepeatFieldRow.vue:19`). With Phase 7: `NOTIFY_WORDS` a function of the host's OS name (Q128).
- **Spec/ADR:** [UI-106], [UI-107] reworded when Q128 is answered; none now.
- **Guard:** signature `literal-display-name`, its pattern built from `APP_DISPLAY_NAME` when it runs, over product code, allowed only in `app-info.ts` (rule 4); `command-labels.test.ts` extended: a `CommandButton` whose slot is literal text equals its command's title, or is an icon or a reasoned short form (`QuickFilterBar.vue:52`, `SettingsScreen.vue:225`).
- **Lessons:** 8 (`command-labels.test.ts` reads only a written `label=`); the fixed point was a habit, not a check (rule 4).
- **Status:** done for now (this unit, D154): the words from `APP_DISPLAY_NAME` and `PLANNED_AT_MOST`; the button shows its command's title; signature `literal-display-name` (built from the name, not on a comment's line); `command-labels.test.ts` reads a written-out button text too (the title, its own `label`, or a short form the spec names). The words per OS wait on Q128.

#### R-452 What Enter in the time box sends is decided in ui logic
- **Severity:** debt. Reviewer U-3.
- **Evidence:** `packages/ui/src/logic/picker.ts:90-111` (`withTimeBox`, `waitsForBox`, `timeBoxPick`: whether a date pick takes the box's time, whether it waits, what Enter or *No time* sends: a date with a time, a time alone [DATA-47], a clear), run by `PickerDialog.vue:52-81`. §2: "which choice Enter takes belongs in core". The parsing beside it is core's (`core/dates.ts:62-90`). Unit-tested (`picker.test.ts`); only the layer is wrong.
- **Canonical:** core exports `pickWithTimeBox` and `timeBoxPick` beside `timeBoxEdit`, over a core `DatePick` type that ui's `PickValue` embeds.
- **Guard:** the move (dependency-cruiser keeps it there); a reviewer item, as for B-19.
- **Lesson:** 3 (an owner in the wrong layer).
- **Status:** done (this unit): core's `dates.ts` owns `DatePick` (a date, a time alone or *No time*, a clear) and `withTimeBox`, `waitsForBox`, `timeBoxPick`, `timeBoxZone` beside `timeBoxEdit`, generic over a picker's own pick type; ui's `PickValue` embeds `DatePick`; `PickerDialog.vue` runs core's; the tests moved to `dates.test.ts`. The reviewer item not added (rule 11: §2's test already asks it).

#### R-453 Two tickers for "now": for up to a minute after midnight the schema's today runs ahead of `state.today`
- **Severity:** debt. Reviewer A-5; by reading.
- **Evidence:** the minute ticker (`App.vue:71`; `ui/src/logic/minute.ts:11-15`) drives `minuteMoved` (`store.ts:348`; `state/loading.ts:204-213`), which sets `schemaAt(s, clock)` whose `today` is the clock's (`core/src/clock.ts:65-70`); the day ticker, every 60 s unaligned (`App.vue:150` `watchDay` → `createTodayTick`, `ui/src/logic/timing.ts:159-170`), drives the refresh that sets `state.today` (`loading.ts:182`). Between them chips, toasts and click texts use yesterday while `now` lists use today.
- **Canonical:** one ticker: the minute's tick checks `dayOf(clock)` and posts the day's refresh when it changed; `createTodayTick` and `TODAY_CHECK_MS` go. It also serves R-457's clock jump.
- **Spec/ADR:** ADR 073 decision 10 amended.
- **Guard:** a store test across midnight: one tick, and `state.today` equals the schema's today.
- **Status:** done (this unit, D156): one tick, the minute's turn (`minuteTurn` in `loading.ts`); `createTodayTick`, `TODAY_CHECK_MS`, `watchDay` and `today.ts` gone; ADR 073 decision 6 amended; a store test across midnight.

#### R-456 Whether notifications are "on" is decided twice, and the two disagree when the OS has no answer for the app
- **Severity:** minor. Reviewer U-2.
- **Evidence:** `SettingsScreen.vue:250` draws the switch on when `on && permission !== 'denied'`; `apps/app/src/state/reminders.ts:36` plans only when `on && permission === 'granted'`. With `on` and `prompt` (a reset in System Settings; a signature change, B-75) the switch is on, nothing is planned, nothing says why.
- **Canonical:** one core `notifyState({on, permission}) → 'off' | 'on' | 'refused'`, `prompt` reading as off (D148); the planner gates on it, Settings draws it.
- **Guard:** the type: the prop carries `notifyState`'s result.
- **Status:** done (this unit, D148): core `notifyState`; Settings draws it and the planner gates on it; the window back reads macOS only while on or the section shows (note F1 of 81ac982).

#### R-460 The short date words are mapped to their fields by hand three times; `builtin-field-list` can't see these forms
- **Severity:** minor. Reviewer C-4.
- **Evidence:** `packages/core/src/recurrence.ts:11,14` (`RepeatAnchor`, `ANCHOR_FIELD`); `reminders.ts:47-48,174` (`ReminderKind`, a ternary on the word); `quick-end-pieces.ts:24`; the catalogue's `alias` already pairs them (`filter/src/fields.ts:121-124`). `scripts/arch/signatures.ts:246-262` matches field names only.
- **Canonical:** filter exports `DateWord`, `DATE_WORDS`, `dateFieldOfWord` from the catalogue; `RepeatAnchor` and `ReminderKind` become `DateWord`.
- **Guard:** both forms added to the signature, each with a test case. **Lesson:** 8.
- **Status:** done (this unit): filter's catalogue exports `DateWord`, `DATE_WORDS`, `DATE_FIELD_OF_WORD`, `isDateWord`; `RepeatAnchor` and `ANCHOR_FIELD`, the reminders' kinds and their field, and quick entry's `due`/`deadline` read from them; `builtin-field-list` catches a date's word mapped to its field in a record or a ternary (tested).

#### R-469 The repeat picker copies core's words; the app rebuilds the day formatter at five places
- **Severity:** minor. Reviewers A-7, U-9.
- **Evidence:** `apps/app/src/state/repeat-picker.ts:42` "Repeat can't be read" (owned by `core/repeat-shown.ts:33`), `:56` "Custom…" (named in `core/repeat-plan.ts:51`'s sentence), `:67`. `(d) => formatDayDate(d, state.today)` at `state/panes.ts:86`, `state/reminders.ts:88`, `state/repeat-builder.ts:58`, `state/repeat-picker.ts:38`, `state/linger.ts:102`; the owner made for it is `toast-words.ts`'s `toastWordsFor(…).formatDate`.
- **Canonical:** core exports both words beside their owners; one formatter, `formatDayDate` moved to filter beside `shortWeekday` and `shortDateText` it is built from (R-408), so the agent shares it.
- **Guard:** a test that the picker's note is core's label. **Lesson:** 3.
- **Status:** done (103rd session): `formatDayDate` and `formatShortDate` in filter's `dates.ts`, tested there; the app's five closures one `dayDateFor` (`toast-words.ts`, which `toastWordsFor` uses); `UNREADABLE_REPEAT` and `CUSTOM_REPEAT` exported by core beside their owners, the picker's note tested to be the ↻'s label.

### Layering and boundaries

#### R-440 ★ The reminder plan is a refresh step: a failing notifier stops the start, and with notifications on fails every refresh
- **Severity:** structural (★: an optional device feature on the data path; the iOS plugin is untested, an rc can change). Reviewer A-2; confirmed by probe.
- **Evidence:** `apps/app/src/state/reminders.ts:104-107` registers the plan as a refresh step; steps run inside `showList` (`state/loading.ts:189`), the start's own job (`store.ts:296-305`), before `countViews` (`loading.ts:217`). `read()` (`reminders.ts:49-53`) asks `notifier.permission()` at every plan, even with notifications off. Probe `failing-notifier.test.ts`: with `permission()` rejecting, `createTestStore` throws; the account never opens. With notifications on, a rejected `held()` or `schedule()` fails each refresh; `countViews` and later steps are skipped. Each refresh also waits on OS round trips before the counts.
- **Canonical:** the plan is its own job, posted after a refresh and at its other triggers (at most one waiting); its failure is its own toast. The permission is read only while notifications are on or Settings → Notifications is shown.
- **Steps:** `d.onRefresh(() => d.post(plan, …))` coalesced; `listen()` out of the steps (R-442); the store test below.
- **Spec/ADR:** a line in architecture.md §3's "React to data changes" row: a device side effect is a job the refresh posts, never a step of it.
- **Guard:** a store test with a notifier whose every method rejects: the account opens, a change refreshes the list and counts, one toast names the plan.
- **Lesson:** 10, in spirit.
- **Status:** done (this unit): the plan a job a refresh step posts, at most one waiting (`state/reminders.ts`); `Runner.settled` lets `idle()` wait for jobs other jobs post; architecture.md §3's row. Off, a refresh's plan asks the OS nothing, withdrawing what an earlier run left once a run; Settings and the window coming back read the permission (`shown`; review F1 of c18cad5). Keeping's read in the start, the same class: B-145.

#### R-455 R-324 and Q113, approved by the owner, are neither done nor in the backlog
- **Severity:** debt (Phase 8). Reviewers S-5, C.
- **Evidence:** R-324 (`2026-11-01-architecture-review.md:75-80`) has no Status line; Q118 (`:273`) the owner's yes, "before Phase 6"; Q113 (`:268`): `ruleFromRow` and `ruleValueText` to core, still at `packages/ui/src/logic/editor.ts:56,75`. Both survive only in an old progress (`git show 346ca73:docs/progress.md`). ADR 199 moved the agent to Phase 8; the work stands.
- **Canonical:** two backlog entries for Phase 8's start (R-324 with its ADR first), and R-324's Status line pointing at it.
- **Guard:** lesson 13's gate sees only `review-deferred:` lines; a finding re-planned in prose escaped it. A reviewer item: a review's open findings each end in a Status line.
- **Lesson:** 13.
- **Status:** done (909845d): B-141 and B-142 at Phase 8's start; R-324's Status line in the 2026-11-01 report points at B-141.

#### R-461 `createTaskTx` writes `status: 'done'` itself, beside the one writer of completions
- **Severity:** minor (no wrong result: a task created done can't carry a repeat, `typed-repeat.ts:44`). Reviewer C-5.
- **Evidence:** `packages/core/src/operations/tasks.ts:211-212`; §3's "Complete a task" row says not to; [DATA-58].
- **Canonical:** state the exception: [DATA-58] "a task created done isn't a completion: it records none"; §3's row names `createTaskTx`.
- **Guard:** a signature on a write of `status: 'done'`, allowed in `completions.ts` and `done-copy.ts`, with a reasoned exception in `createTaskTx`. **Lesson:** 7.
- **Status:** done (this unit): [DATA-58] says a task created done isn't a completion (it records none; a repeat set on it is refused); §3's row says so; signature `completion-write` (a `completed_at` given anything but null, outside `completions.ts` and `done-copy.ts`), with the reasoned exception in `createTaskTx`; a test that creating a task done records no completion.

### One canonical way per job

#### R-441 ★ A warm reminder click opens its task behind whatever screen is open
- **Severity:** debt (★: the owner tests reminders from Settings → Notifications). Reviewer A-1; confirmed by probe.
- **Evidence:** `apps/app/src/state/reminders.ts:84-92` `clicked` calls `d.openView`/`d.openTask` and never closes a screen or leaves the editor. [UI-110] names "as choosing it in quick find does": `state/pickers.ts:213-218` `palettePick` closes the screen first (`listFirst`); `state/editor.ts:116-119` `openFromSidebar` calls `leaveEditor` first. Probe `click-screen.test.ts`: after `settings.open`, `trash.open`, `help.shortcuts` or `view.new`, a click leaves the screen as it was, the task selected behind it; over the editor it skips [UI-67]'s "Discard your changes?".
- **Canonical:** one "open from outside the list" action: `leaveEditor`, then `closeScreen` by `listFirst`, then open the view or task. The palette, the reminder click, B-90's path and later ones (the agent, a phone's deep link) use it (D153).
- **Spec/ADR:** [UI-110] states the editor-with-changes case: asked first.
- **Guard:** a store test built from the `Screen` values and the overlays: from each, a click lands on the list with the task selected.
- **Lesson:** 7: `clicked` is a raw `post`, not a command, so no list of entry points named it.
- **Status:** done (this unit): `openFromOutside` in `editor.ts` (leave the editor, close every question, dialog and picker over it with `closeAboveScreen` from `OVERLAYS` (review F2 of c18cad5), close a screen by `listFirst`, open), used by the sidebar, the palette's view and task picks and the click (`'outside'`); tests from each screen, over the editor with changes, and from the catalogue. B-90 (commands over the editor) stays open, now naming `openFromOutside`; a rename or entry left behind, B-144.

#### R-442 ★ A cold-launch click is undone by the restore of kept text
- **Severity:** debt (★: on iOS, a killed app launched by a notification is the common case). Reviewer A-3; confirmed by probe.
- **Evidence:** the click's job is posted during the start, since `listen()` runs in the start's refresh step (`apps/app/src/state/reminders.ts:98-102`; `store.ts:345-353`); `typing.restore()` is posted after `await started` (`store.ts:353`; `state/typing.ts:42-56,67`); its `openView(kept.view)` clears the click's selection (`selection.ts:155-156`). Probe `cold-restore.test.ts`: kept "Buy milk" in the Inbox, a cold click on a timed task ends in the Inbox with `selection: []` and `detailOpen: true`.
- **Canonical:** the start owns the order of what it brings back: the restore is queued before clicks are listened for, so the click wins (D151), the kept text coming back as the entry's draft. No path leaves `detailOpen` true with nothing selected.
- **Steps:** `listen()` from `startUp` after posting the restore; the probe as a store test ([UI-110] × [UI-90]).
- **Guard:** that test; `start-order.test.ts` pins only jobs the start queues itself, so it extends to jobs posted from inside it. **Lesson:** 10.
- **Status:** done (this unit): the start listens for clicks after queueing the restore; the store test of a cold click with kept text (it stands in for extending `start-order.test.ts`). A rename or an entry under a parent left behind by any view change, and `detailOpen` with nothing selected: B-144.

#### R-470 Two ways to report an error outside a job
- **Severity:** minor. Reviewer A-6.
- **Evidence:** `d.post(() => { throw error; }, label)` at `apps/app/src/state/reminders.ts:79,101`, `state/keeping.ts:31` (reported behind every queued job); `showProblem(error, job)` (`store.ts:143`) at `state/editor.ts:89`.
- **Canonical:** `showProblem`. **Guard:** a signature for `post(() => { throw`.
- **Status:** done (this unit): `showProblem` in reminders and keeping; no `post(() => { throw` left in product code (a signature not added: three instances, all gone).

#### R-471 The hold notices "another device changed a held row" by comparing `updated_at`
- **Severity:** minor (suspicion). Reviewer A-8.
- **Evidence:** `apps/app/src/state/series-hold.ts:44,52,57-71`; `updated_at` is Evolu's change stamp (`core/src/tasks-view.ts:314`). §3: tell a change by a counter or an identity. This device's own later edit of a held row also ends the hold, which ADR 204 decision 22 doesn't say.
- **Canonical:** the change tracker's per-row signal, or a reasoned exception (a same-millisecond remote write is the only miss); decision 22 states the own-edit case.
- **Lesson:** 5, lightly.
- **Status:** done (103rd session, D161): `updated_at` kept, a reasoned exception in `series-hold.ts` (no per-row signal exists; its one miss shows at the hold's 2 s end); decision 22 (as built) and [CMD-61] state the own-edit case, with a store test.

### Accretion

#### R-462 A reminder within milliseconds of the plan's `now` makes the plugin throw; kept keys are written only after the loop
- **Severity:** minor. Reviewer M-3; by reading.
- **Evidence:** the planner keeps reminders strictly after `now` (`packages/core/src/reminders.ts:102,165`), read once at the plan's start (`:213`); the scheduler then awaits `held()`, `cancel` and one IPC per item (`apps/app/src/tauri-notifier.ts:30-33`); the plugin throws `pastScheduledTime` for a date ≤ now (macOS `Notification.swift:133-137`, iOS `:134-137`). `keep` runs after the loop (`:34`): sent numbers stay without keys until the next plan. On iOS `show` resolves before `add` finishes, so its errors are lost (`ios/Sources/NotificationPlugin.swift:185-191`).
- **Canonical:** (as built, after review F1 of 5123375) `reminderChanges` hands over nothing new within `SCHEDULE_LEAD_MS` of the plan's now, a held one staying; each key kept before its item is handed over.
- **Guard:** a core test (a new reminder within the lead isn't handed over, a held one stays); a notifier test (the fake throws on item 2, item 1's key is kept).
- **Status:** done (this unit): `SCHEDULE_LEAD_MS` applied by `reminderChanges` to what is newly handed over (review F1 of 5123375: in the planner it withdrew a held reminder in its last seconds); keys kept before the reminders are handed over.

#### R-463 The Mac app's capabilities grant more than it uses
- **Severity:** minor. Reviewer M-4.
- **Evidence:** `apps/app/src-tauri/capabilities/default.json:9` `core:default` (window, webview, menu, tray, path, image, resources, app, event); no JS uses them (the only Tauri imports are `invoke` and the plugin's JS). `notifications.json:18` `allow-remove-listener`, never called (`tauri-notifier.ts:42`).
- **Canonical:** drop both; R-439 adds `allow-cancel-all`.
- **Guard:** a test that the granted `notifications:allow-*` match the plugin functions `tauri-notifier.ts` imports, both ways, on every platform built (R-443).
- **Status:** half done (this unit): `allow-remove-listener` dropped, `allow-cancel-all` granted, `tests/integration/tauri-permissions.test.ts` derives the list from the plugin's JS. `core:default`: B-143, at a build of the app at a low load.

#### R-464 Nothing keeps the plugin's Rust and JS halves in step; the plugin needs a newer Rust than the app declares
- **Severity:** minor. Reviewer M-5.
- **Evidence:** `apps/app/src-tauri/Cargo.toml:27` and `apps/app/package.json:17` match today (`0.5.0-rc.16`), unchecked, for an rc whose IPC shapes have changed. `Cargo.toml:9` `rust-version = "1.90"`; the plugin declares 1.93. No `rust-toolchain.toml` (Node is pinned).
- **Canonical:** a catalogue test pairing each `tauri-plugin-*` with its JS package (and `tauri` with `@tauri-apps/api` major.minor); `rust-version` at the highest a dependency declares.
- **Status:** done (103rd session): `tests/integration/tauri-versions.test.ts` pairs each `tauri-plugin-*` crate with its JS package at the same version (`PLUGIN_JS`, a new plugin must join it) and `tauri` with `@tauri-apps/api` by major.minor; `rust-version` 1.93, the highest a dependency declares, its comment saying how a bump re-reads it (judgement: the registry's sources aren't on every machine, so no test reads them).

#### R-466 Two meanings of "held" in one list component
- **Severity:** minor. Reviewer U-5.
- **Evidence:** `packages/ui/src/components/TaskList.vue:154` `press.held` is ADR 191's row under a finger (`logic/row-press.ts:72,133,194`); `TaskList.vue:48-49,392-393,436`, `TaskRow.vue:51,130`, `Checkbox.vue:20` and the app's `state/held.ts` are [CMD-61]'s series hold.
- **Canonical:** "held" for [CMD-61]; ADR 191's becomes "lifted", `row-press.ts`'s own word. A rename with the type checker (lesson 12).
- **Status:** done (this unit): ADR 191's row under a finger is `underFinger` (`row-press.ts`'s `rowUnderFinger`), not `lifted`, which already names the raised row there (D160); "held" is [CMD-61]'s alone in `TaskList.vue`; renamed with the type checker.

#### R-468 The entry row decides in a component what a repeat's plan reads
- **Severity:** minor. Reviewer U-8.
- **Evidence:** `packages/ui/src/components/EntryField.vue:157-172` `repeatAsk` keys the re-ask on every parsed value but `tags` and `props`, with a latest-answer counter; about 15 untested lines of async ordering; which inputs the plan reads is core's (`typed-tasks.ts`, `typed-repeat.ts`).
- **Canonical:** core exports `repeatPlanInputs(values, clear)`; a ui `logic/` helper holds the counter, unit-tested. With B-138 (same lines).
- **Guard:** a core test, from `QuickValues`' keys, that the inputs cover every field the plan reads. **Lesson:** 3.
- **Status:** done (103rd session): core's `repeatPlanInputs` (`typed-tasks.ts`, beside the previews it feeds) says what the plan reads, from `PLAN_READS`, a record over every key of `QuickValues` (a new key won't compile until placed); ui's `latestAnswer` (`logic/latest-answer.ts`) holds the counter; both unit-tested, `EntryField.vue` wires them. B-138, in its own commit: one `entryAt` the entry row's Enter runs and its summary line plans for, through core's `newTaskInputAt`, which the three commands use too (below a task, its parent as stored now), with a store test per place.

#### R-475 A comment says the phone's toast stays 3 s; it is 2
- **Severity:** minor. Reviewer U-6.
- **Evidence:** `packages/ui/src/logic/toast.ts:17`; `timing.ts:80` `TOAST_PHONE_MS = 2_000` (ADR 192); [UI-72].
- **Canonical:** name the constant, not the number.
- **Status:** done (this unit): the comment names `TOAST_PHONE_MS` and `TOAST_MS`, not a number.

### Spec, ADR and code agreement

#### R-447 ★ What blocks Phase 6's exit
- **Severity:** debt (the exit). Reviewer S-2; confirmed by `spec-check.ts --phase-exit --no-diff`.
- **Evidence:** 3 errors: [DATA-19] (`docs/spec/data-model.md:204`) has no test; [UI-109] (`ui.md:172`) neither test nor manual mark; the review gate (this report clears it). `docs/phases.md` has no exit line for Phase 6; unit 10's checks by hand live only in `progress.md`. [DATA-19] went unflagged because `scripts/spec-check.ts:43` dates the phase from the last commit to `status.json`, today: while it said 5, Phase 6's IDs counted as "later" (kept as designed: strictness follows `status.json`, said in `phases.md`).
- **Canonical:** Phase 6's exit written into `phases.md` from ADR 200's unit 10; [DATA-19]'s test in `recurring.test.ts` (after `setRepeat` and after a completion, one live row carries the series, none holds a later occurrence); [UI-109] `(manual: …)` with the owner's check.
- **Guard:** spec:check already.
- **Status:** done (this unit): [DATA-19]'s test (`recurring.test.ts`), [UI-109] manual, Phase 6's exit in `phases.md` (with the strictness note); `phase:exit`'s spec check finds nothing left. The owner's checks, the week, the full run and `perf:sweep` remain, as the exit line says.

#### R-454 [EXP-11] says an import accepts what ADR 200 decision 33 and the code refuse
- **Severity:** debt. Reviewer S-4.
- **Evidence:** `docs/spec/data-model.md:181` lists "a repeat that can't be read" and "a count of repeats that isn't an integer of 0 or more" among what an import takes (affbc2e4); decision 33 refuses both, as does the code (`packages/core/src/operations/import-checks.ts:59`, tested at `import-checks.test.ts:61-62`). Decision 33's "`repeat_of` naming no task in the file is accepted" is in no spec ID.
- **Canonical:** both clauses to the "refuses" list; the `repeat_of` sentence added. Docs only.
- **Guard:** a reviewer item (no check can read a verb). **Lesson:** 12.
- **Status:** done (this unit): [EXP-11] reworded to what decision 33 and the code do.

#### R-457 [UI-108]'s re-plan on waking and on a clock change isn't built; the permission is re-read on focus only
- **Severity:** minor (partly a suspicion). Reviewers S-6, U-1, A-4, M-6.
- **Evidence:** [UI-108] (`docs/spec/ui.md:171`) and decision 46 promise a re-plan on waking and when the clock changes; the app plans on a refresh (`apps/app/src/state/reminders.ts:104-107`) and a window focus (`App.vue:159,178`). The day tick compares only day and zone, and only while shown (`ui/src/logic/timing.ts:159-168`, `whileShown`): a clock change within a day, or a wake the same day, doesn't re-plan; a Mac app hidden for days doesn't roll its 7-day horizon. iOS returns from Settings as a page shown (`page-life.ts:41` `onShown`), not reliably a focus. `reminders.test.ts` has no case for a new day, a zone change or waking.
- **Canonical:** with R-453's one ticker: a tick that finds the wall clock moved by more than a minute from its expectation (a wake, a clock change), or a new day, posts a plan (D156); the permission re-read on `onShown` as well as focus. A Mac app hidden but running ticks while hidden for this check only.
- **Guard:** a store test per trigger.
- **Status:** done (this unit, D156): a jump of the clock (more than `CLOCK_JUMP_MS` between turns: a wake, the clock set, a page shown after a while) refreshes, and the refresh plans; the permission re-read on a page shown as well as a focus. Not built: ticking while the Mac app's page is hidden; D156 amended with why and its cost, [UI-108] says so (review F2 of 759dd94).

#### R-458 A repeat whose interval reaches past ten years is accepted, then ends at its first completion
- **Severity:** minor. Reviewer C-2; confirmed by probe.
- **Evidence:** the rule set accepts an interval to 999 (`packages/core/src/repeat-rule.ts:27,112`); `nextOccurrence` finds nothing past ten years (`repeat-engine.ts:61-76`, [DATA-54]); `repeatPlan` checks only a first occurrence (`repeat-plan.ts:140-142`), so ADR 204 decision 5's "no date in the next ten years" never fires for the second; `repeatWarnings` says nothing. Probe `horizon.ts`: "every 11 years", "every 600 weeks on fri", "every 999 months on the 1st", "every 3 years on 29 feb" are all accepted and end at their first completion.
- **Canonical:** `repeatPlan` refuses a repeat with no end whose second occurrence is past the horizon, as it refuses one with no first date (D152).
- **Spec:** a sentence in [DATA-53].
- **Guard:** a property test over the closed rule set: every accepted rule with no end has a second occurrence.
- **Status:** done (this unit): `repeatPlan` refuses a repeat with no end whose second occurrence is past the horizon ("“every 11 years” has no date in the ten years after its first."), D152; [DATA-53] says so; the property test over the closed rule set (every accepted repeat with no end has a second occurrence) and the probe's phrases in `repeat-plan.test.ts`.

#### R-459 `tasks_v` reads timestamps raw: one stored as a number makes the compiled SQL and the evaluator disagree; [FILT-22] widened it
- **Severity:** minor (only sync or an import stores one; the drop planner runs the evaluator in production). Reviewer C-3; confirmed by probe.
- **Evidence:** `packages/core/src/tasks-view.ts:310,313` project `completed_at`, `created_at`, `updated_at`, `deleted_at` raw, where every date and instant goes through `storedDate`/`storedInstantSql`; the compiler takes any non-NULL (`filter/src/compile.ts:150,160-164`), the evaluator only strings (`evaluate.ts:89,98`); `taskFieldProblem` checks no timestamp (`tasks.ts:47-58`); the evaluator in production: `drop-rules.ts:68,117`, `invert.ts:45,49`. Probe `now-types.ts`: `completed_at` as 12345 matches `completed < now`, `<= now-1m`, `< today` in SQL and none in the evaluator. Suspicion: whether Evolu keeps a synced number in a text column.
- **Canonical:** `tasks_v` reads a timestamp only when it is text (`completed_at` and `deleted_at` through `isInstantSql`); the evaluator unchanged.
- **Spec:** a sentence in [DATA-43]. **Guard:** a `stored-readers.test.ts` entry for the timestamps, derived from `SCHEMA` (B-20's class).
- **Lesson:** 6: its guard is keyed on write checks, and timestamps have none.
- **Status:** done (this unit): `tasks_v` reads `completed_at` and `deleted_at` only when they hold an instant (`isInstantSql`; `TASK_TIMESTAMPS`), so a number (Evolu keeps one as `12345.0`) reads as not set; [DATA-43] says so; `timestamps-read.test.ts`, on both adapters, holds the compiled filter and the evaluator to one answer for `completed < now`, `<= now-1m`, `< today` (failing with the view's raw read). `created_at` left as stored: a stamped field every reader reads as text ('' otherwise), which the canonical left out. The guard is that test over `TASK_TIMESTAMPS` rather than a `stored-readers.test.ts` entry (timestamps have no write check to key one on).

#### R-465 A date property's fixed time shows no zone line in the pane
- **Severity:** minor. Reviewer U-4.
- **Evidence:** built-in dates go through `packages/ui/src/logic/format.ts` `paneDate()` with `elsewhere` ("16:00 in London", D108), drawn by `DateFieldRow.vue:39`; a date property goes through `propertyDateText` (`format.ts:38-41`), which drops the `elsewhere` `core/shown-date.ts:47-50` returns (`apps/app/src/state/panes.ts:89`). [PROP-27]: "fixed like a deadline's"; [UI-98] gives the zone line to "the panes' date rows".
- **Canonical:** the pane's row of a date property takes a `PaneDate` and draws the zone line (D149); the chip keeps one line. With B-127/B-128.
- **Guard:** a `paneDate` test over a property's date group. **Lesson:** 1 (D108 applied to built-in dates only).
- **Status:** done (103rd session): ui's `propertyPaneValue` gives both panes a date property's text and its zone line (one `elsewhereText` with `paneDate`); `PropertyEditor.vue` draws it under the value as `DateFieldRow` does; [PROP-27] says so; tested in `format.test.ts`. B-127 and B-128 stay their own unit (the date group code).

#### R-467 The repeat builder focuses its phrase line, so on the phone the keyboard likely covers its controls
- **Severity:** minor ★ (suspicion; the owner's iPhone). Reviewer U-7.
- **Evidence:** `packages/ui/src/components/RepeatBuilder.vue:65` doesn't choose its `open-auto-focus`, so the phrase input (`:68`) takes it inside a tap's gesture; sheets where nothing need be typed choose their own (`TextSizePanel.vue:54`, `AddDeviceDialog.vue:61`, `SyncDialog.vue:139`, `QuickAddSheet.vue:29`). Playwright's WebKit has no on-screen keyboard (`tests/e2e/repeat.spec.ts:79`).
- **Canonical:** under a finger, focus the form; with keys, the phrase line (D150).
- **Guard:** the phone test asserts `activeElement` isn't a text field.
- **Status:** done (103rd session): under a finger (`state.finger`) the builder's dialog takes the focus (`startFocus`), with keys the phrase line; [UI-102] says so; the phone test asserts the dialog is focused, the keyboard test the line.

### Tests as a mirror of the architecture

#### R-448 ★ Every replica in the sync harness shares one clock: no two-device test puts devices on different days or in different zones
- **Severity:** debt (★: Phase 6's exit check "a fixed time set in another zone" could be a test). Reviewer T-3.
- **Evidence:** `tests/sync/harness.ts:51,69`: one `testClock()` for all devices. Decision 28 bullet 1 (both complete the same occurrence on different days) is tested on one frozen day (`recurring.test.ts:21`); decision 2's kept zone only on a single core (`date-group.test.ts:63`); `date-groups.test.ts:86-96` fakes the other zone's device with a hand-written row.
- **Canonical:** `replicas(names, { clocks?: Record<name, Clock> })`; tests: one occurrence completed on two days; a device in another zone editing a fixed time's date, and setting a time; a floating anchor completed across a day boundary between zones (E-11).
- **Guard:** the tests; a reviewer item: a two-device claim that depends on a device's day or zone has a test with two clocks.
- **Lesson:** 11 (rule 10's coverage counts operations, not device differences).
- **Status:** done (this unit): `replicas`/`twoReplicas` take a clock per device; `tests/sync/two-clocks.test.ts`: decision 28's first bullet on different days (one copy; the later device's dates and count, the day passed over counted), and decision 2 across Berlin and Kolkata (a date moved keeps the time's zone; a time set takes its device's). E-11 (a floating anchor across a day boundary between zones) not added: the floating do date is the device's own day by design ([DATA-48]); no reviewer item added (rule 11).

#### R-449 ★ The chaos tests leave out most of Phase 6's write paths
- **Severity:** debt (★: decision 28's hardest outcomes never raced at random offline). Reviewer T-4.
- **Evidence:** `tests/chaos/recurring.test.ts:35-42` covers completing a series or subtask, reopening a subtask, skipping, renaming, moving the anchor; its header: "Nothing here deletes or undoes". `stepCopying` (`:23-31`) calls `inTx` directly beside `kit.ts`'s `step` (through `undoable`). `tests/chaos/replicas.test.ts:23-81` has no repeats, drops or times (its date edit writes `do_date` only).
- **Canonical:** the recurring chaos test adds undo (through `step`), `setRepeat`, `removeRepeat`, deleting and restoring a copy, `moveToView` onto a view that completes, `do_time`/`due_time` edits; invariants: each series one live task; each live copy's id matches its columns (`doneCopyId`); every live copy done; no two live rows share (`repeat_of`, `repeat_date`, `copy_of`); a second repair writes nothing. The main chaos test's date edit adds times, so `repairInstants` runs under chaos.
- **Guard:** the "each kind of edit ran" tally extended to the recurring chaos test. **Lesson:** 11.
- **Status:** done (this unit): the recurring chaos test's steps go through `step` (its label reads the copies written), and it adds undo, *Set repeat* by phrase, *Remove repeat*, a drop onto a view that completes and tags, the anchor's time and the due group, and deleting and restoring copies, its three devices in Berlin, Kolkata and New York; the invariants as written (each series live, only the series repeat, every live copy one a step wrote, done, under its own id, no two sharing their columns; a second repair writes nothing); the tally moved to `kit.ts`, shared by both chaos tests. The main chaos test's date edit sets and clears times. Note F1 of 4f6109d: `two-clocks.test.ts` completes a fixed time set in Berlin on a phone in Kolkata, already the next day there.

#### R-450 A rule race is driven by a raw row write; the real `setRepeat` keeps the setter's dates, not the completion's as [DATA-59] says
- **Severity:** debt. Reviewer T-5; confirmed by probe.
- **Evidence:** `tests/sync/recurring-races.test.ts:49-69` sets the rule with `repeatStored` (`testing.ts:250`), which can't move a date; the real `setRepeat` writes the dates it moves (`packages/core/src/repeat-plan.ts:156-159`). [DATA-59] (`data-model.md:199`): "keeps the new rule with the completion's dates", and in the same entry "a repeat set that moves a date against an edit of that date elsewhere, the later group wins whole": for a rule that moves the anchor, the two disagree. Probe `race.test.ts`: daily on Sun 27 Sep; the Mac completes (to Mon 28); the phone sets "every wed" → both end on `2026-09-30`, `BYDAY=WE`, count 0, one copy. Also `recurring.test.ts:89-96` never asserts the copy keeps the old title; `recurring-races.test.ts:39-47` asserts the series, not the single copy.
- **Canonical:** rule races driven through `setRepeat` by phrase (as `set-repeat.test.ts`); `repeatStored` kept for "as another device or an older build stored it"; [DATA-59] and decision 28 bullet 4 worded as the code does (Q121); the missing copy assertions.
- **Guard:** a reviewer item: a two-replica test of an operation drives that operation. **Lesson:** 9.
- **Status:** done (this unit): [DATA-59] and decision 28 bullet 4 say the later group wins whole (Q121); the rule races in `recurring-races.test.ts` set the rule by phrase through `setRepeat` (a rule that moves no date, one that moves it set later, and set earlier; the undo race's rule too), `repeatStored` kept for rows as another device or build stored them; the copy assertions added (the title race's copy keeps the old title; the anchor move's one copy). The reviewer item not added (rule 11: the reviewer already checks a test drives what it claims, lesson 9).

#### R-451 Done copies are built by hand in five shapes in the tests, none the writer's
- **Severity:** debt. Reviewer T-6.
- **Evidence:** `packages/core/src/operations/tasks.test.ts:552` (a query-count guard over "copies" with no `completed_at`, no `copy_of`, ordinary ids, one shared `repeat_date`); `commands/repeat-commands.test.ts:191`; `repeat-shown.test.ts:63,66` (`repeat_of: 'series'`, naming no task); `tests/e2e/support/perf.ts:139-147` `doneOccurrence` (raw `storage.mutate`, around `syncedChange`; `status: 'done'` without `completed_at`, against §4 rule 6). The real shape: `done-copy.ts:85-90`, `doneCopyId`.
- **Canonical:** one `doneCopyStored(t, series, date, o?)` in `testing.ts`, writing through `writtenElsewhere` the row `writeDoneCopiesTx` would; deliberate malformed copies say so; `doneOccurrence` completes through a command or writes through `syncedChange`.
- **Guard:** a signature: `repeat_of:` in test files outside `testing.ts`, `done-copy.test.ts`, `stored-readers.test.ts`, `import-checks.test.ts` needs a reasoned exception. **Lesson:** 9.
- **Status:** done (this unit): `doneCopyStored(t, series, date, o)` in `testing.ts` stores `copyRow`'s row (the series' or subtask's own columns, its id from its columns, done with its completion time, no repeat; tested against the real writer's copy of the same series); `repeat-commands.test.ts` and `repeat-shown.test.ts` use it (the latter with a real series, its subtask's copy under its copy, and the copy reopened); `tasks.test.ts`'s query count keeps its malformed copies with a reasoned exception; `perf.ts`'s `doneOccurrence` writes the completion time with the status (§4 rule 6), its ordinary id said to be on purpose; it keeps a raw write rather than `syncedChange`, which finds its row by title, and the large list's titles repeat. Signature `done-copy-by-hand` (a `writtenElsewhere`, `storedAs`, `mutate` or `upsert` naming `repeat_of:`; its blind spot named).

#### R-472 `fixedClock(day, zone)` can give a `now` on another local day than `today`; six tests build clocks by hand
- **Severity:** minor. Reviewer T-7; confirmed by probe.
- **Evidence:** `packages/core/src/testing.ts:33-34` (`now` is 09:00 UTC); probe `clock.test.ts`: Honolulu and Pago Pago give `today` 27 Sep and `now` on the 26th locally. By hand: `apps/app/src/state/panes.test.ts:113`, `minute.test.ts:17`, `store.test.ts:90`, `sync.test.ts:98`, `packages/core/src/repeat-builder.test.ts:102`, `date-group.test.ts:13`.
- **Canonical:** `fixedClock` sets `now` to 09:00 in its own zone (`zonedInstant`); any other moment uses `deviceClock`.
- **Guard:** a test that `today()` is `localIsoDate(now(), zone)` for every zone the tests use.
- **Status:** done (this unit): `fixedClock(day, zone)`'s now is 09:00 in its own zone; a moving now is `zonedClock(zone, () => now)`, its today following it: the six hand-built clocks and three more (`store.test.ts`'s minute, `reminders.test.ts`'s jump, `second-start.test.ts`'s new day) use one or the other, the day-change tests moving now rather than today alone; `clockOn` builds on `fixedClock`. Guard: `testing.test.ts` checks `today()` is `localIsoDate(now(), zone)` in every zone `Intl` knows.

#### R-473 Signature `date-group-write` sees only literal keys; the group's own writer uses computed ones
- **Severity:** minor. Reviewer T-8.
- **Evidence:** `scripts/arch/signatures.ts:280` hard-codes `(due|deadline)_(zone|at):`; `packages/core/src/date-group.ts:23-24` writes `out[g.zone]`, `out[g.at]`; `sort-values.ts:47` builds `[g.at]`; the tests are all literal forms (`signatures.test.ts:29,154-158`).
- **Canonical:** names from `DATE_GROUPS`; computed `.zone`/`.at` keys outside `date-group.ts` caught too. R-376's runtime refusal stays the main guard. **Lesson:** 8.
- **Status:** done (103rd session): `date-group-write` (now in `date-signatures.ts`) takes its column names from `DATE_GROUPS` and catches a computed key written, from a group or a local holding its column, on a literal's own line too (`out[g.zone] = …`, `out[at] = …`, `{ [g.at]: … }`, review F1, F2 of aedfc8f); its tests name what it catches and lets through (reads, comparisons, ternaries, types); `sort-values.ts`'s two rows rebuilt for `shownDate` and `inherited-under.ts`'s values passed down are reasoned exceptions.

#### R-474 The three-zone run is a hand-written list of four files, none of Phase 6's
- **Severity:** minor. Reviewer T-9.
- **Evidence:** `vitest.config.ts:13` lists `compile.test`, `clock.test`, `dates.test`, `format.test`; about 20 Phase 6 zone test files are outside it (they pass in three zones today, T's probe).
- **Canonical:** the list derived (every core and filter test file, or those importing the clock, date groups, reminders, repeats, filter's dates or `now`), its cost measured first.
- **Lesson:** 8; rule 4.
- **Status:** done (103rd session, D162): derived by `READS_TIME` (38 files: about 24 CPU-seconds per zone, measured beside the whole of core and filter's 88), guarded by `tests/integration/three-zones.test.ts`; all pass in the three zones.

### Tooling

#### R-445 ★ `verify:fast` runs no end-to-end test in 98% of runs, and the escape count treats such a run as having chosen every test
- **Severity:** structural (★: the escape figure `test:report` prints means nothing for most commits; Phase 6's 59 new end-to-end tests ran only in full runs). Reviewer T-1; from `~/.cache/cinnabar/test-impact/runs.jsonl`.
- **Evidence:** fast runs by mode since 2026-11-01: all 959, some 2, none 6, docs 48 (2026-10-01 to 10-20: 738, 25, 63, 83); `ranPhone` in 3 of about 1,960 since 2026-10-20. Commonest reasons: "more than 50% chosen" (469), a file shared by every test changed (`package.json` 118, `tokens.css` 100, `infra/relay/package-lock.json` 57, `app.css` 46, `seed/build.ts` 46). `scripts/test-impact/choose.ts:363`: mode `all` sets `{ e2e: false, visual: false }`. `scripts/test-impact/analysis.ts:43`: `chose = fast.mode === 'all' || …`, so a full-run failure after an `all` run is never an escape. `docs/process.md` step 6 says verify:fast runs "the end-to-end tests the change affects in Chromium and every `@phone` test"; its checks table leaves out `gen:check`. The coverage map is 36 commits old; recording it costs about 40% of Chromium's time in a full run every 10 commits, for 3 subset choices in three weeks.
- **Canonical:** one honest statement of where end-to-end tests run: either (a) the chooser retired, per-commit checks being types, lint, signatures and unit tests, end-to-end, phone and snapshot tests in the full run that ADR 202 already requires before a deploy; or (b) a chooser that chooses (fewer shared files, no 50% cut, its cost measured). Either way `checkEscapes` stops counting `all` as chosen (Q122).
- **Spec/ADR:** a process change: the owner's yes (rule 11); `process.md` steps 6 and 8 and its table.
- **Guard:** an `analysis.test.ts` case (an `all` run then a failing full run reads as not run); `test:report` prints the share of fast runs that ran end-to-end tests.
- **Lessons:** 15 and 11: the report showed "choices: all 2293" for weeks; nothing compared it with `process.md`.
- **Status:** done (this unit, ADR 205, Q122 (a)): `verify:fast` runs the checks and the unit tests only (`fastPlan`); the chooser, the coverage map and its recording retired (D157), ADR 103's strict comparison moved to the full run (D159); no escapes: a full run reports a commit no `verify:fast` tested, flaky and slower tests; `test:report` prints the fast runs by kind and says no end-to-end test runs there; `process.md` steps 6 and 8, the report line and CLAUDE.md reworded. The guard asked (an `all` run then a failing full run reads as not run) is moot with no choice; B-45 closed.

#### R-446 ★ ADR 202's full run before a deploy has no guard, `process.md` says otherwise, and unit 9 shipped with no end-to-end test run on it
- **Severity:** debt (★). Reviewers T-2, S-3.
- **Evidence:** ADR 202 decision 1 (`docs/adr/202-phase-6-delivered-unit-by-unit.md:13`) and `docs/runbooks.md:24`: a unit deploys once reviewed and a full run passed on its last commit. `docs/process.md` step 8: a deploy waits for a full run "only when the change touches the service worker or the policy". The deploy log: unit 9 from 7b518e1 "before its full run" (the owner's choice under load), the smoke test's fixes on top; with R-445, no end-to-end test had run on the click, the cold launch, or [UI-107]. `scripts/deploy-web.ts` and `scripts/lib/deploy-web.ts` read no run record. ADR 202 wasn't amended.
- **Canonical:** ADR 202 stands: the deploy refuses a commit unless it, or the last commit before it that changed more than docs, has a passing full run; an explicit `--without-full-run "<reason>"` records the owner's choice (Q123). `process.md` reworded to the ADR. Unit 9's full run is next in any case.
- **Guard:** a pure function over the run records in `scripts/lib/deploy-web.ts`, tested (a pass, a fail, none, a docs-only commit after a pass); the deploy's input takes its `FullRunPassed` or the override.
- **Lesson:** rule 4: the rule lived in an ADR and a runbook, and `process.md` drifted.
- **Status:** done (this unit, ADR 205, Q123): `npm run deploy:web` refuses a commit without a passing full run on it, or on the last commit before it that changed more than docs (`deployGate`, the full run's own `fullRunPlanFor`), unless `--without-full-run "<reason>"`, kept in the deployment's message (D158); `wranglerArgs` takes the gate; [SYNC-14], `process.md` step 8 and the runbook reworded to ADR 202.

### Records

#### R-476 Records out of step
- **Severity:** minor. Reviewers S-8, S-9, T, M, C.
- **Evidence and change:**
  - "No Xcode": OQ-06 (`docs/open-questions.md:44`), OQ-07 (`:50`), ADR 016 (line 20), `phases.md:75`'s first Phase 7 question, `build.rs:1-2,7` (B-139; add its `expect` text), [UI-38]; `progress.md` says an ADR records Xcode, none does. Phase 7's first ADR records it and supersedes them.
  - B-134 duplicates B-115 (merge the measured case); B-102's "Left:" clause is stale (#777 was posted 2026-11-04); B-41 and B-137 are one class (merge); B-45's premise holds in 0.2% of fast runs (moot under Q122's (a)); B-20 has grown (`repeat_of`, `repeat_date`, `copy_of`, the timestamps: R-459).
  - ADR 200's spec list (line 180) names "[DATA-62] older builds", never created (its content is in [DATA-59] and `infra/web/README.md`): amend the list.
  - OQ-27 (`open-questions.md:221`), "the owner's check on the iPad is due" since 2026-10-31: confirm or close.
- **Status:** done (this unit) and OQ-27, closed 2026-11-14 (18f8648, the owner's check on the iPad): OQ-06, OQ-07 and `phases.md` say Xcode is installed; B-134 merged into B-115, B-137 into B-41; B-102's stale clause; ADR 200's spec list; B-20 left as it is (R-459 names its growth); B-139 already says `build.rs`.

## Readiness for Phase 7 (a native iOS and iPadOS build)

Beyond R-443 and R-444, what an iOS target needs in the shell (reviewer M-6), the input to Phase 7's first ADR:
1. **Rust:** the plugin and `keyring` (apple-native supports iOS, the data-protection keychain) from `cfg(target_os = "macos")` to `cfg(any(macos, ios))`; `lib.rs`'s registrations likewise. The mobile entry point and `staticlib` are already right.
2. **`open_notification_settings`** spawns `open` (`lib.rs:32-36`), forbidden on iOS: `UIApplication.openNotificationSettingsURLString` in a few lines of Swift, or `tauri-plugin-opener` (Q126).
3. **Capabilities:** `"iOS"` in `notifications.json`'s platforms; its `$schema` is the desktop one.
4. **`build.rs`** is guarded to macOS (`:22`); iOS skips it, rightly (Xcode builds the Swift package).
5. **`tauri-config.ts`** emits one macOS-shaped file (`targets ['app','dmg']`, `macOS.minimumSystemVersion`, a window of at least 900×600, no iOS icons, no `bundle.iOS`): it emits `tauri.conf.json` plus `tauri.macos.conf.json` and `tauri.ios.conf.json`, all under `gen:check`; iOS's minimum at least 15 (the plugin's floor). **`version: '0.1.0'` is fixed** (`:13`) and TestFlight refuses a repeated build number: it comes from the build facts (ADR 150) or a counter. The team id from the environment, never a file (Q130).
6. **`gen/apple`:** `tauri ios init` writes an Xcode project there; `.gitignore` covers only `gen/schemas`. Committed or not, without the team id: a decision.
7. **The plugin on iOS:** permission fits the app's three states (provisional and ephemeral read as granted); R-439's flaw is worse there; 60 planned fits the 64, but for R-439's leftovers; `add` errors lost (R-462). A cold-launch click is held until the listener is active, but the delegate must be set before `didFinishLaunching` returns while the plugin is created in Tauri's setup: a suspicion to prove with a killed app. `hasClickedListener` stays true across a webview reload (a join reloads), losing a click in that gap (minor; the Mac too).
8. **The Keychain on iOS:** `keyring` stores a generic password in the default access group, not synchronizable: fine. Items survive deleting the app, so a reinstall reopens the old account on an empty database (ADR 140 decision 4, B-22): a decision (Q126).
9. **Storage and lifetime:** OPFS under `tauri://localhost` in the app's container; whether it survives a kill, a reboot, an update and storage pressure on iOS is unproven (B-64: the WebKit e2e runs in memory), and Tauri builds get no keeping ask (Q127). The SharedWorker removal applies to iOS rightly.
10. **Distribution:** `ITSAppUsesNonExemptEncryption` (Q131), the bundle id (Q130), `NSCameraUsageDescription` if the scanner comes (Q126).
11. **Tooling:** no automated test runs the Tauri shell; Tauri-only code is tested with mocks; the `phone` project is desktop WebKit at an iPhone's size. A manual iOS smoke checklist in `docs/runbooks.md` (tauri-driver can't drive iOS).
12. **Lifetime of reminders:** the plan runs only while the app runs; a phone not opened for 7 days reminds nothing after day 7, and other devices' changes don't reach its pending reminders until it opens (Q129).

## `infra/`

The relay and web docs name no machine, address or account of the owner's. Phase 6's changes there (Evolu 8.27.1 and nodejs 4.6.0, `deploy:relay` for B-105, decision 34's deploy rule in `infra/web/README.md`) match their ADRs.

## The backlog

Checked against the code: every entry the reviewers checked is open as written (B-20, B-34, B-35, B-56, B-60, B-66, B-69, B-72, B-73, B-75, B-80, B-90, B-126–B-130, B-134, B-136, B-138–B-140), none closed without its commit. The records to change are in R-476; the two missing entries in R-455. B-90 is R-441's class and goes through its action.

## Answered under the owner's delegation

These don't change an accepted decision; each is in `docs/reviews/2026-10-20-delegated-decisions.md`:
- **D148** (R-456): notifications kept on while the OS has no answer for the app read as off; a tap on the switch asks again.
- **D149** (R-465): a date property's fixed time set in another zone shows the zone line in the pane, as a deadline's does.
- **D150** (R-467): under a finger the repeat builder opens with the form focused, the keyboard down; with keys, the phrase line.
- **D151** (R-442): a reminder clicked at a cold launch wins over the kept text; the text comes back as the entry's draft.
- **D152** (R-458): a repeat with no end whose second date is past the ten-year horizon is refused.
- **D153** (R-441): a reminder's click opens through the palette's path: leaving the editor (asking about changes), closing a screen, then the task.
- **D154** (R-444): until Phase 7 decides the words, the notification sentences keep naming macOS, with the display name from `APP_DISPLAY_NAME`, and the button shows its command's title.
- **D155** (R-439): each process's first plan cancels every pending reminder of this app, then schedules.
- **D156** (R-457, R-453): one ticker re-plans on a wake, a clock change or a new day, and checks while the Mac app is hidden; the permission is re-read on a page shown.

## Open questions

All twelve answered by the owner on 2026-11-13, in conversation, as recommended (Q125 as reworded there). The Phase 7 answers (Q125–Q132) go into Phase 7's first ADR; Q121 into R-450, Q122 into R-445, Q123 into R-446; Q124: the issue filed upstream.

- **Q121** (answered by the owner, 2026-11-13, in conversation: as recommended) (R-450) A device completes a repeating task; another then sets a rule that moves its date. The code keeps the setter's dates (the later write wins whole, as everywhere else); [DATA-59] and ADR 200 decision 28 bullet 4 say the completion's dates. Recommended: keep the code, reword both.
- **Q122** (answered by the owner, 2026-11-13, in conversation: as recommended) (R-445) The end-to-end chooser in `verify:fast`: (a) retire it, end-to-end, phone and snapshot tests running in the full run before each deploy; or (b) rework it and measure its cost. Recommended: (a); the escape accounting fixed either way.
- **Q123** (answered by the owner, 2026-11-13, in conversation: as recommended) (R-446) Should the deploy refuse a commit with no passing full run, unless you override it explicitly with a reason? Recommended: yes; `process.md` step 8 reworded to ADR 202.
- **Q124** (answered by the owner, 2026-11-13, in conversation: as recommended) (R-439) May I file an issue on the notification plugin's repository (its `pending()` reads an in-memory map, so it lists nothing after a relaunch)? It is public and names the app. Recommended: yes; the first-plan cancel goes in either way.
- **Q125** (answered by the owner, 2026-11-13, in conversation: as recommended) (Phase 7) Which iOS target is first-class once the native app ships? The native app and the installed PWA can both be on one phone: two apps, each its own storage (the PWA under the web origin, the native app under `tauri://localhost`), each a device of the account syncing through the relay, as a Safari tab and the installed PWA are today (Q97). The question is what is supported. Recommended: the native app is the supported way on iPhone and iPad for the owner and those invited by TestFlight; the web app stays fully supported in browsers, and the installed PWA on iOS keeps a floor rather than being dropped: no new iOS-only PWA features, the existing ones (the update banner and service worker, the storage ask, the share sheet, the scanner) kept working, and a short PWA smoke check on the iPhone before each phase's exit instead of per change. Why the floor: for anyone else running Cinnabar (open source), the PWA is the only way onto an iPhone without a Mac, Xcode and a $99 account of their own (TestFlight reaches only those invited, its builds expire after 90 days). An App Store listing later would let the floor go. Amend ADR 016 in Phase 7's first ADR. **When** (the owner, 2026-11-13, in conversation): the installed PWA on iOS stays first-class, with its full phone checks, until the native app has proved itself: Phase 7's exit passed (the native app the owner's daily app on iPhone and iPad for a rolling week without data loss, through the hand checks Phase 5 asked of the PWA). Only then does the floor apply. Whether to list the app on the App Store, paid or free (the owner, 2026-11-13: to recover the developer account's cost), is decided after Phase 7 with the relay for buyers; a paid native app with a free PWA would make the PWA first-class again.
- **Q126** (answered by the owner, 2026-11-13, in conversation: as recommended) (R-443, Phase 7) What the phone app gets from the shell: (i) the phrase in the iOS Keychain (it survives deleting the app, so a reinstall reopens the account) or the webview's `localStorage`; (ii) Join's camera scanner; (iii) the notification settings link by a few lines of Swift or by `tauri-plugin-opener`. Recommended: the Keychain, with "survives a reinstall" written down; the scanner on iOS (off on the Mac); Swift.
- **Q127** (answered by the owner, 2026-11-13, in conversation: as recommended) (Phase 7) A storage spike as Phase 7's unit 0: does Evolu's OPFS work in WKWebView under `tauri://` on iOS, and survive a force-quit, an update, a week away and storage pressure? Recommended: yes, as ADR 014/016's gate G3 did.
- **Q128** (answered by the owner, 2026-11-13, in conversation: as recommended) (R-444, Phase 7) The notification words: name the OS per platform ("iOS has notifications off…", "Settings" against "System Settings"), or one generic wording? Recommended: per platform, from the host, since a refusal must say where to change it.
- **Q129** (answered by the owner, 2026-11-13, in conversation: as recommended) (Phase 7) A phone app opened rarely plans only when it runs: after 7 days unopened it reminds nothing, and other devices' changes reach its reminders only when it opens (a click already says "That task is done"). Accept and say so in [UI-108], or have the spike measure iOS background refresh? Recommended: accept and say so; the spike measures it.
- **Q130** (answered by the owner, 2026-11-13, in conversation: as recommended) (Phase 7) The bundle id `com.codemastery.cinnabar` (ADR 029, `app-info.ts:8`) becomes an App ID of your team, which nobody else can build under. (a) Fixed, a fork edits the source; (b) the default, overridable by an environment variable read only in `tauri-config.ts`, the team id likewise. Recommended: (b); ADR 154 kept for Mac debug builds.
- **Q131** (answered by the owner, 2026-11-13, in conversation: as recommended) (Phase 7) Export compliance: set `ITSAppUsesNonExemptEncryption` once (standard algorithms, the mass-market exemption) after you read Apple's question? Recommended: yes.
- **Q132** (answered by the owner, 2026-11-13, in conversation: as recommended) (Phase 7) Once the phone reminds too, a reminder shows on the Mac and the phone (decision 44). Keep the per-device switch as the answer? Recommended: yes, confirmed in the week after the phone reminds.

## Suggested order of work

Before Phase 6's exit (the owner's week runs now):
1. **The full run** of the current code (unit 9 never had one), at a low load; `perf:sweep` alone after it.
2. **R-439** (reminders that can't be withdrawn), with R-462 and R-463 (the same files).
3. **R-440, R-442, R-441, R-470** (the reminders' place in the store: a job of its own, the start's order, one way to open from outside the list), with B-90.
4. **R-444 and R-456** (the Settings words and the switch), with R-457's focus half; R-453 with R-457's ticker half.
5. **R-447** (unit 10's exit work), R-454, R-450 once Q121 is answered, R-476's records.
6. **R-448, R-449** (two clocks; the chaos test's Phase 6 writes), then R-451, R-472.

Then, grouped by files: R-452 (the time box to core); R-458, R-459, R-460, R-461 (core's small ones); R-465, R-466, R-467, R-468 with B-138, R-469, R-471, R-475 (ui and the app's small ones); R-473, R-474, R-464 (guards and tooling). R-445 and R-446 after Q122, Q123. R-455's entries now; its work at Phase 8's start.

Before Phase 7 starts: R-443 (the host description) and the readiness list above, through Phase 7's first ADR with Q125–Q132 answered, and the spike (Q127).
