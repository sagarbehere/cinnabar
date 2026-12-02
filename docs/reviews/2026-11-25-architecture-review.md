# Architecture review, 2026-11-25 (Phase 7, before its exit and the launch)

This review follows [prompt.md](prompt.md), run at the owner's request (2026-11-25). It covers the code at `0eb49b5e`, most attention on what changed since the last whole-repo review (`005f6c18`, 2026-11-13): 567 commits, Phase 7's native iOS app (background wakes, the wake log, Diagnostics, the stuck database's reload) and much else. Priority 7 was "Readiness for Phase 7's exit (the native iOS and iPadOS apps) and for the public launch (App Store, the website, the Mac .dmg; open source for anyone to run)". **It stands in for the scoped review the full run asked for** (ADR 170).

Reviewed up to: `0eb49b5e`

`perf:sweep` (ADR 186 decision 4): **passed**, run alone before the review at `0eb49b5e` (27.3 min, both projects). Jobs over their ceilings were only those B-101 excuses (commands that write every task: *Complete*, *Delete*, *Someday*, *Inbox* and *Empty trash* over every task, up to 206 queries a job and about 16 s from the pick to the queue's idle at 10,000 tasks).

Ids continue the numbering: findings R-550 to R-602, questions Q137 to Q150 (Q136 is ADR 209's).

**How it was done.** Five reviewers worked in parallel, read-only, on Fable (`claude-fable-5-1`, the owner's choice for this run): core, filter and storage (C); `apps/*`, the store and the Mac and iOS shell (A); `packages/ui` (U); tests and tooling (T); spec and ADR agreement, the backlog, the findings still marked open, `infra/` and readiness (S). The owner kept the machine light while it ran: no probe needed a test run; S ran `spec-check.ts` once, read-only. The merger re-read the evidence of every ★ and structural finding (and A-1, A-5, C-1) in the code and confirmed it, and added two findings from the owner's questions during the review (M-1, M-2). Each finding says what was confirmed.

They wrote 53 findings and 21 questions (with the merger's two). Merged: **53 findings** (R-550–R-602), **14 questions** for the owner, and four questions that are not the owner's (settled by reading or a probe in the fix's unit, listed after the questions). The merges: Phase 7's exit and the scanner's hand check (S-1, S-11: R-550); the two probes of a page shown again (A-2 and S-16's third point: R-559); the iOS floor (A-5, Q-S6: R-562); `docs/owners.md` (S-18, A-7: R-570); the e2e-only spec IDs (S-15, T-11: R-589); Help's shortcuts on the iPhone (S-10, Q-U2: R-585). Each finding's reviewer ids are on its first line; the text is the reviewer's, with references to other findings renumbered.

## Summary

1. **Phase 7 has no exit gate where the gates live, and its week hasn't started** (R-550). `docs/phases.md` gives Phase 7 no `Exit:` line; ADR 207 decision 10's rolling week on the iPhone and iPad and the iPhone's hand checks (the scanner never tried) are queued behind the launch prep, while ADR 207 puts the App Store after the exit. `phase:exit` is otherwise clear: every Phase 7 spec ID is tested or manual, and this report's date satisfies its review check (R-589).
2. **The launch's Mac and open-source halves have no code yet** (R-551, R-552, R-566, R-567). ADR 219's self-updating Mac app, a signed and notarized .dmg and one owner of the version number don't exist; there is no root README, and nothing in the app names its licence or source, which AGPL's network clause asks of the web app and the relay; the relay's README fails a stranger's first install; no privacy manifest.
3. **Two data-safety claims on iOS rest on nothing that was tried** (R-556, R-557, R-564). The export's fallback on iOS says "Exported all data" after a download click the web view may ignore; a backup restored onto a new iPhone brings this device's identity with it (the Keychain item isn't `ThisDeviceOnly`, the database isn't excluded from backup) and no ADR decides what should happen; and the erase's "nothing leaves the relay or your other devices", true by construction, has no test with a relay.
4. **The e2e tier's waits have two holes that keep making FLAKY lines** (R-553, R-554). A timeout written on an `expect` isn't stretched by the full run and no guard sees it; screens opened in specs have no opener that waits for their job, so the same flake was fixed three times in five days, one site each, and B-152 was fixed without being closed. A question under it decides whether `idle()` covers the change signal's refresh, which `syncedChange` relies on.
5. **A full run passes where it measures nothing** (R-555, R-574). Off an Apple-Silicon Mac the snapshots, budgets and the Objective-C check skip silently, and the deploy gate counts that run; `format:check` needs Rust on every machine, which the CI job doesn't install.
6. **The page shown again grew three copies of the hide and two probes** (R-559, R-561, R-569). Each listener de-duplicates the double `hidden` itself; ADR 232's "one message to the database" is now two pings per showing; the iOS shell is wired three times in `App.vue`; six `location.reload` sites, one guarded.
7. **Owners drifting** (R-560, R-570, R-579, R-558). The device label that signs writes has a second writer in the app; `docs/owners.md` misses about fifteen modules and three rows are stale; four behaviour rules sit in the app with no core function (the agent would copy them); B-143's premise ("no JS uses events") is false since ADR 208.
8. **What held is most of it** (below): the §4 write rules and their guards, the queue's discipline, `Host` as the one platform gate, the shell held to core by tests, no owner machine or account anywhere in code, scripts, tests or `infra/`, and the spec and code agreeing on all 112 commands. Six of the seven findings marked open are fixed and only their status lines are stale (R-584); R-324 stays open for Phase 8.

## What held

- **The sync rules (§4)** each have a working guard: `Tx.write`'s refusal and the date groups (`tx.ts:106-115,256-279`), `json-columns.test.ts` derived from `SCHEMA`, `stored-readers.test.ts` derived from every `…Problem(s)` export and every `LocalValue`, `second-start.test.ts`, `COLUMN_GROUPS` with Phase 6's and 7's groups, `keyBetween`'s id suffix, `operations.test.ts` with one reasoned exemption (C).
- **Layers:** core and filter import no DOM, timer or Evolu; storage's shapes hide Evolu's error unions, typed so an upgrade's rename fails to compile (C). Instants agree in SQL and JS by sharing constants; repeats have one engine and one series state for the preview and the write (C).
- **The queue:** every entry point queues, targets pinned when queued, the two exceptions reasoned (ADR 177); no `window`/`document` in `state/`, no `store.state` assignment in a component, no swallowed error (A).
- **One platform gate:** `Host` is the only reader of what the app runs in; `isTauri` read only in `platform.ts` and `host.ts`; macOS words only behind `removingHelp`; the PWA's update banner can't show in a native app (A, U, S).
- **The shell held to core:** `wake-log-shell.test.ts` (steps, kinds, the 27 s end, the line limit, the page's function name), `tauri-config.test.ts` (bundle id, version, oldest iOS, no team id), `objc-selectors.test.ts`, `tauri-permissions.test.ts` (A, T). R-542's retry is in the code (`background.rs:401-405`).
- **ui:** keys only through the registry and declared scopes; menus, popovers and switches through their one part; what Enter writes is core's; no literal colour, shadow, radius, `z-index` or timer; `isDrawn` on every size reader of a hidden-but-mounted screen (U).
- **Tooling:** one list of test code feeds every checker; signatures read their catalogues; a gate whose tool writes no report throws; the sync harness waits on conditions, never sleeps (T). The 2026-11-13 review's tooling findings are done as recorded (T).
- **Spec and code agree** on all 112 command ids, [UI-88]–[UI-116]'s mechanisms and constants, [SYNC-16]–[SYNC-24], and ADR 233 decision by decision; `spec:check`: 427 IDs, 403 tested, 14 manual, 10 Phase 8 (S). No proposed ADR is built.
- **Open source:** no owner machine, address, account, team id or key in code, scripts, tests or `infra/`; every deploy takes its values from the environment; the licences are as ADR 197 decided (A, S, T). The repository's history is the launch prep's audit (`docs/progress.md`), not this review's.
- **Backlog:** no entry closed without being removed but B-152 (R-554); two texts stale (R-587).

## Findings

Ranked by severity, ★ first within each; each finding's category from the prompt is named in its text.

#### R-550 ★ Phase 7 has no exit gate where the gates live; its week and the iPhone's hand checks (the scanner among them) haven't started
- **Reviewers:** S-1, S-11; S-11 joined
- **From S-1** (★ Phase 7 has no exit gate where the gates live; the one that exists (ADR 207 decision 10) hasn't started, and `phase:exit` can't check it):
  - **Severity:** structural (blocks the phase's exit and the launch's order of work). Confirmed by reading.
  - **Evidence:** `docs/phases.md:74-76` is two sentences and, alone among Phases 4–8, has no `**Exit:**` line (`:61`, `:68`, `:72`, `:80` have one); `docs/phases.md:3` says "To leave a phase, `npm run phase:exit` must pass … along with the phase's other exit criteria". The exit is in `docs/adr/207-…md:48` (decision 10): the native app the owner's daily app *on the iPhone and the iPad* for a rolling week without data loss, through Phase 5's hand checks; reminders on both; every Phase 7 spec ID tested or marked manual. `docs/progress.md:25` puts "Phase 7's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`" under *Then*, after the review and the launch prep; ADR 207's *As built* (`:72-79`) records hand checks on the iPad only (2026-11-15, 2026-11-18); `docs/runbooks.md:36-47`'s hand checks have no iPhone result, and two are still "to try" (Join's scanner, `:42`, ADR 207 `:76,78`). The spec half can be checked: `scripts/spec-check/lib.ts:154-171` counts `(manual: …)` IDs; 16 IDs carry `(phase 7)` (`docs/spec/ui.md:20,21,101,155,178,179`, `data-model.md:68-70,158-159`, `filters.md:98,111-113`, `commands.md:87`).
  - **Canonical:** one `**Exit:**` line in `docs/phases.md`'s Phase 7 section that names ADR 207 decision 10's three parts, each with where its result is recorded (the week's log and the iPhone hand checks in ADR 207's *As built*, the spec IDs by `phase:exit`), as the other phases' lines do. Then the order in `docs/progress.md` says when the week starts, since the launch (App Store) is after the exit by ADR 207 decision 10's last sentence ("Whether to list the app on the App Store … is decided after this phase").
  - **Steps:** the `Exit:` line (docs only); start the week's record; run the iPhone hand checks on the next TestFlight build and record them.
  - **Spec/ADR:** none new; `docs/phases.md`.
  - **Guard:** `docs:check` could require an `**Exit:**` line under every `## Phase N` heading of `docs/phases.md` (a one-line check beside its existing ones); otherwise a reviewer item.
- **From S-11** (The scanner on iOS has never run on a device, though the code offers it):
  - **Severity:** debt (an exit hand check; a Join on the iPhone needs it or the typed phrase). Confirmed by reading the records.
  - **Evidence:** `apps/app/src/host.ts:64` `scanner: os === 'ios' && browser.camera`; `Info.ios.plist:9-10` `NSCameraUsageDescription`; ADR 207 `:76,78` "Still to try: Join's scanner"; `docs/runbooks.md:42` the check, no result recorded.
  - **Canonical:** the check on the next TestFlight build, its result in ADR 207's *As built* (the number of permission prompts, [UI-23]).
- **Status:** half fixed: the `**Exit:**` line is in `docs/phases.md`'s Phase 7 (as the owner chose for Q137, 2026-11-25: the week on the iPhone, the iPad by its hand checks); the week started 2026-11-26 (the owner; its record in ADR 207's *As built*, ending 2026-12-03 at the earliest); Join's scanner checked on the owner's iPhone with build 2359 (2026-11-26: the Mac's code scanned, joined, synced); left: the week itself and the rest of the iPhone's hand checks, recorded there

#### R-551 ★ ADR 219 (the Mac app updates itself) is accepted with no code, no release runbook, and the version written by hand in two places; the .dmg the launch names doesn't exist yet
- **Reviewers:** S-2
- **Severity:** structural for the launch (the website's download link and ADR 219 decision 13's README both assume it). Confirmed by reading.
- **Evidence:** `docs/adr/219-…md:3` accepted 2026-11-22. No `updater` in `apps/app/src-tauri/Cargo.toml`, `tauri.conf.json`, `tauri.macos.conf.json`, `scripts/` or `package.json` (grep empty); no `macReleaseConfig` beside `iosReleaseConfig` (`scripts/lib/tauri-config.ts:65-72`); no "Check for updates" words in `packages/` or `apps/`. The marketing version is `'0.1.0'` in `scripts/lib/tauri-config.ts:15` and `apps/app/src-tauri/Cargo.toml:3` (ADR 219 decision 3 wants one owner in `app-info.ts`; `packages/core/src/app-info.ts` has `versionText` only); `apps/app/package.json:3` says `0.0.0`. `tauri.macos.conf.json:16-19` lists `dmg` as a target, but `docs/runbooks.md` has no section on Developer ID signing, `notarytool`, `stapler` or a clean-account trial (its headings `:5,14,22,32,36,49,62,84`); ADR 219's context (`:13`) says "There is no signed, notarized release build yet"; the deployed Mac app (1d9a87d, `docs/progress.md:19`) is a debug build. `docs/progress.md:25` knows: "Before the website goes live: ADR 219".
- **Canonical:** ADR 219 as written, built as one unit before the website's download link; the version's one owner in `app-info.ts`, read by `tauri-config.ts` and (through `npm run gen`) by `Cargo.toml`'s or `tauri.conf.json`'s copy, with `tests/integration/tauri-config.test.ts` holding them equal; a release runbook section (where the owner's values go) and the fork-neutral steps in `infra/` or a `docs/release.md`.
- **Steps:** the unit; the runbook; the test.
- **Spec/ADR:** ADR 219 (built), its *As built*.
- **Guard:** the version-equality test; `docs:check`'s path rule for the runbook section.
- **Status:** half done; its path changed by the owner (2026-11-27, ADR 219's amendment): the direct, signed `.dmg` with an update notice is out (0.9.0, then 0.10.0 at 7cedb6f); the Mac App Store or the self-updater, in the owner's order, is B-224. The version's one owner (`app-info.ts`) is built (2026-11-26)

#### R-552 ★ For strangers: no root `README.md`, and the app itself points nowhere at its source or licence
- **Reviewers:** S-3
- **Severity:** structural for the open-source release (the licence's own terms). Confirmed by reading.
- **Evidence:** the root holds `CLAUDE.md`, `LICENSE`, `LICENSE-APP-STORE-EXCEPTION.md`, configs; no `README.md`, `CONTRIBUTING.md` or `SECURITY.md` (`ls`); `.github/workflows/ci.yml` exists. `docs/README.md:1-32` is a map of `docs/`, with no build, run or relay set-up steps; `CLAUDE.md` is written for the agent and names the owner's machines (`:35`). ADR 219 decision 13 (`219:38`) already assumes "the repository's README says how to build". In the app, grep for `AGPL`, `licen[cs]e`, `third-party`, `source code` in `packages/ui`, `packages/core`, `apps/app/src` finds only `packages/ui/src/styles/reset.css:8`: no About, Help page or Settings line names the licence or where the source is. AGPL §13 (offering the Corresponding Source to users over a network: the relay and the web app) and `LICENSE-APP-STORE-EXCEPTION.md` point 2 both need a pointer. `apps/app/src-tauri/Cargo.toml:7` `repository = ""`.
- **Canonical:** a root `README.md` for anyone: what it is, how to build the web app, the Mac app and the iOS app (pointing at `infra/relay/README.md` and `infra/web/README.md`), the licence line with the exception; a Help → About (or the version line, [UI-82]) naming the licence and the source URL from one constant in `app-info.ts`; `Cargo.toml`'s `repository`.
- **Steps:** docs and one Help line; a spec line for the About words.
- **Spec/ADR:** a [UI-] line for the About/version text; ADR 197's *As built*.
- **Guard:** `docs:check`'s path rule reads the README's links; `spec-words.test.ts` holds the About text.
- **Status:** fixed: the root `README.md` (35f7fa8f, with its licence section: the AGPL, the app-store permission, the filter's MIT) and Help → About (ADR 235, `project-links.json`); and the manifests' `license` fields (2026-11-26, ADR 197's amendment): `AGPL-3.0-only AND LicenseRef-Cinnabar-App-Store-Exception` in every AGPL `package.json` and the shell's `Cargo.toml`, the filter's `MIT`, `LICENSE` verbatim, the README naming the reference; `tests/integration/manifest-licences.test.ts`

#### R-553 ★ A timeout written on an `expect` is neither stretched by the full run nor seen by any guard; the signature knows one form of a wait
- **Reviewers:** T-1
- **Severity:** structural (a flaky class the full run's load will keep producing; every new spec with a `{ timeout: }` adds one; lesson 8).
- **Confirmed by reading.**
- **Evidence:**
  - ADR 217 stretches the correctness tests' waits by `TIMEOUT_FACTOR` (5 in the full run): `scripts/lib/load-limits.ts:21-23`, `:42-43`; Playwright takes it only for the config's defaults, `playwright.config.ts:30-31` (`timeout`, `expect.timeout`). A timeout written on the call overrides the config and stays as written: `tests/e2e/long-titles.spec.ts:38` and `:92` (`toPass({ timeout: 2000 })`: 2 s, where the config's expect wait is 5 s, 25 s in the full run), `tests/e2e/large-list.spec.ts:20`, `:81` (`expect.poll(…, { timeout: 15_000 })`), `:41` (`toHaveCount(0, { timeout: 5_000 })`), `tests/e2e/offline.spec.ts:28` (`test.setTimeout(240_000)`, which overrides the stretched `timeout` too) and `:47` (`{ timeout: 30_000 }`), `tests/e2e/support/import.ts:15` (`toContainText('Imported', { timeout: 30_000 })`, the wait every import-based test and the sweep stand on; B-52 measures an import at 7–15 s at 10,000 tasks on a quiet Mac).
  - `scaledMs` (`tests/e2e/support/timing.ts:6`) scales a slow machine's waits; none of the above goes through it, nor through `scaledTimeout`. `tests/e2e/support/touch.ts:69` and `:76` wait `LONG_PRESS_MS * 2` unscaled, where every other product-timer wait in `timing.ts` is scaled (`pastDoubleClick`, `pastClickGuard`, `:48-52`).
  - The guard, `e2e-wait-literal` (`scripts/arch/test-signatures.ts:6-10`, `:23-30`), matches `waitForTimeout(<digit>` and `setTimeout(…, <digits>)` only; its own test names one caught form, `page.waitForTimeout(700)` (`scripts/arch/signatures.test.ts:395-399`). `{ timeout: 2000 }`, `expect.poll(…, { timeout })`, `toPass({ timeout })`, `test.setTimeout(n)` pass it. Lesson 8's guard ("each signature's tests name what it must catch") held only for the corpus of 2026-10, when no spec wrote a timeout option.
  - The same class in the other tiers, outside the signature's scope (`E2E_SPECS`): `tests/chaos/kit.ts:35` (`SETTLE_MS = 30_000`, where `tests/sync/harness.ts:22` derives its settle bound from `replicaTimeoutMs()`), `tests/chaos/replicas.test.ts:154` and `recurring.test.ts:163` (`{ timeout: LONG ? 300_000 : 60_000 }`), `tests/chaos/browsers.spec.ts:20-21`, `:143` (`AGREE_MS = 90_000`, `{ timeout: 180_000 }`), `tests/perf/browser.spec.ts:134` (`{ timeout: 120_000 }`).
- **Canonical:** a timeout a spec names goes through one owner in `tests/e2e/support/timing.ts` that applies `scaledTimeout` (the full run's factor) and `scaledMs` (the slow machine's), e.g. `within(ms)` returning `{ timeout }`, and `testTimeout(ms)` for `test.setTimeout`; a wait for a product timer in `touch.ts` takes `scaledMs` as `timing.ts`'s do. In the sync and chaos tiers, the bound comes from `replicaTimeoutMs()`/the project's timeout as `harness.ts:22` does.
- **Migration:** (1) add the two helpers to `timing.ts`; (2) rewrite the nine e2e/perf sites and `touch.ts:69,76`; (3) `kit.ts:35` and the two chaos `timeout:` options from `replicaTimeoutMs()` (the chaos project has no `testTimeout` of its own in `vitest.config.ts:64`, so each test's option is the only bound); (4) widen the signature.
- **Spec/ADR:** none (ADR 217 already says every correctness wait is stretched; this makes it true).
- **Guard:** the signature `e2e-wait-literal` widened to `\btimeout:\s*[1-9]` and `test\.setTimeout\(\s*[1-9]` over `E2E_SPECS` and `tests/chaos/**`, `tests/sync/**` (allowed: `timing.ts`, `harness.ts`), with each form in `signatures.test.ts`'s caught list; the corpus listed first (`git grep -nP 'timeout:\s*\d' tests`), as lesson 8 asks.
- **Status:** fixed (unit 5: `within`, `hangMs` and `pastLongPress` in timing.ts; every literal bound in e2e, perf and chaos through them or `scaledTimeout`; signature `test-timeout-literal`)

#### R-554 ★ A screen or view opened in a spec has no opener that waits for its job; the class is fixed one FLAKY at a time
- **Reviewers:** T-2
- **Severity:** structural (lesson 1; three fixes of the same class in five days, each a `queueIdle` added at one site).
- **Confirmed by reading.**
- **Evidence:**
  - `cf5782ca` (`tests/e2e/trash.spec.ts:128`): the Trash reopened, its opening job redraws the rows, the long-press held a gone row; fixed by `await queueIdle(page)` after that one click. The six other `trashIcon(page).click()` in the same file (`:33`, `:52`, `:61`, `:83`, `:111`, `:144`) have no such wait; each is followed by an `expect`, which holds until a test acts on a row.
  - `5d8cbe8a` (`tests/e2e/sidebar-menu.spec.ts:82`): All tasks clicked, a right-click landed on the row going; fixed by one `queueIdle`. 18 sidebar-view clicks across the specs (`git grep -nP "sidebar\(page\)\.getByRole\('button', \{ name: /\^" tests/e2e/*.spec.ts`), none followed by `queueIdle`; 77 `${mod}+<digit>` view-key presses, one followed by it.
  - `fdb7c3e4` (`tests/e2e/repeat.spec.ts:41-43`): after an undo and `queueIdle`, the palette still read the old row: "the change signal can arrive after the queue is idle"; fixed by waiting for the row's ↻ at that one site. `tests/e2e/support/device.ts:70` says the opposite: `await todos.idle(); // the refresh the change signal posted (ADR 057)` is `syncedChange`'s whole promise that "the app has refreshed". One of the two is wrong (Q-T1).
  - The suite has one opener that waits: `goToApp`/`openApp` (`tests/e2e/support/fixtures.ts:59-63`, `:83-100`: the first row, then `queueIdle`). Every later screen change is each spec's own click or key; 26 of 83 specs call `queueIdle` at all.
  - B-152 (`docs/backlog.md`, the same Trash row, 2026-11-15) asked to "find what redraws the Trash's rows after it opens … before changing the test"; `cf5782ca`'s message names it ("the opening job draws the rows again") and changes the test, but doesn't name B-152, which is still in the backlog: **an entry closed without its commit** (the brief's "report any entry already closed without its commit").
- **Canonical:** openers in `tests/e2e/support/` as `goToApp` is one: `openTrash(page)`, `openView(page, name)` (by the sidebar) and `openViewByKey(page, n)`, `openSettings(page, section)`, `openHelp(page, page)`, each waiting for the screen's title and `queueIdle`; the specs call them. Whether a write's redraw is inside `idle()` is decided once (Q-T1) and written in `queue.ts`'s doc comment, and `syncedChange` and the specs follow it.
- **Migration:** add the openers beside `landmarks.ts`; rewrite the clicks and key presses (a mechanical sweep: `trashIcon(page).click()`, `sidebar(page).getByRole('button', { name: /^…/ }).click()`, `press(\`${mod}+[1-7]\`)`); settle Q-T1 and fix `device.ts:70`'s comment or the product; close B-152 naming `cf5782ca`.
- **Spec/ADR:** none; a backlog edit.
- **Guard:** signature `e2e-screen-open` over `E2E_SPECS`: `trashIcon\(.*\)\.click\(|name: /\^(Inbox|Today|Upcoming|Anytime|Someday|Logbook|All tasks|Settings)\b.*\.click\(|press\(\`\$\{mod\}\+[1-7]\`\)`, allowed `E2E_HELPERS`; `e2e-landmark` (`test-signatures.ts:72-83`) is the model. Lesson 1's guard (the reviewer reruns the sweep) didn't hold because each fix was committed as "a test's wait only" with `no-spec-change`, and a test-only commit gets no reviewer.
- **Status:** fixed (2026-11-25): the openers in `tests/e2e/support/screens.ts` (a click, a key, the phone's tap; a view by its name's start or, where that is shared, by its button's locator), the specs and the perf sweep moved onto them, signature `e2e-screen-open`; Q-T1 settled by reading: `idle()` covers a write's refresh (the storage tells its change before `mutate` resolves, `contract.test.ts`'s [SYNC-03] test), written in `queueIdle`'s comment, so `device.ts:70` holds; `fdb7c3e4`'s palette case most likely a render after the job, not a late change signal (not reproduced); B-152 was closed by cf5782c (R-587). three openings stay raw, with reasoned exceptions: `queue.spec.ts`'s two keys pressed behind a held queue (an opener's wait would wait on the hold) and `offline.spec.ts`'s ⌘, on the production build (no dev hooks to wait on); the openers wait for the opening job, not a title (an editor with changes asks first, and the test waits for the screen after the answer).

#### R-555 A full run on a machine that can't measure the budgets or record the snapshots passes, and the deploy gate takes it
- **Reviewers:** T-3
- **Severity:** structural (lesson 15: a premise never checked; the owner's second machine is such a machine).
- **Confirmed by reading; whether a deploy has gone out on such a run is not known.**
- **Evidence:**
  - `scripts/visual.ts:16-21`: off macOS (or on CI) the snapshots are skipped and an empty report is written, so the step passes. `tests/perf/budget.test.ts:8`, `:30-48` and `tests/perf/scan.test.ts:11`, `:38`: `it.runIf(onAppleSilicon)`, so `test:perf` passes elsewhere having measured nothing ("nothing prints them", `:5-6`). `tests/perf/browser.spec.ts:26`, `:58`, `:229`, `:248`, `:275`: `test.skip(!onAppleSilicon, …)`, so `perf:browser` passes. `tests/integration/objc-selectors.test.ts:129`: the shell's selectors unchecked without Xcode.
  - The run record has no field for what was skipped or where it ran beyond `machine: hostname()` (`scripts/test-impact/runlog.ts:20-58`); `passedFullRuns` keeps any full run with no failed step (`analysis.ts:261-266`); `deployGate` deploys on it (`scripts/lib/deploy-web.ts:93-106`), and `npm run testflight` shares the gate (`scripts/testflight.ts:22-23`). `docs/process.md` (A session, "Two machines") names the Linux VPS as a working machine with `verify:commit`. So a full run there passes with no snapshot compared, no budget measured, no selector checked, and the web app may deploy on it as "the full run of … passed".
- **Canonical:** a step that skipped its tests for the platform says so in the record (`steps[].skipped: 'platform'`, from an exit code or a marker line, as `judgedStepName` marks an unmeasured budget, `load-judge.ts:90-91`), `fullRunReport` prints it, and `deployGate`/`passedFullRuns` count only a run whose every step ran (or the override names the reason).
- **Migration:** `scripts/visual.ts` exits with a distinct code (or writes a marker) when it skips; `budget.test.ts`, `scan.test.ts`, `browser.spec.ts` fail-or-mark rather than silently pass off Apple Silicon (a `test.skip` is fine if the run record sees it: Playwright's JSON report has `skipped`; `resultsFromReport` already reads it, `runlog.ts:113-150`, so `perf:browser` needs only `E2E_JSON`; `test:perf` is Vitest and needs a reporter line); `passedFullRuns` takes a predicate.
- **Spec/ADR:** an amendment to ADR 205 (what "a full run passed" means on a machine that can't run all of it).
- **Guard:** a test of `deployGate` with a record whose `visual`/`test:perf` step is marked skipped (`tests/integration/deploy-web.test.ts`), and `scripts/test-impact/analysis.test.ts` for `passedFullRuns`.
- **Status:** fixed (2026-11-25): ADR 205's amendment as built (its *As built*); tests in `deploy-web.test.ts`, `analysis.test.ts` and `machine-reach.test.ts`.

#### R-556 ★ On iOS the export's fallback reports "saved" after an `<a download>` click the web view may ignore; the export in the native app is in no hand check
- **Reviewers:** S-8
- **Severity:** debt, ★ (a person would believe their backup exists). Suspicion (not tried on a device), the code path confirmed.
- **Evidence:** `apps/app/src/download.ts:38-54`: with no Save dialog (`host.saveDialog` is macOS only, `host.ts:68`), a finger opens the share sheet; if `canShare` is false or `share` rejects with anything but `AbortError`, `downloaded()` clicks an `<a download>` and returns `'saved'`, and the toast says "Exported all data" (owners row `docs/owners.md:46`: "the export's toast is shown only after `saveFile` answers saved"). Whether a Tauri iOS WKWebView honours `<a download>` is checked nowhere: `docs/runbooks.md:36-47`'s hand checks and ADR 207's *As built* never mention Export in the native app. `download.ts:6`'s comment ("the Tauri webview downloads it too") is a macOS-era remark.
- **Canonical:** the fallback answers `'failed'` (or a new `Saved` kind "not offered") when the host has no download the page can see succeed, and the toast says the file wasn't saved and how to get it (ADR 172 decision 6's share sheet); on the iPhone, the export tried once by hand and recorded.
- **Spec/ADR:** [UI-91], [EXP-01] (what the toast says when nothing was saved).
- **Guard:** `apps/app/src/download.test.ts` (if present; else a new one) with a host whose share refuses and no download: the answer isn't `'saved'`.
- **Status:** fixed (2026-11-26): the hand check on the Simulator (ADR 236's unit: the export's share sheet saves to Files, then "Exported all data"); the code: `Host.downloads` is false in the iOS app, where `saveFile` answers `unsaved` instead of a download click when the sheet doesn't open, and the toast says the export wasn't saved ([UI-91], D188); `download.test.ts`'s case. The export on the iPhone checked by the owner on build 2359 (2026-11-26): the sheet, the save, the toast

#### R-557 iOS lifetime: a queued job dies with the process, and a backup restored onto a new iPhone carries this device's identity (no decision)
- **Reviewers:** S-9
- **Severity:** debt (readiness list the brief asked for; each item's state). Confirmed by reading unless marked.
- **Evidence:**
  - **A queued job dies with the process.** `apps/app/src/runner.ts:95-131` keeps `queued`, `waiting` and `tail` in memory; nothing is written. ADR 233's guard (`apps/app/src/stuck-reload.ts:2-5,30-31`) stops the app's *own* reload while a job waits; iOS's kill isn't guarded, as B-180 (`docs/backlog.md:53`) notes.
  - **Kept typing** is itself an Evolu write made on `pagehide`/`visibilitychange` (`apps/app/src/state/typing.ts:85-87`, `page-life.ts:42-46`): a suspend before the worker commits loses it (B-77). Known; no new fact.
  - **Timers after a resume** (B-196): the wake's 20 s budget is a page `setTimeout` (`apps/app/src/state/wakes.ts:102`, `WAKE_SYNC_BUDGET_MS` `packages/core/src/wake-log.ts:65`); the shell's `END_SECONDS = 27` (`background.rs:27`) is the hard stop. A wake that loads the page cold ("the app loaded first, 3.4 s", ADR 232) leaves about 17 s for sync before the budget. Known (ADR 208's amendment); the reload path's `location.reload()` sites are three (`stuck-reload.ts`, Join and Erase through `apps/app/src/App.vue:149`, the service worker's `apply` through `main.ts:26`), only the first with ADR 233's "nothing could be lost" check; B-158's white page after a reload is still "watch for it".
  - **A restore to a new phone** (suspicion, worth a decision): Evolu's SQLite lives in the web view's storage under `<container>/Library/WebKit` (`docs/runbooks.md:40` deletes exactly that to simulate a clearing), with no backup exclusion anywhere (`isExcludedFromBackup`/`NSURLIsExcludedFromBackupKey`: nothing in `src-tauri/`), and the phrase's Keychain item is `kSecAttrAccessibleAfterFirstUnlock` (`apps/app/src-tauri/src/keychain_ios.rs:18,57-58`), not `…ThisDeviceOnly`: an iCloud or encrypted-Finder backup restored onto a new iPhone carries database, phrase and the account marks together, so two devices then hold one device's identity (the same Evolu owner, two devices writing as one). ADR 209 decides a *reinstall* (fresh install); no ADR decides a *restore*. [SYNC-21] and ADR 140 (where the phrase is kept) say nothing about backups.
  - **BGTask identifiers** match: `background.rs:93-95` builds `<bundle id>.refresh`/`.processing`, `Info.ios.plist:17-21` declares `$(PRODUCT_BUNDLE_IDENTIFIER).refresh/.processing`, so a fork's `CINNABAR_BUNDLE_ID` keeps them aligned. The morning summaries are 7 of `PLANNED_AT_MOST = 60` (`packages/core/src/reminders.ts:49-50,267`) under iOS's 64. The service worker is off in the native app (`host.ts:65`, `service-worker.ts:25-26`).
- **Canonical:** a decision (ADR) on restores: either the database and the shell's files excluded from backup and the Keychain item `ThisDeviceOnly` (a restored phone starts as ADR 209's fresh install, the phrase re-entered), or backups allowed and the restored copy told apart (Evolu's device id is the same, so this needs Evolu's view). The first matches ADR 209's reasoning.
- **Guard:** `tests/integration/tauri-config.test.ts` holds the plist/entitlement keys; the Keychain constant is one line in `keychain_ios.rs`, read by the reviewer.
- **Status:** decided (2026-11-26): ADR 234, accepted by the owner when shown: Evolu 8.27.2 stamps each session with a new random node ID (`Shared.js`' `createGeneration`; `Timestamp.js`' *Duplicate node IDs* names a restored phone), so a restored copy can't write as its original; a restore opens the account as it was, [SYNC-21] says so; its test of the real flow is `tests/sync/restore.test.ts` (2026-11-26: a database file copied and opened as a second replica, both editing one task at once through the test relay, converging with a third joined by the phrase, three node ids; with Evolu patched to one node id per database the replicas never converge); its hand check before Phase 7's exit. The other points are known and tracked: the queued job and kept typing (B-180, B-77), the wake's timers (B-196, ADR 208's amendment)

#### R-558 B-143 is now wrong: the page listens for a Tauri event, which only `core:default` permits
- **Reviewers:** A-1
- **Severity:** debt. Confirmed by reading.
- **Evidence:** `tauri-wakes.ts:6` imports `listen` from `@tauri-apps/api/event` and `:100` calls it for `background-wake-ended`, which the shell emits (`background.rs:190`). Tauri grants `listen` through `core:event:allow-listen`, which the app holds only through `core:default` (`capabilities/default.json:6`). `docs/backlog.md:61` (B-143) says "no JS uses its window, menu, tray, path or event permissions (only `invoke` and the notification plugin's JS)" and plans to drop `core:default`. That was true when written (2026-11-13); ADR 208's second amendment added the listener after. Dropped as B-143 says, `listen` would reject; `state/wakes.ts:232-236` logs the failure and still installs `onWake`, so wakes would run but the page would never hear iOS end one: a wake iOS expires would go on writing lines in its name and planning (what `wakeEnded`, `:174-178`, prevents), silently, on every device. `tauri-permissions.test.ts` covers only the notifications capability (`:34-45`), so no check would catch it.
- **Canonical:** the capability lists exactly what the page uses, derived: `core:event:allow-listen` (and whatever else `@tauri-apps/api/*` imports need) in a capability of its own, `core:default` gone, as B-143 intends.
- **Steps:** (1) rewrite B-143: "replace `core:default` with the core permissions the page's `@tauri-apps/api` imports need, today `core:event:allow-listen`"; (2) extend `tauri-permissions.test.ts` to read the page's imports from `@tauri-apps/api/event` (and `core`'s `invoke`, which needs none) and require each one's permission in a capability, as it does for the plugin; (3) do B-143 with that test in place.
- **Spec or ADR:** none.
- **Guard:** the extended `tauri-permissions.test.ts` (a test built from the catalogue of imports, lesson 8's form).
- **Lesson:** 13 (a finding parked on a backlog entry whose premise changed). The backlog entry held, but nothing re-checks an entry's premise when the code it describes changes; the test above is that check.
- **Status:** half fixed (bc5cbdf6: tauri-permissions.test.ts derives the core permissions from the page's imports; B-143 rewritten); dropping core:default stays B-143, which needs a Mac build and the hand checks

#### R-559 The page shown again has three owners of "how long it was hidden" and two probes of the database
- **Reviewers:** A-2; S-16's third point (ADR 232 decision 4's "one message") joins it
- **Severity:** debt. Confirmed by reading.
- **Evidence:** ADR 233 decision 1 says the reload uses "the probe of ADR 223's second amendment"; as built there are two: `resume-probe.ts:208` sends `opened.ping` at each showing (`App.vue:273-274`), and `stuck-reload.ts:80` sends `d.ping()` at each showing (`App.vue:249-255`), each with its own timers and its own copy of the page's life. Three modules compute the hide's length from their own `hiddenAt`: `resume-probe.ts:249-251,167`, `stuck-reload.ts:63-72`, `job-measure.ts:66,97-104`. `page-life.ts:46` fires `hidden` twice per hide (`pagehide` after `visibilitychange`, its comment: "its listeners run twice and keep the same"), so each listener must de-duplicate itself: `stuck-reload.ts:63-64` does with `visible`; `state/typing.ts:86-90` posts "Keep what is typed" twice; `state/wakes.ts:239-241` asks the shell twice (`ask_if_none`'s check makes it harmless: the owner's log of build 2217, 2026-11-25, shows one `asked` per kind at each hide). The rule "a hide counts once" is a habit each listener follows (lesson 4), not something page-life gives.
- **Canonical:** `page-life.ts` is the one owner of the page's life ([UI-90] ADR 175 decision 1, `docs/owners.md:94`): it de-duplicates a hide, and gives each showing its `hiddenMs`. One showing's probe (one ping, one wall-clock sample) feeds both the trace's first database sample and the reload's `answer`; `resumeTrace` and `stuckReload` take the ping's promise and `hiddenMs` from it instead of sending their own.
- **Steps:** (1) `PageLife.onShown(listener: (showing: { hiddenMs: number | null }) => void)`, `onHidden` fired once per hide (the `pagehide` second word swallowed there); drop `visible` from `stuck-reload.ts` and the `hiddenAt` copies from `resume-probe.ts`'s `pageLife` and `job-measure.ts` (the measure takes `hiddenMs` from the showing); (2) one `probeOnShown(opened.ping)` in the app that pings once per showing and hands the same promise to both; (3) `stuck-reload.test.ts:172`'s double-hide case moves to `page-life.test.ts`.
- **Spec or ADR:** ADR 233's "As built" names the one probe; no spec change.
- **Guard:** signature `page-life-listener` (`scripts/arch/host-signatures.ts:16`) already stops a second `visibilitychange` listener; extend it to `hiddenAt`/`hiddenMs` computed outside `page-life.ts` (a `hidden.*At` assignment in a `visibilitychange`/`onHidden` callback), and a test that a showing after two hide events sends one ping.
- **Status:** fixed (2026-11-26): `page-life.ts` tells a hide once and each showing its `hiddenMs` (`hiddenAt()` too); one probe a showing (`showing-probe.ts`), read by the trace and the stuck check, wired in `follow-showings.ts`; the stuck check's, the trace's and the job measure's own hide times gone (the measure reads `hiddenAt()`, a hide going on at a job's end too); a page loaded hidden times no hide until it has been shown; signature `hide-time-copy`; the double-hide test in `page-life.test.ts`.

#### R-560 The device's label, which signs every write, has two writers: core's and the app's
- **Reviewers:** A-3
- **Severity:** debt. Confirmed by reading.
- **Evidence:** `packages/core/src/device.ts:75` `renameDevice` sets `ctx.device` after writing the label; `store-start.ts:118` `followDevice` sets `d.core.device = d.state.settings.device = label` itself, inside a job, from `readLocal(DEVICE_LABEL)`. `store-connect.ts:83` sets `state.settings.device` a third way, from `renameDevice`'s return. `core.device` is what §4 rule 9 calls "signed by this device" (undo reverts only rows this device signed), so the value is core's to own; the app has a second path to it (lesson 7).
- **Canonical:** core owns setting `ctx.device`: `renameDevice` for a rename, and a `followDeviceLabel(local, ctx): Promise<string | undefined>` (or `applyDeviceLabel`) that reads the kept label and sets `ctx.device`, which `followDevice` calls; the app sets only its `state.settings.device` copy from the returned value, in both places.
- **Steps:** add the core function beside `renameDevice` with a unit test; `store-start.ts:116-121` and `store-connect.ts:83` call it; `core.device` becomes read-only to the app (a `readonly device` on the context the app gets, or a setter only core's module calls).
- **Spec or ADR:** none ([DATA-09] already says the label is this device's).
- **Guard:** the type (a `readonly device` on `CoreContext` as the app sees it), else a signature `core-device-assignment` on `\.device\s*=` outside `packages/core`.
- **Status:** fixed (unit 4: core's `followDeviceLabel`; signature `core-device-assignment`)

#### R-561 The iOS shell is wired in `App.vue` three times, and the dev build's wake log reaches only one of the three
- **Reviewers:** A-4
- **Severity:** debt. Confirmed by reading.
- **Evidence:** `App.vue:151` `wakeShell = deviceWakes(props.host) ?? devWakes(...)`, `:250` `deviceWakes(props.host)` again for the stuck reload, `:273` again for the trace: three `tauriWakes()` objects (`tauri-wakes.ts:80-102`), sharing module state only through `written` and `startLine` (`:63,76`). `started()` is asked by two callers (`App.vue:241`, `state/wakes.ts:211`), de-duplicated by `startLine ??=`. A dev build's `?wakes=memory` (`dev-wakes.ts:54-58`) reaches the store's diagnostics but neither the stuck reload nor the trace, so Help → Diagnostics in a browser never shows a `stuck` or `shown` line and no end-to-end test can.
- **Canonical:** one `WakeShell | null` per page, made once (`deviceWakes(host) ?? devWakes(...)`) and handed to the store, the stuck reload and the trace alike; the dev shell is the same shape, so the reload and the trace run in a dev build too (the reload against a page that can't stall is harmless: the ping answers).
- **Steps:** `App.vue:250,273` take `wakeShell`; `deviceStuckReload`'s and `deviceResumeProbe`'s `wakes` parameter becomes the one shell; `App.vue:241`'s early `started()` stays (its reason: before the storage opens), `logStart`'s stays as the "first to ask" (`tauri-wakes.ts:75`).
- **Spec or ADR:** none.
- **Guard:** signature: `deviceWakes(` called more than once in a file; or `deviceWakes` made private to a module that returns the one shell.
- **Status:** fixed (2026-11-26): `App.vue`'s one `wakeShell` (the dev build's too) goes to the store, the trace and the stuck check; `deviceWakes` returns the page's one shell to every caller, so a second wiring can't make a second shell.

#### R-562 The declared oldest iOS (15.0) was never measured, and sits below web features the page uses unguarded
- **Reviewers:** A-5; Q-S6 joins it
- **Severity:** debt (a person on iOS 15.0–15.3 would get a white page; such devices are rare, as iOS 15 ends at 15.8). The use is confirmed by reading; the exact floor is a suspicion.
- **Evidence:** `scripts/lib/tauri-config.ts:52-53` and `tauri.ios.conf.json:5` declare `minimumSystemVersion: '15.0'`, with the comment "the storage spike (unit 2) may raise it"; ADR 207 decision 1 says the minimum is "the lowest the spike proves the storage on, never under 15", and ADR 207's unit 2 notes "The minimum iOS stays 15.0 until then" (the pressure test later dropped by ADR 211), so it was never set from a measurement. `main.ts:14` calls `navigator.locks` and `crypto.randomUUID()` before anything is drawn; `page-life.ts:34` calls `locks.request`; Evolu's web build uses Web Locks and OPFS sync access handles (`node_modules/@evolu/common/dist/src/LockManager.js`, `@evolu/sqlite-wasm/dist/src/SahPool.js`). WebKit gained Web Locks and `randomUUID` in 15.4 (my knowledge, not measured). On 15.0–15.3 `main.ts` throws before `createApp`: no [UI-73] message, a white page. The App Store offers the app to every device at or above the declared minimum.
- **Canonical:** the declared minimum is the oldest iOS the app is known to start on, measured on a Simulator of that version (a few minutes: `tauri ios build --debug --target aarch64-sim`, `simctl` with an older runtime), and the config's comment names the measurement.
- **Steps:** (1) measure on the oldest Simulator runtime Xcode offers at or below 16.4; (2) set `minimumSystemVersion` to the lowest that starts (15.4 at least; 16.4 if the OPFS pool needs it); rerun `tauri ios init` (the test at `tauri-config.test.ts:89` holds the project to it); (3) ADR 207 decision 1's note.
- **Spec or ADR:** ADR 207 decision 1, an amendment with the measured floor.
- **Guard:** none can see it without a device; a reviewer item on `tauriIosConfig` ("the floor names its measurement"), and `tauri-config.test.ts` holding the comment's version to the config's.
- **Status:** fixed (2026-11-26): not measurable here (Xcode 27 runs no iOS 15 or 16 Simulator); by reading the page needs 16.4; the owner chose the oldest of the last few years, so the minimum is iOS 17.0 (ADR 207's amendment), the config's comment saying how it was chosen, `tauri-config.test.ts` holding the Xcode project to it

#### R-563 The log's "no user text" promise (ADR 232 decision 7) is guarded by a brand and a comment naming a test that doesn't exist
- **Reviewers:** C-1
- **Severity:** debt (a privacy claim in a log the owner copies to support; no data loss).
- **Evidence:** `packages/core/src/log-detail.ts:5-6` says the makers' string inputs "are the code's own words … which the marker test holds (`diagnostics-privacy.test.ts`)". No such file exists (`find`/grep over `packages`, `apps`, `tests`: none; no test imports `logDetail` or names "privacy"). The only guard is the signature `log-detail-brand` (`scripts/arch/signatures.ts:794-806`), which stops an app module *branding* text, not a core line-maker *taking* free text. The free-string inputs today: a job's `name` into `busyDetail` (`wake-log.ts:186-194`), which is a command id (`apps/app/src/state/commands.ts:417,434`), a `post(...)`'s hand-written name (`state/wakes.ts:268,274`) or `` `Palette ${pick.kind}` `` (`apps/app/src/state/pickers.ts:90`, `kind` a code word); each step `label` into `BusyJob.steps` (`apps/app/src/job-measure.ts:123-154`, fixed words and counts); Evolu's event names (`storage/evolu/events.ts:17-21`, the first console argument). All clean today, by reading alone; a `post` named with a view's or task's title would reach the log unseen.
- **Canonical approach:** make the job's name a type the registry and a small catalogue make (a branded `JobName`: a `CommandId`, or one of the queue's fixed names), and type `measure.timed`'s label the same way, so the three string inputs become code words by construction; then the comment names the type, not a test.
- **Migration:** add the brand in core beside `LogDetail`; `enqueue`/`post`/`timed` take it; the call sites compile or are fixed; delete the sentence in `log-detail.ts:5-6`.
- **Spec/ADR:** none new; ADR 232 decision 7's guard line names the type.
- **Guard:** the type (first in order); failing that, a test that walks every `post(`/`enqueue(` call site and refuses an interpolated name.
- **Lesson:** 11 (a safety claim without a test of the real flow): the brand was taken as the test; the test the comment promised was never written, and nothing checks that a comment's named test exists.
- **Status:** fixed (unit 3: a job's name is the runner's `JobName`, a step's label `CodeWords`; free text doesn't compile, a type test holds it)

#### R-564 Erasing a syncing device keeps the account on the relay and the other devices by design, but no test of the real flow proves it
- **Reviewers:** M-1
- **Severity:** debt (a data-safety claim, [CMD-53], with no sync test: CLAUDE.md rule 5). Confirmed by reading.
- **Evidence:** [CMD-53] (`docs/spec/commands.md:81`) and [UI-93] (`docs/spec/ui.md:124`) promise "Nothing is undone or synced: the relay and other devices keep the old account". The code holds it by construction: `eraseAccount` (`apps/app/src/storage.ts:216-246`) opens a new account (`openEvoluWeb` with no phrase), seeds it, carries this device's local values, disposes the old instance and deletes its files (`deleteDatabaseFiles`, `packages/storage/src/evolu/delete.ts`), then keeps the new phrase: no write reaches the old account, and Evolu syncs writes only, so files removed locally are never sent. No Evolu reset (`resetAppOwner` or the like) is called anywhere (`git grep`), and the relay has no erase. But the four tests in `tests/e2e/erase.spec.ts` (`:116,151,163,182`) all run with no relay, and `tests/sync/` has none: nothing erases a syncing device and then checks that a second replica, and the same phrase joined again, still hold every task.
- **Canonical:** the claim proven on the real flow: two replicas on the sync harness (or two pages and the test relay end to end), one erased, the other's rows unchanged after a quiet window, and a join with the old phrase restoring them.
- **Steps:** one end-to-end test in `tests/e2e/erase.spec.ts` with the test relay (`syncedChange`'s machinery), naming [CMD-53].
- **Spec or ADR:** none.
- **Guard:** the test itself; lesson 11's guard (§4 rule 10's coverage) counts core operations only, and the erase is the app's, so a reviewer item: "a sentence in the spec promising what other devices keep has a test with a relay".
- **Lesson:** 11 (a safety claim without a test of the real flow).
- **Status:** fixed (unit 6: erase.spec.ts erases a syncing device; another device keeps every task and writes on, and a third joining the old phrase finds them all on the relay; fails when the account loses a task, tried). Its guard is that test; the reviewer item it proposed is a process change, for the owner's yes (CLAUDE.md rule 11)

#### R-565 Owner values outside the allowed files: two ADR decisions, `docs/archive/`, three review records; and setup-specific wording in the spec and `product.md`
- **Reviewers:** S-5
- **Severity:** debt (the open-source fixed point). Confirmed by reading.
- **Evidence (must move or be reworded):**
  - `docs/adr/136-phones-before-the-agent.md:16,20` (inside `## Decision`): the web app "at `app.cinnabar.app`"; `docs/adr/137-sync-on-a-device.md:35` (decision 12): the default relay "then `wss://sync.cinnabar.app`". The fixed point allows the owner's values in an ADR's *context* only. (ADR 147's `:11` names the zone in its Context: allowed.)
  - `docs/archive/progress-2026-10.md:421,429,432`: `git@github.com:sagarbehere/cinnabar.git`, "Contabo, Ubuntu 24.04 … user `dev`, `~/cinnabar`", `/Users/sagar/experiments/finzytrack`; `docs/archive/2026-11-10-repeat-engine-spike.md:13,14,93-97`: `/Users/sagar/experiments/cinnabar/…` and a Claude scratchpad path; `docs/archive/IMPLEMENTATION_BRIEF.md:3` "Owner: Sagar Behere". `docs/archive/` is not in the allowed list.
  - `docs/reviews/2026-10-20-architecture-review.md:1030,1033`, `2026-10-20-decisions.md:773-785`, `2026-10-20-delegated-decisions.md:172`: the tailnet suffix `.ts.net` and `app.cinnabar.app`, quoted while recording the earlier sweep.
  - Setup wording in docs that must "work for any setup": `docs/product.md:11` "Hermes, on the owner's VPS"; `docs/spec/agent-api.md:8` "a Node service on the owner's VPS"; `docs/spec/sync-security.md:42` ([SYNC-10] "self-hosted on the VPS"), `:56` ([SYNC-13] "the owner's mnemonic"). No address, so judgement: ADR 196 already made the agent "one program for any MCP client on its machine".
- **Not findings (checked):** the bundle id `com.codemastery.cinnabar` is ADR 029's permanent default with one owner (`packages/core/src/app-info.ts:8`), generated into `tauri.conf.json:5` by `npm run gen`, and a fork's override for release builds `CINNABAR_BUNDLE_ID` (`scripts/lib/tauri-config.ts:63-71`, tested `tests/integration/tauri-config.test.ts:182-188`); `packages/filter/LICENSE:3` and `Cargo.toml:5` carry the owner's name as copyright and author, which is attribution; `iPhone18,2` and `mac-studio` are example model names.
- **Canonical:** the two ADR decision lines reworded to "the build's web address" / "the hosted relay's address, when one exists" (the values in `docs/runbooks.md`); `docs/archive/`'s three files either added to the allowed list in CLAUDE.md's fixed point (they are history, "not required reading") or scrubbed; the 2026-10-20 review records' quotes reduced to "the owner's tailnet host" and "the owner's domain"; `product.md:11`, `agent-api.md:8` and the two [SYNC-] lines say "a VPS the person runs".
- **Guard:** the fixed point's own check: a test in `tests/integration/` (or `docs:check`) that greps the repository outside the allowed files for a list of the owner's values kept *outside the repository* (an ignored file, e.g. `~/.cinnabar-private-terms`), skipping when the file is absent; `docs/process.md` names it. A hand list in the repo would itself be the leak, so the list lives outside.
- **Status:** fixed: the records unit (ADR 136's and 137's decision lines, product.md, [SYNC-10], [SYNC-13], agent-api.md); `docs/archive/` and the review records by Q141 (the owner, 2026-11-25: history may hold the owner's values), now in CLAUDE.md's fixed point

#### R-566 The relay's and the web app's READMEs can't be followed end to end by a stranger: the first install fails on `--relay`, the deploy gate is undocumented, the port must be hand-added
- **Reviewers:** S-6
- **Severity:** debt (the open-source release). Confirmed by reading.
- **Evidence:**
  - `infra/relay/README.md:16`'s one-liner passes `--relay wss://<public address>`; on a first install there is no tunnel or proxy yet, and `scripts/deploy-relay.ts:34-36` throws "the public /version: no answer" after a successful install. The README's "A public address" section comes after.
  - `infra/relay/README.md:9,46` say the settings file holds the port (`CINNABAR_RELAY_PORT`), but `install.sh:41-47`'s template writes only `OWNERS` and `MAX_OWNER_BYTES`.
  - `infra/web/README.md:25` names the deploy's refusals as main/committed/pushed; `scripts/deploy-web.ts:28-29` and `scripts/lib/deploy-web.ts:78-116` (`headDeployGate`) also refuse a commit with no passing full run in *this machine's* run log unless `--without-full-run "<reason>"`: a stranger's first deploy fails with words the README doesn't have.
  - `infra/relay/README.md:16` `--port <n>` changes only the server-side check URL (`scripts/lib/deploy-relay.ts:37-39,86-90`), not the listening port; `README.md:51` "prints the three commands" against `tunnel.sh:30-33`'s four. `README.md:60`'s example `"evolu":"8.27.2"` drifts with each upgrade and no test reads it. The deploying machine's prerequisites (`rsync`, `ssh`, `npm ci`, sudo on the server) aren't stated.
- **Canonical:** the READMEs as the scripts behave: first install without `--relay`, then the address; the deploy gate and its override in both READMEs; `install.sh`'s template writes `CINNABAR_RELAY_PORT=4000`; `--port`'s sentence says what it checks.
- **Guard:** `tests/integration/deploy-relay.test.ts` / `deploy-web.test.ts` already hold the scripts' flags: add a case that every flag the script's `arg()` reads is named in its README (the READMEs are files the tests can read), as `docs:check` reads paths.
- **Status:** fixed (2026-11-26): the relay's README: the first install without `--relay`, then the address; what `--port` does and doesn't; the four commands `tunnel.sh` prints; the version's example names the pin instead of a number; the deploying machine's and the server's prerequisites; `install.sh`'s settings template writes `CINNABAR_RELAY_PORT=4000`. The web README: the deploy's full-run gate and `--without-full-run`; guard: `tests/integration/deploy-readmes.test.ts`, every flag the deploy scripts read (from their code) named in their README

#### R-567 Launch items with no owner in the repository: no `PrivacyInfo.xcprivacy`; the export-compliance claim rests on one decision; the App Store listing's facts are outside the repo
- **Reviewers:** S-7
- **Severity:** debt (App Store review). Confirmed absent by `find`; whether required is a suspicion for the owner to settle.
- **Evidence:** no `PrivacyInfo.xcprivacy` anywhere (`find . -name PrivacyInfo.xcprivacy` outside `node_modules`: empty). `apps/app/src-tauri/Info.ios.plist:6-7` sets `ITSAppUsesNonExemptEncryption=false` for an app whose whole point is end-to-end encryption (Evolu): the claim rests on the standard-algorithms exemption decided in Q131 / ADR 207 decision 7 (`207:40`), and the yearly self-classification report that exemption can carry is mentioned nowhere. The listing's category and age rating are App Store Connect's; `tauri.conf.json:25` says `Productivity` for macOS. The texts and privacy answers are in `~/cinnabar-launch/` (`docs/progress.md:23`), outside the repository: fine for the owner's values, but a fork has nothing to start from.
- **Canonical:** the owner checks Apple's current required-reason list against what the app's Rust and WebKit touch (`shell_files.rs:13-33` reads and writes files; `background.rs:604-610` reads `isLowPowerModeEnabled`/`thermalState`) and adds a manifest if any applies, kept in `apps/app/src-tauri/` and merged like `Info.ios.plist`; a line in ADR 207's *As built* on the encryption answer and its report; a fork-neutral checklist of the listing's facts in `docs/` (what the app collects: nothing; what the relay sees: ciphertext and an owner id).
- **Guard:** `tests/integration/tauri-config.test.ts` holds the plist's keys once the owner decides.
- **Status:** the manifest fixed (2026-11-26, the owner's yes after the draft, `docs/reviews/2026-11-26-required-reason-apis.md`): `PrivacyInfo.xcprivacy` in the app's bundle, the file-timestamp category with C617.1, no tracking, nothing collected; held by `tauri-config.test.ts` (ADR 207's *As built*). Left for the launch: the encryption answer's line and the listing's checklist

#### R-568 Three ADRs disagree with the code or themselves: ADR 231's As built (the joining), ADR 224's heading, and a comment's quoted line
- **Reviewers:** S-16; its third point moved to R-559
- **Severity:** debt (ADR agreement; the wake code is the launch's riskiest). Confirmed by reading.
- **Evidence:**
  - `docs/adr/231-…md:42` (*As built*): "a refresh wake that comes while a processing wake runs ends the processing one as unsuccessful, writing 'a new wake came before the last one ended'". ADR 232 decision 3 and `apps/app/src-tauri/src/background.rs:73-74,196-199,229-254` instead *join* the new task to the running wake (`joined`, "told as it is told"). No amendment note in 231.
  - `docs/adr/224-…md:3` Status accepted; `:28` heading `## Decision (proposed)`.
  - ADR 232 decision 4 ("one message to the database worker, no extra worker") against two probes on each showing after a long hide: `apps/app/src/resume-probe.ts:294` (`opened.ping`, the `shown` line) and `apps/app/src/stuck-reload.ts:81` (`d.ping()`, ADR 233's `stuck` line). [UI-113] describes both lines, so spec and code agree; the ADR's claim is stale and the two pings could be one read shared by both lines.
  - Comment drift: `packages/core/src/stuck-database.ts:33` quotes the line as "; reloaded", the code at `:41` and [UI-113] say "; reloading".
- **Canonical:** an amendment note in ADR 231's *As built* pointing at ADR 232 decision 3; ADR 224's heading; ADR 232's decision 4 amended ("one ping per showing, shared by the `shown` and `stuck` lines") and `stuck-reload.ts` taking `resume-probe.ts`'s answer (or the reverse), so the database is asked once.
- **Guard:** `docs:check` could refuse `## Decision (proposed)` under an accepted Status (one regex); the shared ping is held by `stuck-reload.test.ts`'s count of pings.
- **Status:** fixed (the records unit: ADR 231's As built, ADR 224's heading; unit 3: the stuck line's comment); its third point, ADR 232 decision 4's one ping, is R-559's

#### R-569 Six `location.reload` sites, one with ADR 233's "nothing could be lost" check; the update's reload is the one where an unconfirmed write could go
- **Reviewers:** S-17
- **Severity:** debt. The sites confirmed by reading; the loss a suspicion.
- **Evidence:** `apps/app/src/stuck-reload.ts:120` (guarded: a queued job, input since the showing, something open, the page hidden, `unconfirmedWrites`); `apps/app/src/storage.ts:141` (another window joined or erased: by ADR 167 decision 5, the account under it changed), `:151` (after Join, the person confirmed, *Export first* offered), `:190` (`not-erased` news); `apps/app/src/service-worker.ts:60,62` (*Reload to update*, through `leaveEditor`, `apps/app/src/state/updates.ts:26`, which asks only about the view editor's draft). Every reload relies on `pagehide` (`page-life.ts:46` → `keepTyping`) for typed text; only the first checks `unconfirmedWrites` (`packages/storage/src/evolu/adapter.ts:52-55,81,185`). The update's reload is a browser-only path (`host.updates`), where Evolu's worker is shared across tabs, so the risk is small; the join and erase change the account, so the check doesn't transfer.
- **Canonical:** one `reloadWhenSafe(reason)` in the app (the owner `stuck-reload.ts` already composes the guards as `reloadGuards`), which the update's reload calls too, waiting for `unconfirmedWrites` to empty (a bounded wait, then reload anyway with a line); the join and erase named as the exceptions beside it.
- **Guard:** signature `location-reload-outside-owner` (as `page-life-listener` holds its listeners), the two account-changing sites excepted by name.
- **Status:** fixed (2026-11-26): `apps/app/src/reload.ts` is the one `location.reload` (signature `location-reload-outside-owner`); *Reload to update* waits for this window's unconfirmed writes, at most 3 s, then reloads and says how many waited ([UI-81]'s line, `whenWritten`); the stuck check keeps its own count (ADR 233), and a join or an erase reloads onto another account through the same `reloadPage`, as the module's header says.

#### R-570 `docs/owners.md`: stale rows (the page's life, `enqueueOrThrow`, the runner's counts), a value with no owner, about fifteen modules with no row
- **Reviewers:** S-18, A-7; A-7 joined
- **From S-18** (`docs/owners.md`: two rows stale, one value with no owner, and about fifteen modules with no row):
  - **Severity:** debt (rule 1 relies on the map). Confirmed by grep and reading.
  - **Evidence:**
    - Row "The page's lifecycle" (`docs/owners.md:94`) lists what hears `onShown`/`onHidden` and omits `apps/app/src/stuck-reload.ts:63,69`, `apps/app/src/resume-probe.ts:249,253` and `App.vue:326`'s `onWindowFocus`.
    - Row "State on one device only" (`:67`) lists each value's owner; `DETAILED_TIMING` (`packages/core/src/wake-log.ts:418`, written at `apps/app/src/state/wakes.ts:223`) is in no row (`grep -c DETAILED_TIMING docs/owners.md` = 0).
    - Row "Running work in order" (`:89`) doesn't name `queuedSoFar`/`oldestWaiting` (the runner's, read by `stuck-reload.ts:31-32`) or the store's `reloadGuards` (`App.vue:251`); row "iOS's background wakes" (`:44`) names `slowJobLogger` twice.
    - Modules whose basename is in no row and that read as concepts: `packages/core/src/export.ts` (the export format and the import's words, [EXP-*]), `packages/storage/src/schema.ts` and `evolu/schema.ts` (the physical schema; row `:73` covers core's `tables.ts`), `packages/storage/src/evolu/node.ts` (the Node replica), `packages/core/src/quick-filter.ts` + `apps/app/src/state/quick-filter.ts` (ADR 030, [UI-59]), `apps/app/src/state/panes.ts`, `apps/app/src/state/folding.ts` (ADR 188's app half), `packages/ui/src/logic/qr-scan.ts` (ADR 171; row `:79` names `qr.ts` only), `packages/core/src/view-branch.ts` ([VIEW-17]), `packages/core/src/creating-help.ts` and `filter-help.ts` (Help pages; row `:76` covers removing-help only), `apps/app/src/state/chrome.ts`, `apps/app/src/state/tag-list.ts`, `apps/app/src/state/property-settings.ts`, `packages/ui/src/logic/property-options.ts`, `packages/core/src/updated-by.ts`, `packages/core/src/busy.ts` ([UI-92] words). Helpers of owned concepts (store-*.ts, entry-keys.ts, builtin-chips.ts whose `builtinChips` row `:56` names under `view-chips.ts`, …) need a mention, not a row.
  - **Canonical:** rows for the export format, the physical schema, the quick filter, the panes, the scanner, Help's pages; the three stale rows brought up to date.
  - **Guard:** `docs:check` already checks paths exist; add the reverse: every `*.ts` module under `packages/core/src`, `apps/app/src/state` and `packages/ui/src/logic` (not tests, barrels or files listed as helpers) is named in some row, with a named allow-list of helpers. The list is derived from the tree, not written by hand.
- **From A-7** (`docs/owners.md` says `enqueueOrThrow` is start-up's alone; the wake uses it too):
  - **Severity:** minor. Confirmed by reading.
  - **Evidence:** `docs/owners.md:89` "`enqueueOrThrow` (start-up's alone)"; `runner.ts:28-31` "the store's start-up"; `state/wakes.ts:158` `d.enqueueOrThrow(d.plan, 'Plan reminders as iOS woke the app')`, so the wake's `catch` (`:162-166`) logs the plan's failure to the wake log and tells iOS, a reasoned second user (a failed plan toasted would reach no one in the background).
  - **Canonical:** the row and the doc comment name both users and the reason (an error that must reach a caller with no screen).
  - **Steps:** edit the row and `runner.ts:28-31`.
  - **Guard:** none needed; the reviewer.
- **Status:** fixed (2026-11-26): the rows (the records unit; B-143 rewritten for R-558); `runner.ts`'s comment names both users of `enqueueOrThrow` and why; the reverse check (accepted by the owner, 2026-11-26): `docs:check` fails on a product module (`apps/app/src`, `packages/*/src`, but tests and stories) that no row names, and on an excuse that no longer holds; the four package barrels its only exceptions (`UNNAMED_MODULES`); the 95 modules it found named in their concepts' rows, and a row for `core/properties.ts`

#### R-571 "Another device's" signer and the signed tables are decided three ways in the test helpers
- **Reviewers:** T-4
- **Severity:** debt (lesson 3: callers copied an owner they couldn't reach).
- **Confirmed by reading.**
- **Evidence:** core's owner: `OTHER_DEVICE = 'other-device'` and `isSigned(table)` from the catalogue (`packages/core/src/testing.ts:288`, `:329`; `tables.ts`). The e2e helper derives the signed tables itself, `Object.keys(SCHEMA).filter((table) => 'updated_by' in SCHEMA[…])` (`tests/e2e/support/device.ts:33`), and writes the literal `'other-device'` (`:61`); `tests/e2e/support/perf.ts:253` writes the literal again, in a raw `mutate` that also builds a done copy by hand (`:250`, `repeat_of: series!.id` with an ordinary id, "malformed on purpose"), which `done-copy-by-hand` (`test-signatures.ts:104-117`) can't see because the columns are built two lines above the write (its named blind spot) and no `arch-exception` says so. `packages/core/src/tx.test.ts:331` has the literal too (an allowed file of `test-storage`, but not of this fact).
- **Canonical:** `OTHER_DEVICE` and `isSigned` from `@cinnabar/core/testing` in `device.ts` and `perf.ts` (both already import core modules); `perf.ts:245-255`'s copy takes `arch-exception(done-copy-by-hand)` with its reason, or the copy's row is built by `doneCopyStored`'s rule exported for the page (it can't run in the page; the exception is the honest answer).
- **Guard:** signature `other-device-literal`: `'other-device'` over `TEST_FILES` and `TESTS_TS`, allowed `packages/core/src/testing.ts`; `'updated_by' in` over `tests/**`, allowed none.
- **Status:** fixed (2026-11-26): `OTHER_DEVICE` beside `isSigned` in core's `tables.ts` (`testing.ts` re-exports it), so the end-to-end helpers read both without core's test support: `device.ts` takes the signed tables and the signer from them, `perf.ts` the signer, and its hand-made done copy carries `arch-exception(done-copy-by-hand)` with its reason; `tx.test.ts` names `OTHER_DEVICE`; signature `other-device-literal` (the literal, and `'updated_by' in`)

#### R-572 Two "is this process alive" helpers in the scripts, with different answers to an unexpected error
- **Reviewers:** T-5
- **Severity:** debt (lesson 15; owners row 128: script helpers live in `scripts/lib/`).
- **Confirmed by reading.**
- **Evidence:** `scripts/test-impact/tier-lock.ts:66-73` `processAlive(pid)`: `kill(pid, 0)`, `EPERM` → true, any other error → false. `scripts/lib/temp-dir.ts:48-58` `isRunning(pid)`: the same call, `EPERM` → true, `ESRCH` → false, anything else thrown. Both decide whether a lock or a run folder was left by a dead process; a broken `kill` reads as "dead" in one and fails in the other.
- **Canonical:** `isRunning` in `scripts/lib/temp-dir.ts` (or a `scripts/lib/process.ts` both import), the throwing one (a broken call is never "the run is gone"); `tier-lock.ts` imports it.
- **Guard:** signature `process\.kill\(\s*\w+\s*,\s*0\s*\)` over `scripts/**`, allowed the owner (jscpd's 8-line floor can't see a 7-line function).
- **Status:** fixed (2026-11-26): `tier-lock.ts` asks `isRunning` (`scripts/lib/temp-dir.ts`), which throws on an unexpected error rather than reading it as gone; signature `process-alive-copy`

#### R-573 Evolu is opened by hand in nine test files, disposed four ways
- **Reviewers:** T-6
- **Severity:** debt.
- **Confirmed by reading.**
- **Evidence:** `openEvoluNode({ appName, dir: tmpdir(), memoryOnly: true, … })` in `packages/storage/src/contract.test.ts:30`, `evolu/open.test.ts:11,22,33,41`, `indexes.test.ts:25`, `tests/integration/evolu-adapter.test.ts:40`, `evolu-write-failure.test.ts:28,56,84`, `local-state-lock.test.ts:16`, `tests/sync/sync-status.test.ts:33,88`, beside the owners `packages/core/src/testing.ts:125` (which registers the dispose on the global `tests/setup/close-evolu.ts` reads) and `tests/sync/harness.ts:77`. The disposals: the global (`testing.ts:116-127`), `onTestFinished(opened.dispose)` (`local-state-lock.test.ts:17`), `afterEach` with a module variable (`sync-status.test.ts:23-29`), and whatever each storage test does. `dir: tmpdir()` is passed to an in-memory database at every site (unused with `memoryOnly`, or a stray write outside the run's folder: whichever it is, decided once).
- **Canonical:** one `openTestEvolu(name, options)` in a `packages/storage/src/testing.ts` (the package has none; `TEST_SUPPORT` already admits `packages/*/src/testing.ts`), which registers its dispose on the `openedOnEvolu` global, so `close-evolu.ts` closes it; core's `openTestCore` and the harness call it.
- **Guard:** signature `\bopenEvoluNode\(` over `TEST_FILES`/`TESTS_TS`, allowed the new owner and `harness.ts`.
- **Status:** fixed (2026-11-26): `openTestEvolu` in storage's new `testing.ts` (in memory, the temporary folder the shared worker keeps, closed when the file ends; closing twice is once), used by core's `openTestCore`, the sync harness and the eight sites; a test may still close sooner (the contract's per test, the sync status's and the harness's before their relay stops); allowed besides: the opener's own tests; signature `evolu-opened-by-hand`

#### R-574 B-202 is worse than it says: `npm run verify` needs Rust on every machine, the manual CI job has none, and a Linux contributor's first run fails on formatting
- **Reviewers:** T-7
- **Severity:** debt (priority 7: the code is to be run by anyone).
- **Confirmed by reading.**
- **Evidence:** `package.json` `format:check` runs `cargo fmt … --check`; `verify:quick` runs it (`verify:fast` and the full run both). `.github/workflows/ci.yml:17-23` installs Node and the browsers, no Rust toolchain, then `npm run verify`. The `macos-app` job (`:25-38`) runs only on a `refs/tags/v*` ref while the workflow has no tag trigger (`:5-6`), and `SPEC_CHECK_BASE` reads pull-request fields a `workflow_dispatch` never has (`:23`). B-202 names only the VPS.
- **Canonical:** `format:check` (and `format`) run rustfmt only when the Rust changed or when `cargo` is on the PATH, saying which (as `scripts/visual.ts` says it skipped), or the CI job installs the toolchain; the dead `macos-app` job and the `SPEC_CHECK_BASE` line go or get their trigger.
- **Guard:** `tests/integration/build-info.test.ts`-style test of the script's branch; the CI file is reviewer-only (ADR 155: CI is manual).
- **Status:** fixed (2026-11-26): `format` and `format:check` run rustfmt through `scripts/format-rust.ts`: cargo on the PATH, else rustup's `~/.cargo/bin`, else skipped and said (`scripts/lib/format-rust.ts`, tested); the CI file loses the dead `macos-app` job and the `SPEC_CHECK_BASE` line (a manual run judges HEAD~1..HEAD); B-202 closed

#### R-575 The sync tests' relay listens on every interface and admits every owner (priority 7)
- **Reviewers:** T-8
- **Severity:** debt (anyone running `npm test` on a shared network exposes a writable Evolu relay for the run's length).
- **Confirmed by reading.**
- **Evidence:** `tests/sync/relay.ts:39-46`: "the relay, which listens on every interface (`createRelay` names no host)", reached by the proxy at `ws://[::1]:<port>`; `:73-76` `isOwnerAllowed: () => true, isOwnerWithinQuota: () => true`; `RelayConfig` (`infra/relay/node_modules/@evolu/common/dist/src/local-first/Relay.d.ts:19-60`) has no host option, so the test can't bind loopback today. The proxy itself binds `127.0.0.1` (`relay-proxy.ts:87`).
- **Canonical:** the relay bound to loopback: ask Evolu for a `host` in `createRelay` (as `infra/relay` has `refusals.ts` wrapping its server, a test wrapper could re-`listen` on `::1`), or run the relay's `isOwnerAllowed` as a gate that admits only the ids the harness made (`replica.ownerId` is known at `harness.ts:77-90`).
- **Guard:** `tests/sync/relay-proxy.test.ts` already checks each `listen` in `tests/` binds `127.0.0.1` (`relay.ts:43`); extend it to the relay's own server once it can be bound.
- **Status:** fixed (2026-11-26, Q146 as answered): the test relay admits only an owner some connection through its proxy (bound to `127.0.0.1`) has named, so the tests' own accounts, wherever made (a replica, a page), and no one else on the network (`relay.ts`'s gate, `relay-proxy.ts`'s `admit`); `relay-gate.test.ts` connects straight to the relay with an owner no test made and is refused (it fails with the old gate). Binding the relay to loopback waits on Evolu offering a `host`.

#### R-576 Diagnostics' *Copy* and *Clear* have no command and no key
- **Reviewers:** U-1
- **Severity:** debt (the class B-35 names, with a second instance in Phase 7's own screen)
- **Evidence:** `packages/ui/src/components/DiagnosticsHelp.vue:44-45`: two plain `<button>`s emitting `copy` and `clear`; `apps/app/src/App.vue:461-462` wires them to `store.copyWakeLog()` / `store.clearWakeLog()` (`apps/app/src/store-surface.ts:118-119`). The registry holds only the switch's `settings.detailedTimingOn/Off` (`packages/core/src/commands/notify.ts:57,65`); `DiagnosticsHelp.vue` declares no key scope (`bindKeys` absent). `touch-paths.test.ts:27-28` can list the switch because it is a command; Copy and Clear are invisible to it. CLAUDE.md's fixed point: every user action has a command and a keyboard path. Compare the sync dialog's *Copy*, a store action too but with a declared key (`SYNC_DIALOG_KEYS.copy`, `packages/core/src/commands/keymaps.ts:156`).
- **Canonical:** two `uiCommand`s, `diagnostics.copy` and `diagnostics.clear`, `onlyWhen(ctx.wakes)` and palette-hidden like the detailed-timing switches, each with a key in a `DIAGNOSTICS_KEYS` scope held while the page is shown; the buttons become `CommandButton`s (their titles from the registry). The copy keeps starting in the click's or key's own handler (iOS's clipboard rule), as `copyNow` already does.
- **Migration:** add the commands and the keymap in core (spec [UI-116] names Copy and Clear; add the keys to its sentence); replace the two buttons; the touch-path test then needs the two in `ON_A_PHONE_CONTROL` (Help → Diagnostics); drop `copyWakeLog`/`clearWakeLog` from the surface if nothing else calls them (ADR 164 decision 5's `command-wrapper-action` would then flag a wrapper).
- **Spec/ADR:** [UI-116] gains the keys; no ADR.
- **Guard:** a vitest in ui beside `command-labels.test.ts` that reads every component's `<button … @click="emit(`…`)">` and fails unless the component also calls `bindKeys` (a declared scope) or the button is listed with a reason; today `DiagnosticsHelp.vue` would be its one failure.
- **Lesson:** lesson 7 (a second path around the rule): the fixed point is checked from the registry's side (every command has a touch path) but not from the control's side (every control runs a command or a declared key), so a control added with a store action passes every gate. The guard above closes that side.
- **Status:** fixed (2026-11-26, Q143 with D187): *Clear* is the command `help.clearDiagnostics` (not in the palette), run by its `CommandButton` and ⌘⌫; *Copy* is ⌘C (while no text is selected) and its button, in `DIAGNOSTICS_KEYS`, held while there are lines: a queued command would run too late for iOS's clipboard (ADR 144), as the sync dialog's copy; the shortcut sheet lists them; [UI-113]'s sentence on *Copy* and *Clear* says the keys. The control-side guard is B-211 (12 components to judge first).

#### R-577 Nine `use*` modules in `ui/src/logic` have no unit test
- **Reviewers:** U-2
- **Severity:** debt
- **Evidence:** no test file imports them (checked across `packages/ui/src/logic/*.test.ts` and `apps/app/src`): `completion-list.ts` (171 lines: the highlight kept in sight, the list placed and re-placed, an item written into the text with the caret after it), `list-entry.ts` (152: the entry's keys, Enter's create, its ending), `entry-field-keys.ts` (95: tints, the completion list's keys, Backspace after a read part), `entry-answers.ts` (78: the two latest-answer questions the last review moved out of `EntryField.vue`, R-468), `row-gestures.ts`, `row-marks.ts`, `press-kind.ts`, `lift-click.ts`, `field-size.ts`. `docs/architecture.md` §2: "Logic beyond a few lines goes to a tested `.ts` module." Their behaviour is reached only end to end (`tests/e2e/quick-entry.spec.ts`, `phone-*.spec.ts`), the full run that ADR 205 runs once per ~6 units.
- **Canonical:** each composable tested the way `keep-in-view.test.ts`, `long-press.test.ts` and `latest-answer.test.ts` already test their neighbours: injected timers, a fake element or `Ref`, the decision asserted. `entry-answers.ts` and `entry-field-keys.ts` are pure enough to test as they are; `completion-list.ts` and `list-entry.ts` first want their DOM reads (`getBoundingClientRect`, `focus`, `querySelector`) behind a small host interface, as `qr-scan.ts:113` and `painted.ts:14` do.
- **Migration:** one unit per module, the DOM host extracted where needed; `screens.ts`, `tokens.ts`, `theme.ts`, `text-size.ts`, `icons.ts`, `near-day.ts`, `device-value.ts`, `settings-part.ts` are covered elsewhere (`design.test.ts`, `view-icons.test.ts`, `format.test.ts`) or hold types only, and need nothing.
- **Spec/ADR:** none.
- **Guard:** a vitest in ui that lists `src/logic/*.ts` (not `index.ts`, not tests) and fails for a module no test file imports, with the exemptions written in the test with their reason (types only; tested through a named other test). It is the same shape as `tests/sync/operations.test.ts`'s coverage check (§4 rule 10).
- **Lesson:** lesson 15's shape (the product's rule applied with less care to its own support code): the rule exists in `architecture.md` but nothing counts it.
- **Status:** fixed (2026-11-26): a unit test for each of the nine (`entry-answers`, `entry-field-keys`, `press-kind`, `lift-click`, `field-size`, `row-marks`, `row-gestures`, `completion-list`, `list-entry`); the page behind a host where they read it: `entryFieldKeys` (the keys apart from their binding), `fieldSize` (`FieldSizeHost`: the width watcher, the fonts), `rowGestures` (`GestureHost`: the window, timers, a row's width, the right-click; `useRowPress` gone), `completionList` (`CompletionHost`: the item revealed, what is shown and its moves, the list's size and tokens), `listEntry` (`EntryPage`: its row, whether a key is the text's, the list's focus); callers unchanged. Guard: `packages/ui/src/logic/every-module-tested.test.ts` (each logic module imported by a test for more than its types, or exempt with its reason: `device-value`, `near-day`, `settings-part`; the finding's other five, `screens`, `tokens`, `theme`, `text-size`, `icons`, are imported by tests already)

#### R-578 A weekday's long name is looked up by index in five places; the "week from its start" rows twice
- **Reviewers:** U-3
- **Severity:** debt
- **Evidence:** `packages/ui/src/components/RepeatBuilder.vue:62-64` and `packages/ui/src/components/SettingsScreen.vue:125-130` both build `weekFrom(props.weekStart).map((code) => ({ code, name: WEEKDAY_NAMES[isoDayOf(code) - 1] as string }))`; `packages/ui/src/logic/format.ts:166` `WEEKDAY_NAMES[weekday(today) - 1]`; `packages/core/src/repeat-builder.ts:264` twice; `packages/core/src/arbitraries.ts:132`. The owners for the short name exist: `shortWeekday(d)` (`packages/filter/src/dates.ts:133`) and `dayName(code)` (`packages/core/src/repeat-phrase.ts:268`); none for the long one. The `weekday-names` signature (`scripts/arch/date-signatures.ts:71-77`) catches a hand-written list and `WEEKDAY_NAMES.map/.slice`, and its own test names the index form as what passes (`scripts/arch/signatures.test.ts:180`), so the five copies are the form it was built to let through.
- **Canonical:** in filter, beside `shortWeekday`: `weekdayName(d: IsoDate): string` (long) and `weekdayNameOf(code: Weekday)`; in core, `weekRows(weekStart): { code, name }[]` (the Workdays row and the repeat builder's day row are the same list). The `as string` casts go with them.
- **Migration:** add the two owners with tests; replace the five sites and the two `week` computeds; then forbid `WEEKDAY_NAMES[` outside `packages/filter/src/dates.ts` in the signature and change its test's `passed` example.
- **Spec/ADR:** none.
- **Guard:** the `weekday-names` signature extended as above (lesson 8: list the forms in the corpus: `git grep -n 'WEEKDAY_NAMES\['` shows exactly these).
- **Lesson:** lesson 3 (an owner callers can't reach: the long-name helper never existed, so each caller indexed the list) and lesson 8 (the signature was built for the list form).
- **Status:** fixed (2026-11-26): filter's `weekdayName`, `weekdayNameOf`; core's `longDayName`, `weekRows` (Settings' Workdays and the repeat builder's days); the five sites moved; `weekday-names` now catches `WEEKDAY_NAMES[` anywhere but filter's dates.ts, its tests' passed example changed

#### R-579 Rules that decide behaviour live in the app with no core function behind them
- **Reviewers:** A-6
- **Severity:** minor. Confirmed by reading.
- **Evidence:** ADR 233 decision 4's pattern ("core decides, the app only wires") was applied to the reload (`stuckReloads`, `stuckChecked`), not to its neighbours: (a) when a wake's wait is satisfied, `state/wakes.ts:107` `status.state === 'synced' && status.upToDateSince >= since`, and the wait's state machine `:94-113`; (b) when the clock "jumped" within a day and the reminders are planned again, `state/loading.ts:293` `now.at < seen.at || now.at - seen.at > CLOCK_JUMP_MS` (ADR 223), the constant in `ui/logic`; (c) [VIEW-02]'s fallback when the open view is gone, `state/loading.ts:309-317` "the last one, else Today, else the first left"; (d) what counts as a write waiting, `stuck-reload.ts:93-100` (`oldest < s.mark`, the input since the showing, something open): `stuckReloads(waiting)` gets a number the app summed. Each is a rule a second replica (the agent, Phase 8) would have to write again (§2's test for the app's layer).
- **Canonical:** a core function per rule, with unit tests: `wakeSatisfied(status, since)`, `clockJumped(seen, now)` with the threshold in core's timings, `viewToOpen(views, last, todayId)`, and `stuckReloads` taking the facts (`{ unconfirmed, queuedBefore, inputSince, open, shown }`) and counting them itself.
- **Steps:** move each with its tests; the app passes facts.
- **Spec or ADR:** none (each rule is specified already).
- **Guard:** the reviewer; no signature can tell a rule from wiring.
- **Status:** fixed (2026-11-26): core's `wakeSynced` and `wakeOverAt` (`wake-log.ts`; the wait's timers and its states stay the app's wiring), `clockJumped` with `CLOCK_JUMP_MS` moved from ui's timing.ts to core's `clock.ts`, `viewToOpen` (`views.ts`), and `stuckWaiting` counting the facts the app passes (`StuckFacts`; `stuckReloads` takes its count), each with unit tests; the app passes facts

#### R-580 Core words the OS by literal in the diagnostics while `native-os.ts` owns the OS's name
- **Reviewers:** C-2
- **Severity:** minor (priority 7: holds on iOS only, by design, but the words would be wrong the day the Mac gets these lines, which B-106 asks for).
- **Evidence:** `packages/core/src/wake-log.ts:98-130` (the steps' words: "Asked iOS…", "iOS woke…", "Told iOS…"), `:358` (`WAKE_WORDS.line`), `:390-394` (`systemWords` prefixes "iOS" to whatever system string the shell sends, so a Mac shell's "Version 15.2 (Build …)" would read "iOS 15.2"); `wake-summary.ts:88,126,130`. The owner of "a native app's OS as its words name it" is `packages/core/src/native-os.ts:5` (`NativeOs`, R-498), which `notifyWords` already takes (`reminders.ts:53`). `device_facts.rs` compiles on both OSes (no `cfg`), so the header would be produced on the Mac.
- **Canonical approach:** `diagnosticsHeader` and `WAKE_WORDS.line` take a `NativeOs` (as `notifyWords` does); the wake steps that are iOS's API (BGTaskScheduler's asks, refusals, expiry) may keep "iOS", since they are written only by the iOS shell; the OS-neutral lines (`started`, `shown`, `stuck`, `busy`, `trace`) already name none.
- **Migration:** one unit on `wake-log.ts`; `apps/app/src/state/wakes.ts:263` passes the host's OS.
- **Spec/ADR:** [UI-113]'s example words gain "the OS" where they say iOS for the header; no ADR.
- **Guard:** reviewer item in `docs/reviews/commit-review.md` ("a word for the OS in core goes through `NativeOs`"), or the existing `desktop-app-wording` signature extended to core's `'iOS '` literals outside the wake steps.
- **Status:** fixed (6591bb7, ab226a3: the Mac keeps the log and the header names its system from the shell's `os`, `systemWords`; `WAKE_WORDS.line` is shown only where the wakes are, and the lines of iOS's own API keep "iOS")

#### R-581 Two renderings of a duration in one log
- **Reviewers:** C-3
- **Severity:** minor.
- **Evidence:** `packages/core/src/stuck-database.ts:41` rounds the hide to whole seconds (`Math.round(hiddenMs / 1000)` into `secondsText`); every other line uses `seconds()` (one decimal, `wake-log.ts:345-351`), including the same line's own "didn't answer in 1.5 s" (`:42`). ADR 233 decision 3's example reads "351 s", so this is what the ADR shows, but it is a second rule for the same thing.
- **Canonical approach:** `seconds()` is the one formatter; the ADR's example follows the code ("351.2 s"), or `seconds` gains a whole-seconds form used by both.
- **Guard:** reviewer item; it is wording.
- **Status:** fixed (unit 3: `wholeSeconds`, beside `seconds`)

#### R-582 A defensive branch for a case the caller rules out
- **Reviewers:** C-4
- **Severity:** minor (rule 6: no defensive checks for what can't happen).
- **Evidence:** `packages/core/src/wake-summary.ts:45` `done: (w, e) => void (w.end ??= …)` guards against an end already set; `wakeOutcomes` (`:69`) returns before any handler once `w.end` is set (only `paused` passes). `??=` can never find `w.end` set.
- **Canonical approach:** plain assignment, as `expired` and `ended` do (`:46-47`).
- **Guard:** none needed beyond the reviewer.
- **Status:** fixed (unit 3)

#### R-583 `LocalState.get` on Evolu parses without tolerance (suspicion)
- **Reviewers:** C-5
- **Severity:** minor, **suspicion** (nothing but this device writes `_ui`, always JSON).
- **Evidence:** `packages/storage/src/evolu/adapter.ts:220-222` `JSON.parse(value as string)`; `LocalState.get`'s contract says it "returns it unread" and core's `readLocal` tolerates shape, never a parse failure (`core/local-value.ts:23-26`). The catalogue's "never throws" property test runs on `createMemoryLocalState`, which stores values unparsed (`storage/local-state.ts:7-32`), so the Evolu path's parse is outside it. A `_ui` row holding non-JSON text (a damaged file; a future client) would make every `readLocal` of that key reject, and `logStart`/`keeping` read at start.
- **Canonical approach:** the contract says "undefined when what is kept doesn't read as JSON"; both implementations hold it; the contract suite (`storage/src/contract.test.ts`) gets the case. Lesson 6 ("per value, not per table") — the local values' readers are tolerant, their transport isn't.
- **Guard:** the contract test (a test built from the real catalogue: run it over `LOCAL_STATE`'s keys).
- **Status:** fixed (unit 4: `keptValue`, text that isn't JSON reads as unset; the contract says so)

#### R-584 Five findings marked open are fixed in the code; their status lines are false
- **Reviewers:** S-4
- **Severity:** minor (records), but the brief asked. Confirmed by reading the code and `git log`.
- **Evidence:**
  - **R-511, R-512** (`docs/reviews/2026-11-21-scoped-review.md:85,102` "open"): answered by the owner and folded into ADR 216's *Amendment (2026-11-21)* (`docs/adr/216-…md:3,25-27`, commit c0e1aca1); ADR 216 is built (`packages/core/src/decisions.ts`; owners row `docs/owners.md:53`).
  - **R-513** (`:122` "open"): the catalogue-derived test it asked for exists, `tests/integration/decision-operations.test.ts` ("every operation a case or a reason, from `coreOperations`", owners row `:53`), and the owners row names the owners.
  - **R-514** (`:135` "open"): `eslint.config.js:128` re-enables `no-unexpected-multiline` after `prettier` (dfffd29b, 14772acf; ADR 215's *As built*).
  - **R-515** (`:157` "open"): `headingAbove` in `packages/ui/src/logic/rows.ts:282`, used by `groupAbove` (`:295`), `drag.ts:199` and `group-cursor.ts:29`; B-145 names `store-start.ts` (`docs/backlog.md:63`).
  - **R-542** (`docs/reviews/2026-11-24-scoped-review.md:149` "open"): f5f2ae2e: `apps/app/src-tauri/src/background.rs:402-404` calls `not_ready` in the `with_webview` failure branch; the line's words changed in `wake-log.ts` and [UI-113].
  - **R-324** (`docs/reviews/2026-11-01-architecture-review.md:84`): still open and its line true: `apps/app/src/changes.ts:46,59` and `runner.ts` are the only schedule and queue; B-141 holds it for Phase 8.
- **Canonical:** the reviews' Status lines say `fixed (<commit>)`, as the 2026-11-24 report's other findings do (`:37,59,82…`).
- **Guard:** the review process's "a fix's reviewer gets its finding's text" (ADR 170 decision 3) could end with the status line; a reviewer item.
- **Status:** fixed (the records unit after 49bf6a3: each status line names its commit)

#### R-585 On an iPhone, Help's "Keyboard shortcuts" page shows ⌘ bindings
- **Reviewers:** S-10; Q-U2 joins it
- **Severity:** minor (product). Confirmed by reading; the product question is the owner's.
- **Evidence:** `apps/app/src/App.vue:122-125`: `keyPlatform(platformName(navigator.userAgent, navigator.maxTouchPoints))` maps iPhone and iPad to `'mac'` (`packages/core/src/device.ts:20-22,44`); Help always shows its keys ([UI-86], `docs/spec/ui.md:138`, `helpKeysFor(platform)` `App.vue:138`); `HelpScreen.vue:11-18` gates only `removing` and `diagnostics`. So the iPhone's Help has a page of ⌘ bindings. The iPad with a keyboard wants them; the iPhone never has one.
- **Canonical:** the owner's call: hide the shortcuts page where `touchFirst` and the host is iOS with no hardware keyboard (iOS exposes none to the page; ADR 173's "a touch path on the phone" already covers each action), or keep it as the iPad's. A [UI-86] line either way.
- **Status:** fixed (2026-11-26, Q142 as answered): in the phone's arrangement (the iPhone; an iPad in a narrow split view) Help has no *Keyboard shortcuts* page (`HelpScreen`'s `shortcuts`, `App.vue` from `state.phone`) and `help.shortcuts` isn't offered (`onlyWhen(!ctx.phone)`); the iPad otherwise keeps both; [UI-86]'s line says so; tests in `touch-paths.test.ts` and the phone's Diagnostics test (Help's pages there).

#### R-586 ADR 211 is accepted and built with no *As built*; ADR 152 says the relay deletion is "built before Cinnabar is released to everyone" while B-27 says "perhaps only once someone asks"
- **Reviewers:** S-12
- **Severity:** minor (records that decide the launch's list). Confirmed by reading.
- **Evidence:** `docs/adr/211-…md` has no `## As built` though [UI-111]/[UI-112] are built (`packages/core/src/removing-help.ts`, `cleared-storage.ts`, `lib.rs:77-103`). `docs/adr/152-deleting-from-the-relay.md:3`: "built before Cinnabar is released to everyone, and then perhaps only once someone asks for it" (the two halves contradict); `docs/backlog.md:23` (B-27) reads it as deferred until asked. The launch is a release to everyone.
- **Canonical:** the owner says which; ADR 152's status line and B-27 say the same thing.
- **Status:** fixed: ADR 211's *As built* (the records unit); ADR 152's status and B-27 by Q140 (the owner, 2026-11-25: not for the launch, built only when someone asks for their relay data to be deleted), both saying the same

#### R-587 Backlog hygiene: a stale pointer and an entry that is history
- **Reviewers:** S-13
- **Severity:** minor. Confirmed by reading.
- **Evidence:** B-34 (`docs/backlog.md:107`) says the quick filter's and the selection bar's disabling are in `App.vue`; they are in `apps/app/src/AppListScreen.vue:60,121` (`:can-save="store.state.quick.applied !== null"`, `:none="store.state.selection.length === 0"`). B-180 (`:53`) is mostly a record of a cause found and OQ-35's (b) built (2026-11-25); what stays open is one sentence ((c) waits) and one observation (a queued regroup lost to a close is any queued command's loss, now R-557's first item). B-35's "Edit fields" pointer (`:106`) is right (`App.vue:503`).
- **Canonical:** B-34's file; B-180 cut to its open sentence (or closed, its history in `git log`).
- **Status:** fixed (the records unit: B-34's file, B-180 cut to what is open, B-152 closed by cf5782c)

#### R-588 `infra/` and the shell: small deviations from the fixed points
- **Reviewers:** S-14
- **Severity:** minor. Confirmed by reading.
- **Evidence:** `scripts/lib/testflight.ts:39`'s error text sends a stranger to `docs/runbooks.md`, the owner's deployment page; `infra/relay/README.md:60`'s `"evolu":"8.27.2"` literal has no test; `tests/integration/relay-settings.test.ts:47-62` compares the relay's pin with `packages/storage/package.json`, not the root `package.json:62`'s copy (npm's dedupe would likely catch a drift; suspicion).
- **Status:** fixed (2026-11-26): the TestFlight script's missing-settings message and header say what to set and where, not the owner's runbook; the relay README's version example names the pin; `relay-settings.test.ts` holds the root `package.json`'s `@evolu/common` to the app's too

#### R-589 Spec IDs covered only end to end are a count no one can read, and [UI-49]'s words are composed in a component
- **Reviewers:** S-15, T-11; T-11 joined
- **From S-15** (`phase:exit` is blocked only by the review's date, and `spec:check` sees no layers):
  - **Severity:** minor (records; a fact for the exit). Confirmed by the script (run once, read-only).
  - **Evidence:** `npx tsx scripts/spec-check.ts`: "427 spec IDs: 403 tested, 14 manual, 0 still to test in phase 7, 10 scheduled later"; `--phase-exit --no-diff`: one error, "phase exit needs an architecture review dated 2026-11-19 or later; the last is 2026-11-13" (`scripts/arch/periodic.ts`, ADR 046) — this review's report will satisfy it. The 10 untested IDs are all Phase 8 (`docs/spec/agent-api.md:13-47` AGENT-02…-17, `data-model.md:147` DATA-42). `checkSpec` (`scripts/spec-check/lib.ts:120-178`) counts an ID as tested if any file in `TEST_GLOBS` (`scripts/lib/paths.ts:97-108`) names it: an ID covered only by `tests/e2e` passes as a core one would. By a probe over the test titles, 8 IDs are covered only by e2e/visual/perf tests, all UI (UI-03, -06, -07, -31, -49, -64 e2e; UI-36, -37 perf by design); one defines wording: [UI-49]'s "… · 11 tasks · 3 selected" is composed in `packages/ui/src/components/ViewSubtitle.vue:2,11,20` and tested only by `tests/e2e/bulk.spec.ts`, `keys.spec.ts`, though `docs/owners.md:71` puts spec-defined wording in core beside `spec-words.test.ts`. No DATA, FILT, TREE, DROP, CMD, VIEW, PROP, SYNC or EXP ID is e2e-only.
  - **Canonical:** [UI-49]'s line worded in core (`commands/task-words.ts` or `view-counts.ts`) and held by `spec-words.test.ts`; a `spec:check` option that lists e2e-only IDs by area, so the next exit review needn't probe.
  - **Guard:** the listing itself, as an `info` line of `spec:check`.
- **From T-11** (`arch:check`'s six e2e-only spec IDs are a count, never a list):
  - **Severity:** minor (priority 6: core rules covered only end to end).
  - **Confirmed by reading.**
  - **Evidence:** `scripts/arch/baseline.json` holds `tests/e2e-only-spec-id: { "docs/spec/ui.md": 6 }`; `check.ts` prints the list only for IDs leaving it (`describeLeft`, `e2e-only.ts:62-75`); nothing prints which six remain, so each exit review has to recompute them (I couldn't without running the collector).
  - **Canonical:** `arch:check` prints the IDs under the count when it is above 0 (one line), and `docs/generated/` carries them, so the review and the author see the same six.
- **Status:** fixed (2026-11-26): [UI-49]'s "3 selected" is core's `selectedCountText` (`view-counts.ts`, beside `taskCountText`), tested there; `ViewSubtitle` calls it, so [UI-49] left the e2e-only list. `arch:check` names the e2e-only IDs on one line by spec file whenever there are any (`describeE2eOnly`; today [UI-03], [UI-06], [UI-07], [UI-31], [UI-64]), the one reading the author and the next exit review share, so neither a `spec:check` listing nor a generated copy is added

#### R-590 Spec wording that contradicts a fixed point
- **Reviewers:** S-19
- **Severity:** minor. Confirmed by reading.
- **Evidence:** [UI-107]'s text in `docs/spec/ui.md` writes "This is Cinnabar's web version…" with the display name, while CLAUDE.md's fixed point keeps the name in `app-info.ts` only; the code is right (`packages/core/src/reminders.ts:62` uses `APP_DISPLAY_NAME`). Spec lines elsewhere write "the app"; this one should too.
- **Status:** fixed (the records unit: [UI-107] says <app name>)

#### R-591 The signature scanner counts hits inside comments, while the checks that read code strip them through one owner
- **Reviewers:** T-9
- **Severity:** minor (lesson 15: two readings of "is this a comment").
- **Confirmed by reading.**
- **Evidence:** `scripts/arch/scan.ts:41-60` tests each signature's pattern on the raw line; `signatures.ts:258-264` (`displayNamePattern`) excludes comment lines by hand in its regex; `signatures.ts:73-101` keeps a comment state machine of its own for the doc-comment rules. `scripts/lib/comments.ts:1` is "the one comment stripper for checks that read code", used by `tests/integration/completion-callers.test.ts:9` and the spec checks. A `Date.now()` or `new Date(` named in a product comment is a hit needing an `arch-exception`.
- **Canonical:** `scanFile` runs the patterns on `withoutComments(text)` (line numbers are kept, `comments.ts:4-6`), the doc-comment rules alone reading the raw text; `displayNamePattern` drops its hand exclusion. B-129's regex-literal blind spot then matters for the signatures too, so fix it with this.
- **Guard:** a `signatures.test.ts` case per signature with its pattern inside a comment, let through.
- **Status:** fixed (2026-11-26): `scanFile` matches each signature on the text with comments blanked by `withoutComments` (line numbers kept), but the rules about comments (`readsComments`: the two doc-comment rules, the two reason rules, the desktop-app wording); a piece the formatter broke over lines is found on the raw text, so a comment inside it doesn't split it; the two hand exclusions of comment lines (`displayNamePattern`, the relative-day words) gone; `withoutComments` keeps regex literals whole (B-129 closed) and `scanFile` reads each file as its language (`codeOf`: a component's `<script>` as code, its template with only `<!-- -->` blanked, its style and a stylesheet with only `/* */`); the doc-comment rules keep their own reader, as they need where each comment opens and closes, and read regex literals with the stripper's helpers; `signatures.test.ts` holds every signature to letting its caught form through in a comment. The change surfaced one hidden hit, fixed: an import-rules test's timeout

#### R-592 Spec coverage counts an ID named in a `describe` title as tested
- **Reviewers:** T-10
- **Severity:** minor.
- **Confirmed by reading.**
- **Evidence:** `scripts/spec-check/lib.ts:12-13` (`TEST_TITLE` takes `it|test|describe`), `:98-110` (`collectTestRefs` joins every title). A `describe('[UI-21] [FILT-07] …')` with one `it` marks both IDs tested; `e2eOnlyIds` (`scripts/arch/e2e-only.ts:24-37`) and the phase-exit check read the same map. Not in the backlog.
- **Canonical:** an ID counts from `it`/`test` titles; a `describe`'s IDs count for each test under it only if that is what the owner wants (then say so in `docs/README.md`'s conventions). A reviewer item until decided (Q-T4).
- **Status:** fixed (2026-11-26, Q147 as answered): an ID counts as tested from `it`/`test` titles only (`scripts/spec-check/lib.ts`, `TEST_TITLE`); a `describe`'s IDs are still checked for being known. It moved [CMD-06] and [UI-115] onto the `it` titles that test them, as they were covered at the unit level only by `describe` titles; the e2e-only count and the phase-exit check read the same map.

#### R-593 Small platform assumptions a stranger would hit (priority 7)
- **Reviewers:** T-12
- **Severity:** minor; by reading.
- `tests/e2e/support/platform.ts:8`: the browsers' user agent is "a Mac" on darwin and "Linux" everywhere else; a Windows contributor's browsers claim Linux (the keys agree, `keys.ts:4`, so nothing fails; the device label would read Linux).
- `scripts/testflight.ts:40` prepends `$HOME/.cargo/bin` (rustup's default) rather than finding `cargo` on the PATH; a Homebrew Rust works only because the PATH already has it.
- `scripts/test-impact/environment.ts:24` reads `~/Library/Logs/DiagnosticReports` (returns none elsewhere: fine). `playwright.config.ts:40` tunes workers to a 14-core Mac (documented; `E2E_WORKERS` overrides).
- The by-hand lists remain where B-56 says (`WEBKIT_PROJECTS`, `scripts/test-impact/phone.ts:2`; the M-series check in three files, `budget.test.ts:8`, `scan.test.ts:11`, `browser.spec.ts:26`).
- **Status:** fixed (2026-11-26): the end-to-end browsers' user agent names Windows on a Windows host; `npm run testflight` puts cargo's folder on the PATH wherever `findCargo` finds it (the PATH, else rustup's default); the reading of macOS's crash reports and the 14-core worker count are documented and overridable, as the finding says; the by-hand lists stay B-56

#### R-594 "Capitalise the first letter" is written four times
- **Reviewers:** U-4
- **Severity:** minor
- **Evidence:** `packages/ui/src/logic/quick-entry.ts:46` `capitalised`; `packages/core/src/commands/change-words.ts:34` `sentence` (exported); `packages/core/src/repeat-choices.ts:19` `repeatLabel`; `packages/core/src/reminders.ts:158`. Same expression, four names.
- **Canonical:** core's `sentence` (`change-words.ts:34`), already exported; `repeatLabel` becomes a call to it or goes.
- **Migration:** three call-site edits; `quick-entry.ts` imports `sentence`.
- **Guard:** a signature `charAt\(0\)\.toUpperCase\(\)` allowed in `change-words.ts` only (jscpd can't see a one-liner).
- **Lesson:** lesson 3.
- **Status:** fixed (unit 4: `sentence` in plural.ts; signature `capitalised-by-hand`)

#### R-595 Icon sizes are 52 literal pixel props in 11 distinct values
- **Reviewers:** U-5
- **Severity:** minor (a size rule the style gate can't see)
- **Evidence:** `:size="11|12|13|14|15|16|17|18|20|24|26"` across components (`grep -o ':size="[0-9]*"'`: 52 uses, 11 values), set as `--icon-size: ${size}px` in `packages/ui/src/components/Icon.vue:146` and scaled by `--icon-scale` (`app.css:296-299`, [UI-94]). CLAUDE.md's fixed point: no sizes outside `tokens.css`; `stylelint.arch.config.js`'s width/height rule can't see a prop, and `design.test.ts`'s scan looks for colours and timers only. `VIEW_ICON_SIZE = 17` (`logic/icons.ts:137`) is a twelfth, in ts.
- **Canonical:** a handful of named steps in `tokens.css` (`--icon-xs … --icon-xl`, as `--type-*` are steps) and `Icon` taking a step name (`size="s"`), its default a token; one-off sizes (`24` on the floating +, `26`) get a token where the component's own class sets `--icon-size`. If the owner decides the per-use pixel is the design, write that in `architecture.md`'s Style row so it stops reading as an exception.
- **Migration:** add the tokens; map the 11 values onto the steps (several are a point apart: 11/12/13, 14/15/16, 17/18); change `Icon`'s prop type so a number no longer compiles.
- **Spec/ADR:** none (ADR 184 already says icons scale with the title).
- **Guard:** the prop type (a number refused), then a line in `design.test.ts` failing on `:size="\d` in components and stories.
- **Status:** fixed (2026-11-26, Q144 as answered; before and after shown to the owner, who accepted them): five steps `--icon-xs … --icon-xl` (12, 15, 17, 20, 24px) in `tokens.css`; `Icon`'s `size` takes an `IconStep` (`ICON_STEPS`), so a number doesn't compile (vue-tsc checks the templates), its default `s`; `VIEW_ICON_SIZE` is `m`; `design.test.ts` holds each step to a whole-pixel token, ascending, and no other

#### R-596 Two lengths of the completion list live in ts while its other lengths are tokens
- **Reviewers:** U-6
- **Severity:** minor
- **Evidence:** `packages/ui/src/logic/list-placement.ts:11,13` `LIST_MAX_HEIGHT = 360`, `LIST_ROW_GAP = 4`; the same list's `--completion-min-width`, `--completion-max-width` and `--overlay-edge` are tokens (`tokens.css:207-208,239`) read at the element with `tokenPx` (`completion-list.ts:109`). `docs/owners.md` row "Timings and layout numbers": `timing.ts`, "lengths from tokens". `logic/icons.ts:137` `VIEW_ICON_SIZE = 17` is the other length outside both.
- **Canonical:** `--completion-max-height` and `--completion-row-gap` in `tokens.css`, read by `tokenPx` where the list is drawn and passed into `listPlacement` as `edge` already is.
- **Migration:** two tokens, two parameters; the test (`list-placement.test.ts`) passes them.
- **Guard:** `design.test.ts` scanning `logic/*.ts` for `const [A-Z_]*(PX|HEIGHT|WIDTH|GAP|SIZE) = \d` outside `timing.ts`.
- **Status:** fixed (2026-11-26): `--completion-max-height` and `--completion-row-gap` in `tokens.css`, read by `tokenPx` where the list is drawn and passed into `listPlacement` (`tallest`, `gap`); the list's style holds the token until placed; `design.test.ts` fails on a `const <NAME>_(PX|HEIGHT|WIDTH|GAP|SIZE) = <n>` in a module outside timing.ts (`VIEW_ICON_SIZE` is a step since R-595)

#### R-597 The copy keys' "no text selected" check is written twice
- **Reviewers:** U-7
- **Severity:** minor
- **Evidence:** `packages/ui/src/components/SettingsScreen.vue:172` and `packages/ui/src/components/AddDeviceDialog.vue:64`, both `document.getSelection()?.isCollapsed === false` deciding that Mod+C is the browser's while text is selected (ADR 149).
- **Canonical:** `textSelected(): boolean` in `logic/keymap.ts` beside `isTextField`, used by both bindings (and by a `DIAGNOSTICS_KEYS.copy` from R-576).
- **Guard:** a signature `getSelection\(` allowed in `keymap.ts` only.
- **Status:** fixed (2026-11-26, with R-576): `textSelected` in `logic/keymap.ts`, used by Settings → Sync's, Add a device's and Diagnostics' copy keys; signature `text-selected-by-hand`.

#### R-598 One device fact under four names on its way down
- **Reviewers:** U-8
- **Severity:** minor (names that disagree across layers, priority 4)
- **Evidence:** the store's `state.finger` → `TaskList.vue:86` `finger` → `TaskList.vue:413` `:touch="finger"` → `ListEntryRow.vue:14,41` `touch` → `EntryField.vue:71` `touch`; `RepeatBuilder.vue:48` `finger`; `Sidebar.vue:67-68` `drags` (the negation, `App.vue:404`); `SelectionBar.vue:15` and `FloatingAdd.vue:7` `inColumn` (the same fact in the desktop arrangement). `touchFirst(state)` in core is the one definition.
- **Canonical:** `finger` everywhere a component means "the main pointer is a finger"; `inColumn` stays (it names a place, not the fact).
- **Migration:** rename the two `touch` props; the type checker finds the callers.
- **Guard:** reviewer item (no check sees a prop's name).
- **Status:** fixed (2026-11-26): `EntryField`'s and `ListEntryRow`'s `touch` are `finger`; Sidebar's `drags` (the negation of core's `touchFirst`, the phone's arrangement or a finger, not the finger alone) is `touchFirst`, named after core's definition

#### R-599 The chip chooser drags with HTML5 drag and drop, a second drag mechanism
- **Reviewers:** U-9
- **Severity:** minor
- **Evidence:** `packages/ui/src/components/ChipChooser.vue:125-129` `draggable="true"`, `@dragstart`, `@dragover.prevent`, `@drop.prevent`; every other drag is a pointer drag through `logic/drag-pointer.ts` (`apps/app/src/drag.ts`, `apps/app/src/sidebar-drag.ts`, owners row "Dragging"). No signature sees `draggable`/`@dragstart`, so a third mechanism could appear unnoticed. The finger's path exists (the arrows, `ChipChooser.vue:131-150`, B-93).
- **Canonical:** either the pointer drag (`useDragPointer`) for the chips too, or a reasoned exception written at the element (the chips are few and the drop is a swap, not a placement). Either way a signature.
- **Guard:** signature `html5-drag` (`draggable=|@dragstart|@drop\b`) over components, allowed nowhere or in `ChipChooser.vue` with its reason.
- **Status:** fixed (2026-11-26): kept, with its reason at the element (a drop moves one of a few chips into another's place in one row; a finger moves them by their arrows); signature `html5-drag` allowed in `ChipChooser.vue` alone

#### R-600 The pickers fold case on their own
- **Reviewers:** U-10
- **Severity:** minor
- **Evidence:** `packages/ui/src/logic/picker.ts:66` `normalize = (s) => s.toLowerCase()` is the palette's and every picker's match rule; ADR 227 made the filter language's case rule one owner in filter (`looseLabel`, `packages/filter/src/literals.ts:57`), with Unicode case deferred (ADR 227 decision 4, B-200). When that lands, the pickers won't follow.
- **Canonical:** filter exports the one fold (`foldCase`), the pickers call it. The label lower-casings (`fields.ts:34`, `format.ts:260`, `quick-entry.ts:330`) are wording, not matching, and stay.
- **Guard:** reviewer item until B-200; then the signature that guards the filter's fold covers `picker.ts`.
- **Status:** fixed (2026-11-26): filter's `foldCase`, called by every case-blind match of typed text against a name or label: `looseLabel`, `optionLabel`, the pickers, core's completion lists and quick entry's field names, a device's reserved names, the group picker's *New group*; the parsers of the app's own English words fold their ASCII themselves (`foldCase`'s comment); Unicode case (B-200) then changes every such match at once

#### R-601 The view editor's Save and Cancel are plain buttons with hand-built hints, their reason unwritten
- **Reviewers:** U-11
- **Severity:** minor
- **Evidence:** `packages/ui/src/components/ViewEditor.vue:285-296`: `hint('Save view', VIEW_EDITOR_KEYS.save)`, `:disabled="!canSave"`, `@click="save"` → `emit('save')` → `apps/app/src/state/editor.ts:304-325` runs `view.save` at the job's turn. The reason it isn't a `CommandButton` is sound (ADR 126: the `Changed` args are decided at the job's turn, not at the click) but is written at the store, not at the button; `QuickFilterBar.vue:68` (`hint('Close', …)`) and `ChipChooser.vue:44` are the other hand-built hints. The `hint-with-command` signature matches `keyOf('view.…` only, so a hint built from a keymap scope passes.
- **Canonical:** keep them, with a one-line reason at each (`architecture.md` §7); B-34 covers the `:disabled` half.
- **Guard:** reviewer item.
- **Status:** fixed (2026-11-26): a one-line reason at the view editor's Save and Cancel (a scope's keys; Save's changes worked out at the job's turn, ADR 126), at the quick filter's × and at the chips' hint

#### R-602 Every iOS build says "modified" in its version, so the Diagnostics header can't tell a clean build from a dirty one
- **Reviewers:** M-2
- **Severity:** minor. Confirmed by reading; seen in the owner's Diagnostics of build 2258 (`~/cinnabar-diagnostics/2026-11-25-1751-build-2258-cf5782ca.txt`: "cf5782ca · modified").
- **Evidence:** `scripts/testflight.ts:21` refuses uncommitted changes (`deployProblem`), so the tree is clean when it starts; `tauri ios build` then rewrites the committed Xcode project (`BUILD_REWRITES = 'apps/app/src-tauri/gen/apple'`, `scripts/lib/testflight.ts:13`) before the web build runs, and `buildFacts` (`scripts/lib/build-info.ts:18`, read by `apps/app/vite.config.ts:7`) takes `git status --porcelain` non-empty as `modified`. `scripts/testflight.ts:43` puts the project back afterwards.
- **Canonical:** the build's facts read once, before the build changes anything, and handed to the web build (an environment value `buildFacts` prefers, as it does `CINNABAR_VERSION`); or `modified` ignoring the paths a build itself rewrites (`BUILD_REWRITES`).
- **Steps:** `testflight.ts` computes the facts before `iosBuildArgs` and passes them in the environment; a test of `buildFacts` with that value set.
- **Spec or ADR:** none ([UI-82] holds).
- **Guard:** `tests/integration/build-info.test.ts`'s case: a tree whose only change is under `BUILD_REWRITES` is not `modified` (if the second canonical form is chosen).
- **Status:** fixed (2026-11-26): `buildFacts`' `modified` leaves out the Xcode project an iOS build rewrites as it starts (`BUILD_REWRITES`, git's pathspec from the top, so the web build's folder reads it the same); `build-info.test.ts` builds a checkout whose only change is there (not modified) and one with another change (modified)

## Open questions for the owner

Each with the recommendation the merger gives.

- **Q137** (R-550) Phase 7's exit: does the rolling week on the iPhone *and the iPad* start now, before the launch prep, or is the exit redefined to the iPhone alone (the iPad has no daily use recorded)? *Recommended:* start it now on the iPhone, which is already the daily app; the iPad by its hand checks only, the exit line saying so.
- **Q138** (R-562) The oldest iOS the launch declares: 15.0 was never measured. *Recommended:* measure on the oldest Simulator runtime Xcode offers (when the machine may be loaded) and declare the lowest that starts and syncs; ADR 207 decision 1 records it.
- **Q139** (R-557) A backup restored onto a new iPhone: open the account as it was (today: two phones as one Evolu device), or start as a fresh install as a reinstall does (ADR 209)? *Recommended:* a proposed ADR; the merger leans to a fresh install (the Keychain item `ThisDeviceOnly`, the web view's data excluded from backup), since two devices writing as one is a sync risk (a suspicion to confirm in Evolu's code first) and a syncing account comes back by its phrase.
- **Q140** (R-586) Deleting an account's data from the relay (ADR 152, B-27): in the launch's list? *Recommended:* not while the relay admits only the owner's account ("sharing: not at the moment"); ADR 152's status reworded to say when it is built.
- **Q141** (R-565) `docs/archive/` and the review records that quote the owner's values: add them to the fixed point's allowed files (history), or scrub them? *Recommended:* allow them as history; reword the two ADR decision lines and the four spec and product lines, which are read as rules.
- **Q142** (R-585) Help → Keyboard shortcuts on the iPhone: hide it where there is no keyboard, or keep it for the iPad's sake? *Recommended:* hide it on the iPhone, keep it on the iPad.
- **Q143** (R-576) Diagnostics' *Copy* and *Clear*: commands with keys (hidden from the palette), or a written exception for a Help page? *Recommended:* commands, as the fixed point says.
- **Q144** (R-595) Icon sizes: named steps in `tokens.css`, or the per-use pixel as the accepted design? *Recommended:* named steps, as the fixed point says of sizes.
- **Q145** (R-555) Does a full run on a machine that can't compare the snapshots or measure the budgets count for the deploy gate? *Recommended:* no; the run record says what was skipped, and the gate asks for the override's reason.
- **Q146** (R-575) The test relay listening on every interface and admitting every owner during `npm test`: acceptable on the owner's machines? *Recommended:* no; the harness admits only the owner ids it made, until Evolu's relay can bind loopback.
- **Q147** (R-592) Does a spec ID named in a `describe` title count as tested? *Recommended:* only from `it`/`test` titles.
- **Q148** On iOS, a start that fails while the app was launched in the background (a wake, a reminder's click on a locked phone) shows "couldn't open your data" when the person next opens the app, with *Reload* the only way on. Try the start again when the page is shown after such a failure, or is one tap acceptable? *Recommended:* try once again when shown, then the message.
- **Q149** ADR 224 reproduced the stuck database worker on the Mac, but ADR 233's reload runs only where the wake log is (iOS): the Mac app waits the stall out under *Working…*. Should the reload run in the Mac app too? *Recommended:* yes, with its line in the Mac's log once B-106 gives the Mac one.
- **Q150** A repeat counted from completion takes "the day of completing" in the device's zone (`series-state.ts:129`); one on schedule takes the anchor's zone (`:130`). For a fixed-time anchor set in another zone, two devices in different zones can give different next dates. *Recommended:* the device's day (the day the person completed it, as they saw it); [DATA-55] says so.

**The owner's answers (2026-11-25, in conversation; each as recommended):** Q137: option 1 (the week on the iPhone, the iPad by its hand checks; `docs/phases.md`'s exit line, ADR 207's As built). Q138: option 1 (measure on the oldest Simulator, declare the lowest that starts and syncs). Q139: option 1 (a restore starts as a fresh install), an ADR proposed first, once the collision risk is read in Evolu's code. Q140: not for the launch; built only when someone asks for their relay data to be deleted (ADR 152, B-27). Q141: option 1 (history may hold the owner's values: CLAUDE.md's fixed point). Q142: option 1 (hidden on the iPhone, kept on the iPad). Q143: option 1 (commands with keys, hidden from the palette). Q144: option 1 (named steps in `tokens.css`, before and after rendered for the owner). Q145: option 1 (a run that skipped steps doesn't count for a deploy; ADR 205's amendment, accepted). Q146: option 1 (the test relay admits only the tests' accounts). Q147: option 1 (only `it`/`test` titles count). Q148: option 1 (one more start when shown). Q149: option 1 (the Mac app reloads too; built 2026-11-25, ADR 233's amendment 2). Q150: option 1 (the completing device's day, as [DATA-55] already says). ADR 233's amendment (B-210): accepted; built 2026-11-25.

**Not the owner's** (settled by reading or a probe in the fix's unit, never asked):
- Whether the queue's `idle()` covers the refresh the change signal posts (R-554): `tests/e2e/support/device.ts:70` says yes, `fdb7c3e4`'s message says no at load 40.
- Whether `tauri ios build --config` with `CINNABAR_BUNDLE_ID` rewrites the committed `project.pbxproj`'s bundle id, or a fork must rerun `tauri ios init` (A's Q-A3); the answer goes in `infra/` or the README (R-552).
- iPadOS 26's scene-manifest requirement (A's Q-A5): a backlog note, nothing for this launch.
- Whether §3's "a wait or time is a named constant in `timing.ts`" covers core's spec'd thresholds (C's Q-C2): they are rules beside their owners; the row's wording says so.

## Suggested order of work

- **Before the exit and the launch, docs and records (one unit):** R-550's `Exit:` line, R-584's status lines, R-568, R-586's ADR 211 *As built*, R-587, R-590, R-570's rows; with the owner's answers to Q137, Q140, Q141.
- **Before the exit, the native app's safety (each a unit):** R-556 (first the owner's export on the iPhone by hand, then the fallback's answer); R-564 (the erase's test with a relay); R-557 after Q139's ADR; R-562 after Q138's measure; R-558 (B-143 rewritten, the permissions test).
- **The tests' waits (one unit each):** R-553, then R-554 with its question settled first; then R-555 after Q145.
- **The launch, after the owner reads `~/cinnabar-launch/`:** R-552 (README, the licence and source line), R-566, R-567, R-565's rewording, R-551 (ADR 219 with the Developer ID .dmg; it also ends the Mac's Keychain prompt after each rebuild).
- **The page shown again (one unit, after build 2258's week of `shown` and `stuck` lines, so the measure isn't changed under it):** R-559, R-561, R-569.
- **Debt, grouped by files:** core owners R-560, R-563, R-579, R-583; ui R-576 (after Q143), R-577, R-578; tests and scripts R-571, R-572, R-573, R-574, R-575 (after Q146).
- **Minor, one batch or the backlog with a reason:** R-580–R-582, R-585 (after Q142), R-588, R-589, R-591–R-602.
- Phase 7's exit depends on R-550's week, the hand checks and a full run on the last deployed commit; `phase:exit`'s review check is met by this report.
