# Scoped review, 2026-11-19 (ADR 170)

Reviewed up to: `e7efbe14`

**The sweep** (`npm run perf:sweep`, ADR 186 decision 4, as amended 2026-11-14), run by the author alone on e7efbe1 (HEAD; its code is 4a6fc9f's, whose last full run passed on 7f738da's code plus a comment-only change), started at load 5.2: **passed**, 2 passed, 24.0 min. The only jobs over their ceilings were the ones B-101 excuses (they write every task): `task.toggleComplete` {"queries":108,"rows":2}, `task.delete` {"queries":206,"rows":0}, and the Trash after every task is deleted (its set-up, `task.delete`). Nothing to report from it.

Range: `54f1751f..e7efbe14`, 72 commits, docs included. The product commits are:
- The fixes of the 2026-11-15 report, R-487–R-492, with their reviews' follow-ups (3d854a9, d1a41a7, acd796c, fbd8c09, a592974); [UI-107]'s web words, R-487's rest (24d1bb0).
- ADR 209, a reinstalled native app starts as a fresh install (5e1afb3, 93ef134).
- ADR 208: Q135's Keychain item on iOS, readable after the first unlock (177b085); the background wakes and the wake log (17360f9, 0d8e080, 44cf7bf, c9507e5).
- ADR 210, a year's numbered weekday, a month's numbered workday and the Workdays setting (23b7af7, fca6bb2).
- ADR 211: a native app asks to keep its storage, and the cleared-storage screen with the shell's mark (aab970d); Help → Removing from this Mac (8cd01b6).
- ADR 207 unit 6, TestFlight: the opaque iOS icons (e2dee82, 5263784), `npm run testflight` (8bc20ac, 9e8fbe2), the vendored notifications plugin (06cd98a, B-159).
- The iPad's and iPhone's checks: the double tap (7550c82), every checkbox shows what the app holds (3b8bf22, 0392490), *Notify on this device* keeps the person's choice (d035723, 8119bed), L1's 28px (1ecd0cc), the native back swipe (0f8e40d), the sheets host their toasts (ac1afb1, 4a6fc9f).
- [UI-91], the Mac app's Save dialog for the export (d410e9b).

The concepts reviewed, each searched across the repo:
- **What the shell offers and the native platforms:** `ShellOffers` (Rust and TypeScript), `shell_offers`, `hostOf`, every `Host` field and its readers (`keychain`, `wakes`, `macApp`, `keeping`), `NOTIFY_OS`, `NotifyOs`; the `invoke_handler` lists in lib.rs against R-488's fix; `cfg(apple)`, `cfg(target_os = …)`, Cargo.toml's target tables, the `[patch.crates-io]` and `vendor/`; `tauri-config.test.ts` and `tauri-versions.test.ts`.
- **The phrase, its marks and a cleared storage:** `keychainPhrases`, `browserPhrases`, `PhraseStore.keep`/`remember`, `KEYCHAIN_MARK`, `read_mark`/`keep_mark`/`forget_mark`/`forget_phrase`, `shellMarkText`/`readShellMark`, `clearedStorageText`, `askCleared`, `openStorage`'s `AccountStart`, `joinAccount`'s and `eraseAccount`'s keeps, sync's `follow` and its `remember`; `keychain_ios.rs` against `keychain_macos`; [SYNC-21], [UI-111].
- **The background wakes and their log:** `background.rs` (`register`, `ask`, `take_wake`, `wake_done`, `log_wake`, `append`, `LOG_LIMIT`, every step it writes), `tauri-wakes.ts`, `state/wakes.ts` (`waitForSync`, `handle`), `wake-log.ts` (`WakeStep`, `STEPS`, `WAKE_LOG_LIMIT`, `wakeEntryText`, `readWakeLog`), `WakeLog.vue`, `copyNow`; `objc-selectors.test.ts` over every `msg_send!`; [UI-108], [UI-113].
- **The shell's own files:** every `app_data_dir`, `read_to_string`, `NotFound` and `rename` in `apps/app/src-tauri/src`.
- **Whole-window start-up messages:** `FatalMessage.vue`, `ClearedStorage.vue`, their place in App.vue's template; App.vue's size and its `max-lines` exception.
- **The Workdays:** `DEFAULT_WORKDAYS` and every `workdays` passed to `formatRepeat`, `parseRepeat`, `PlanContext`, `rowChips`, `repeatRow`, `suggestionsOn`; `WORKDAY_WORDS`; the sweep's "Monday to Friday" forms (`MO,TU,WE,TH,FR`, `'MO', 'TU', …`).
- **Saving the export:** `saveFile`, `shellSaveDialog`, `save_export`, `EXPORT_DONE`, `toastFor`'s export, every caller of `exportFileName` and `download`.
- **Checkboxes:** `takeCheckboxTap` against every `type="checkbox"` and `role="switch"` in `packages/ui/src/components`; `notifySwitchOn` and `notifyState`.
- **R-487–R-492, checked to be whole:** "desktop app" and "Mac app" in `packages/*/src`, `apps/*/src`, `docs/spec`, `infra` (signature `desktop-app-wording`, its spec-only counting); `NOTIFY_WORDS.browser` against [UI-107]; the R-488, R-489 and R-491 tests; `Host.shell`; `BrowserFacts`; R-479's comment.

Read first:
- The backlog. B-139 (reword `build.rs`'s "Without Xcode (the standing decision)" "with the file's next change") had its trigger pass a second time: 177b085 edited `build.rs`'s comments and left that one. It is still open, so it is not repeated here. B-145, B-155 (closed by ADR 211), B-157, B-158 and B-159 were read against the range; B-22's note matches ADR 209 and ADR 211.
- The 2026-11-15 report: R-487 is done whole, [UI-107] and `NOTIFY_WORDS.browser` included (24d1bb0, OQ-29). R-489–R-492 are done. R-488 is half undone since 17360f9 (R-494).
- ADR 207's *As built*, ADRs 208 (with its amendment and *As built*), 209, 210 and 211; D165–D173; [SYNC-21], [UI-40], [UI-60], [UI-91], [UI-106], [UI-108], [UI-111]–[UI-113], [DATA-62]; lessons 1, 3, 6, 8 and 15.
- Checks run here, read-only: `npm run arch:check` stayed within the baseline (18 violations, 161 lines or points over the size limits, 16 duplicated lines), unchanged from the last report. Tauri's `generate_handler!` (tauri-macros 2.7.4, `src/command/handler.rs`) was read for R-494.

#### R-493 The wake log's format, steps and length are written twice, in the shell and in core, and nothing ties them: a step the shell misspells is dropped from the log without a trace
- **Severity:** debt
- **Evidence:**
  - The shell writes each entry's JSON itself: `apps/app/src-tauri/src/background.rs:61-64` (`{ "at", "step", "detail" }`). Its comment (`:56`) says it writes "core's shape (`wakeEntryText`)".
  - `wakeEntryText` (`packages/core/src/wake-log.ts:41`) has no product caller: only `wake-log.test.ts:10`, `:15` use it. It is the test's writer, not the shell's.
  - The shell's steps are string literals: `"woken"` (`background.rs:112`), `"failed"` (`:115`, `:122`, `:132`, `:143`), `"expired"` (`:126`), `"asked"` (`:169`), `"refused"` (`:173`), `"done"` (`:202`). Core's `WakeStep` (`wake-log.ts:8`) and `STEPS` (`:24-36`) list them again. `log_wake` (`background.rs:209`) takes any string from the page.
  - The log's length is stated twice: `LOG_LIMIT: usize = 50` (`background.rs:25`, "core's `WAKE_LOG_LIMIT`") and `WAKE_LOG_LIMIT = 50` (`wake-log.ts:19`).
  - `readWakeLog` (`wake-log.ts:44-51`) passes over a line whose step it doesn't know (lesson 6, rightly). So a step renamed or misspelled on one side vanishes from Settings. [UI-113]'s whole point is that "a step that never ran shows by its missing line": a missing line would then be read as "the web view didn't run" or "iOS never woke it" when the shell did.
  - The owners' row for the wakes (`docs/owners.md`) gives as its guard "the shell writes the entry shape core reads (`wakeEntryText`'s)": a claim, not a check.
  - The shell's mark, built in the same range, is the canonical shape: its text is core's (`shellMarkText`, `cleared-storage.ts:14`), and the shell only keeps it (`lib.rs:73-74`). The wake log can't take core's text for the shell's own lines, since those are written before any page code runs.
- **Canonical:** core owns the entry shape, the steps and the limit; the shell's literals are held to them by a test, as R-488 holds the OS lists. `wakeEntryText` goes, or becomes what the test compares the shell's lines against.
- **Steps:**
  1. Add a test in `tests/integration/` (beside `objc-selectors.test.ts`, which already reads the shell's sources) that:
     - reads every `note(…, "<step>"` and `append(…, "<step>"` literal in `background.rs` and checks each is a key of core's `STEPS`;
     - checks `LOG_LIMIT`'s value equals `WAKE_LOG_LIMIT`;
     - checks the `json!` keys are `at`, `step` and `detail`, the keys `readWakeLog` reads.
  2. Export the step list from core (`WAKE_STEPS`, from which `WakeStep` is derived) for that test to read.
  3. Drop `wakeEntryText` and have the test build lines in the shell's form, or keep it and point the shell's comment at the test.
  4. Correct the owners' row's guard.
- **Spec/ADR:** none.
- **Guard:** that test. It fails on a renamed step, a changed limit or a changed key.
- **Lessons:** 3 (an owner the shell can't reach, so it copied it) and 6 (the tolerant reader hides the drift).
- **Status:** done (this unit): core's `WAKE_STEPS` (its `WakeStep` derived) and `WAKE_LOG_LIMIT`; `tests/integration/wake-log-shell.test.ts` holds the shell's step literals, `json!` keys and `LOG_LIMIT` to them (it failed on a misspelled step, a renamed key and another limit); `wakeEntryText` gone; the owners' row names the test

#### R-494 R-488 half undone: lib.rs writes the shared command list twice again, once per OS
- **Severity:** minor
- **Evidence:**
  - R-488 (2026-11-15) folded lib.rs's two identical handler lines into one `#[cfg(apple)]` line (fbd8c09).
  - 17360f9 split them again to add iOS's five wake commands, and d410e9b added `save_export` to the Mac's line:
    - `apps/app/src-tauri/src/lib.rs:207` (macOS) and `:209-212` (iOS) both list `shell_offers, phrase::read_phrase, phrase::keep_phrase, phrase::forget_phrase, phrase::read_mark, phrase::keep_mark, phrase::forget_mark, open_notification_settings` letter for letter.
    - Only `save_export` (Mac) and `background::*` (iOS) differ.
  - A command added to one line and not the other compiles, and fails only in the other OS's built app ("command not found"), which no automated test runs.
  - Tauri's `generate_handler!` takes outer attributes on each entry: tauri-macros 2.7.4, `src/command/handler.rs:18` (`Attribute::parse_outer`) and `:177` (the attributes put back on each arm). So one list can hold the shared commands once, with `#[cfg(target_os = "ios")]` on the wake commands and `#[cfg(target_os = "macos")]` on `save_export`.
  - R-488's test (`tauri-config.test.ts:67`) ties the OS lists, not the handler lines, so it didn't see this.
- **Canonical:** one `#[cfg(apple)]` `invoke_handler` line, the shared commands named once, each OS's own commands marked with their `cfg` inside it, beside the `#[cfg(not(apple))]` line.
- **Steps:**
  1. Merge the two lines.
  2. `cargo check` on the host and on `aarch64-apple-ios-sim`.
- **Spec/ADR:** none.
- **Guard:** the single list. A test reading lib.rs for a second `#[cfg(target_os = …)]` `invoke_handler` would be a one-form regex (lesson 8), so this is a reviewer item: a native command joins the one list.
- **Status:** done (next unit): one `#[cfg(apple)]` `generate_handler!` list in lib.rs, the shared commands named once, `save_export` and the five wake commands each under their OS's `cfg` inside it; `cargo check` and clippy clean on the host and `aarch64-apple-ios-sim`

#### R-495 App.vue's file-wide `max-lines` exception says "501 of 500, a small overrun", and three units have since grown the file under it to about 528
- **Severity:** debt
- **Evidence:**
  - `apps/app/src/App.vue:2`: `/* eslint-disable max-lines -- … ADR 210's Workdays prop made it 501 of 500 counted lines; a small overrun gets a reasoned exception, not a split (the owner, 2026-10-31) */`. It was added by 23b7af7. The limit is 500 lines, blank lines and comments skipped (`eslint.arch.config.js:35`).
  - Since then App.vue has grown under the same disable:
    - aab970d (ADR 211) added `askCleared` and the `cleared` state (`App.vue:46-65`) and the `ClearedStorage` branch (`:232`).
    - 8cd01b6 added the removing page (`:330-333`).
    - 17360f9 added the wake log's wiring, and d410e9b the Save dialog's (`:169`).
  - Measured here: the non-blank, non-comment lines are 21 more than at 23b7af7, about 528 by ESLint's count against its 500. The non-blank lines alone are 532 → 561.
  - A file-wide disable stops counting entirely, so no later commit was asked to judge its growth. The owner's rule (2026-10-31) covers a small overrun, not 6 %.
  - `askCleared` is start-up logic (a promise the start waits on, the phrase forgotten, the answer's `AccountStart`). It is not wiring: §2 asks that logic beyond a few lines in a component go to a tested `.ts` module. It has no unit test of its own: its two answers and its "one answer" guard (`:60`) are tested only through the Simulator's hand check ([UI-111] is `manual`).
- **Canonical:** App.vue under 500 again, with no file-wide disable. The cleared-storage question moves to a module of its own in `apps/app/src`, beside `account-key.ts` (`createClearedQuestion()`: the state the template reads and the `askCleared` the start passes to `openStorage`), with a unit test of both answers and of a second click.
- **Steps:**
  1. Move `askCleared` and `cleared` out, with their tests.
  2. Remove the disable if App.vue is then within 500.
  3. If App.vue still overruns, replace the disable with a file-local limit at the measured count (`/* eslint max-lines: ["error", { "max": N, "skipBlankLines": true, "skipComments": true }] */` with its reason), so the next line fails again instead of passing silently.
- **Spec/ADR:** none.
- **Guard:** the local limit, if one is needed at all (it fails at N + 1). For the class (a size disable whose stated count goes stale), a reviewer item: a size exception names its count, and a commit that grows the file past it re-judges it.
- **Lessons:** 15's spirit applies to exceptions too: a guard that stops counting once excepted.
- **Status:** done (this unit): the cleared storage's question in `apps/app/src/cleared-question.ts` with its unit test (both answers, no relay, a second click, a failed forgetting); App.vue at 512, its disable replaced by a file-local `max-lines` of 512 (513 fails, checked); the class: the one other size exception, `app-state.ts`'s, had gone stale too (65 stated, 70 measured), now says 70; the reviewer's item 11 asks a size exception's count to be re-judged when it grows

#### R-496 Two whole-window start-up messages, `FatalMessage` and `ClearedStorage`, each written by hand; App.vue's [UI-81] comment now sits above the wrong element
- **Severity:** minor
- **Evidence:**
  - `packages/ui/src/components/FatalMessage.vue:13-29` and `ClearedStorage.vue:14-37` are the same thing: "the window's only content", shown before or instead of the app. Each has:
    - a `role="alert"` box with `padding: 32px`;
    - a message paragraph;
    - one or two `.button`s;
    - the first button focused in `onMounted` (FatalMessage by a ref on the button, `:9-10`; ClearedStorage by `querySelector('button')` on a wrapper, `:10-11`).
  - App.vue chooses between them in turn (`App.vue:230`, `:232`).
  - The component catalogue's rule (§3, "Menus, confirmations, pick lists: … not a new hand-rolled one") and `design.test`'s "no component repeats a shared look" point at one component. Here the look is two scoped copies, so no test sees it.
  - The [UI-81] comment "The update banner above everything, pushing it down; the shell takes the rest" (`App.vue:231`) sat above `<div v-else-if="store" class="frame">` before aab970d (`git show 54f1751f:apps/app/src/App.vue`, `:207-208`). It now sits above `ClearedStorage` (`:232`).
- **Canonical:** one window-message component (the text, an optional reason, its answers as a list of labels with the first focused), used by both. `FatalMessage`'s red text stays a prop or a class.
- **Steps:**
  1. Fold `ClearedStorage.vue` into a shared `WindowMessage.vue` (or extend `FatalMessage` with answers and a tone), and update both stories.
  2. Move the [UI-81] comment back above the frame's `div`.
- **Spec/ADR:** none.
- **Guard:** none worth a check; the reviewer reads a new whole-window message against the existing one.
- **Status:** done (next unit): `WindowMessage.vue`, the one frame (the alert, the text, the reason, the answers with the first focused); `FatalMessage` and `ClearedStorage` bring only their words and buttons; App.vue's [UI-81] comment back above the frame's `div`; an owners row

#### R-497 The shell's files in its data folder are read and written by hand three times: "not found is none" and "write whole, then rename" each copied
- **Severity:** minor
- **Evidence:**
  - Each file's path is built on its own: `mark_file` (`apps/app/src-tauri/src/lib.rs:75-79`) and `log_file` (`background.rs:48-50`) each call `app.path().app_data_dir()` and join a name.
  - "A missing file reads as none" is written three times:
    - `read_mark` (`lib.rs:84-88`);
    - `append`'s read (`background.rs:65-69`);
    - `read_wake_log` (`background.rs:216-220`);
    - `forget_mark`'s remove (`lib.rs:105-109`) is the same match on `ErrorKind::NotFound`.
  - "Written whole or not at all" is written twice, each with a `.next` file renamed over the target, and each creating the folder first:
    - `keep_mark` (`lib.rs:93-100`);
    - `append` (`background.rs:60`, `:73-78`).
  - Both features come from this range (ADR 211, ADR 208). A third shell file would copy them again. Lesson 3 asks for one owner the callers can reach.
- **Canonical:** one small Rust module, `shell_files.rs` (`cfg(apple)`), that owns:
  - the data folder's file paths (`file(app, name)`);
  - `read_or_none(path) -> Result<Option<String>, String>`;
  - `write_whole(path, text)`, which creates the folder, writes `.next` and renames it;
  - `remove_or_none(path)`.
  `lib.rs`'s mark commands and `background.rs` call it.
- **Steps:**
  1. Extract the module.
  2. Run `cargo check` and clippy for the host and for `aarch64-apple-ios-sim`.
- **Spec/ADR:** none.
- **Guard:** jscpd skips Rust's short blocks, so a reviewer item: a shell file goes through `shell_files`.
- **Status:** done (next unit): `apps/app/src-tauri/src/shell_files.rs` owns the data folder's paths, `read_or_none`, `write_whole` and `remove_or_none`; the mark commands and the wake log go through it; an owners row

#### R-498 The native OS's name is `NotifyOs`, owned by the reminders, and now names the keychain's OS and the cleared screen's; `Host.macApp` is an OS among offers
- **Severity:** minor
- **Evidence:**
  - `NotifyOs` (`packages/core/src/reminders.ts:35`) and `NOTIFY_OS` (`apps/app/src/host.ts:37`) were the OS as the notifications' words name it. In this range they became the OS as any of the app's words name it:
    - `Host.keychain: NotifyOs | null` (`host.ts:20`);
    - `ClearedPhrase.os` and `keychainPhrases`' `item.os` (`account-key.ts:19`, `:73`);
    - `clearedStorageText(os: NotifyOs, …)`, for which `cleared-storage.ts:6` imports the type from `./reminders`.
  - `NOTIFY_OS`'s own comment was reworded to "The OS's name in the app's words, for a shell whose build offers a notifier or a keychain" (`host.ts:36`), and its name and type now disagree with it.
  - A reader of `cleared-storage.ts` finds a dependency on the reminders for a word that has nothing to do with them.
  - `Host`'s doc says it is "what this app runs in offers" (`host.ts:17`), and R-490 held it to fields with readers. `macApp: os === 'macos'` (`:32`, `:43`) gates two unrelated offers by an OS identity: the removing page ([UI-112], `HelpScreen.vue:13`) and the Save dialog ([UI-91], `App.vue:169`). It is correct today, since `os` and `save_export`'s `cfg` come from the same binary. But it is the only field named for a platform rather than for what it offers.
- **Canonical:**
  - The type is `NativeOs` (`'macOS' | 'iOS'`), in its own place in core (beside `app-info.ts`, or a `native-os.ts`). Reminders, the keychain and the cleared screen import it from there, and host.ts's map is `NATIVE_OS`.
  - `macApp` is split into what it offers (`saveDialog`, `removingHelp`), or kept and documented as the one identity field.
- **Steps:**
  1. Rename with the type checker (lesson 12).
  2. Move the type.
  3. Decide `macApp`'s form.
- **Spec/ADR:** none.
- **Guard:** the type's name and home; minor.
- **Status:** done (next unit): `NativeOs` in `packages/core/src/native-os.ts` (renamed by the type checker's names: every `NotifyOs`, `NOTIFY_OS` → `NATIVE_OS`), imported by the reminders, the keychain and the cleared screen; `Host.macApp` split into the offers it gated, `saveDialog` ([UI-91]) and `removingHelp` ([UI-112]); HelpScreen's prop `removingHelp`

#### R-499 B-159's `[patch.crates-io]` can stop applying with only a warning, and nothing fails when it does
- **Severity:** minor
- **Evidence:**
  - `apps/app/src-tauri/Cargo.toml` pins `tauri-plugin-notifications = { version = "=0.5.0-rc.16" }` and patches it with `vendor/tauri-plugin-notifications` (version `0.5.0-rc.16`, its `Cargo.toml:16`). Without the patch, a release iOS build can't link `init_plugin_notification` (vendor/README.md, B-159).
  - B-157 says what happens otherwise: "Cargo ignores a patch whose version no longer matches, with only a warning, and a release iOS build would fail to link again". It asks the person bumping to remember to remove both. That is a habit, against rule 4.
  - Only a release iOS build shows it, and that build runs only in `npm run testflight` after a full run.
  - What the patch looks like when it applies: `Cargo.lock`'s `tauri-plugin-notifications` entry has no `source` line (a path package). When it doesn't apply, the entry has `source = "registry+…"`.
  - `tests/integration/tauri-versions.test.ts` already reads Cargo.toml's plugin versions (R-464), so a check fits there.
- **Canonical:** while `[patch.crates-io]` names a vendored crate, a test holds that the vendored crate's version is the one Cargo.toml pins, and that Cargo.lock resolves it from the path.
- **Steps:** add the test to `tauri-versions.test.ts` (for each `[patch.crates-io]` entry: the `vendor/<crate>/Cargo.toml` version equals the pin; Cargo.lock's package has no `source`), and shorten B-157's warning to name it.
- **Spec/ADR:** none.
- **Guard:** that test.
- **Status:** done (the rc.17 unit: the plugin's 0.5.0-rc.17 has the fix, so `[patch.crates-io]` and `vendor/` are gone, and with them what the check would guard; none is left to apply or not)
