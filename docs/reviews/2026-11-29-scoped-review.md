# Scoped review: 0eb49b5e..806d6ed4

Reviewed up to: `806d6ed`

- **The sweep** (ADR 186 decision 4): `npm run perf:sweep` on 806d6ed4, whose last product commit is 7254c4be.
  - Desktop (`sweep-desktop`): passed.
  - Phone (`sweep-phone`): every command it timed was within the sweep's limits. It ran twice. In the first run, at a load of 61, the longest task was "Erase this device's data…" at 723 ms; the second run was within limits.
  - One failure on the phone: the palette command `help.shortcuts` was neither swept nor excused (`tests/perf/sweep.spec.ts:393`, `NOT_REACHED`). It is R-603.
  - Both runs were marked UNMEASURED by `judged-by-load`, because another project was loading the machine. That affects only the timings, not the failure.
- **The arch baseline** went from 3857 to 3838 (−19).
- **The 2026-11-25 review's findings still open:**
  - R-550: half fixed; the week on the iPhone is still running.
  - R-551: open; its path is B-224.
  - R-557: decided (ADR 234).
  - R-558: half fixed; the rest is B-143.
  - R-580: deferred to B-106.
  - R-554, R-578 and R-591 were marked fixed but are only half fixed: see R-618, R-622 and R-620.

**What the range touches.** ADR 237's design system: the seven styles, the spacing grid, the line heights, the weights, the corners, the heights that grow by the line, and its guards. Also:
- the least text size (14);
- Help as Settings, on both the desktop and the phone;
- About and the one version (ADR 235), `project-links.json`, and the licences page;
- the Mac release (`release:mac`) and the update check (ADR 219, amendment 2);
- one owner of the page's life and of its reloads;
- the iOS scene lifecycle (ADR 236), reminder numbers, the export's share sheet, and the iOS 17 floor;
- Diagnostics' `JobName` and `CodeWords`, and its keys;
- the test bounds (`within`, `hangMs`), the screen openers, the comment-blanking signatures, and spec-check's titles;
- the owner map's reverse rule, `openTestEvolu`, `foldCase`, the weekday names, and the icon steps.

## Findings

#### R-603 The sweep fails on the phone: `help.shortcuts` isn't offered there, and `NOT_REACHED` doesn't say so
- **Severity:** debt (every phone sweep fails until it is fixed)
- **Evidence:**
  - 48240aaa made `help.shortcuts` `onlyWhen((ctx) => !ctx.phone, …)` (`packages/core/src/commands/trash.ts:69-77`), as [UI-86] says (`docs/spec/ui.md:142`, Q142). `touch-paths.test.ts` holds this rule (`packages/core/src/commands/touch-paths.test.ts:125-130`: offered under a finger and with a mouse, not on the phone).
  - The sweep's check iterates `paletteCommands()` regardless of `when` (`tests/perf/sweep.spec.ts:389-393`). Its excuses are a hand-written table (`:270-292`). That table names the opposite case, the phone-only `app.back` and `view.showViews` excused on the desktop (`:282-285`), but has no entry for `help.shortcuts` on the phone.
  - The palette is right not to offer it. Help has no *Keyboard shortcuts* page in the phone's arrangement, and the command's only job is to open that page (`showShortcuts`).
- **Canonical:** the command stays as it is. Add `'help.shortcuts': ['phone']` to `NOT_REACHED`, with its reason: "[UI-86] not offered in the phone's arrangement, which no keyboard comes with".
- **Why it slipped:** an arrangement-gated command was added or changed in a unit that never ran the sweep. dfcb9630 remembered to excuse `app.downloadUpdate`; 48240aaa didn't. The sweep runs only at a scoped review, so the gap surfaced three days later.
- **Guard:** move `NOT_REACHED` into a module beside the spec (e.g. `tests/perf/not-reached.ts`). Then add a unit test, run by `verify:fast`, that asks the real registry with `commandContext(core, { listShown: true, phone })` for each arrangement. A palette command offered in one arrangement and never in the other must be excused for the other. The table stays written by hand, since its reasons are words, but drift fails per commit.
- **Status:** fixed (89077cc: `'help.shortcuts': ['phone']` excused with its [UI-86] reason; the table moved to `tests/perf/not-reached.ts`, and `tests/integration/sweep-not-reached.test.ts` asks the real registry in each arrangement's states on every commit: a command offered in one arrangement and never in the other must be excused for the other, and a one-arrangement excuse must name such a command)

#### R-604 R-559 half fixed: the hide's length is still worked out in three places, and they disagree for a page loaded hidden
- **Severity:** debt
- **Evidence:**
  - **The owner:** `apps/app/src/page-life.ts:68` gives `hiddenMs` as null when the hide came before any showing (a page loaded hidden for a wake, e96720cb).
  - **The trace:** `apps/app/src/resume-probe.ts:199` takes a `Pick<ProbedShowing, 'shownAt' | 'probe'>`, which leaves out `hiddenMs`. It reads `d.life.hiddenAt()` itself (`:206`) and subtracts (`:175`, `Math.max(0, t.shownAt - t.hiddenAt)`). So a wake page shown later prints "hidden N s", where page-life says the length is unknown (`trace-lines.ts:99`).
  - **The job measure:** `apps/app/src/job-measure.ts:71-73` (`thisHide`) works out `o.now() - at` from `hiddenAt()`, with its own `hidden` flag.
  - **The guard:** signature `hide-time-copy` (`scripts/arch/host-signatures.ts:55`) matches only an assignment `hiddenAt = …now()`, so a subtraction from `hiddenAt()` passes it.
  - Owners row 103 names neither reader.
- **Canonical:** `page-life.ts` gives both lengths: the showing's `hiddenMs`, and the current hide's length so far, which the measure needs. The trace takes `showing.hiddenMs`.
- **Guard:** a type. `hiddenAt` is no longer exported from page-life; the hide's length is given to listeners. Failing that, extend `hide-time-copy` to `hiddenAt()` read outside `page-life.ts`.
- **Status:** fixed (3202158: page-life gives a showing's `hiddenMs`, which the trace now reads, and `hiddenTotalMs()`, which the job measure differences across a job; `hiddenAt` is off `PageLife`, so a reader no longer compiles; `hide-time-copy` also reads a length subtracted from a `hiddenAt`; owners row 103 names both readers)

#### R-605 Which Help pages are offered is decided in two places, and the store keeps a page the screen doesn't show
- **Severity:** debt
- **Evidence:**
  - "No shortcuts on the phone" is written twice: core's `trash.ts:71` (`!ctx.phone`), and the app's `apps/app/src/AppHelp.vue:29` (`:shortcuts="!store.state.phone"`). R-603's sweep table is a third reader of the same rule.
  - `helpPages` (`packages/ui/src/logic/screens.ts:61-62`) takes both flags as inputs, so it owns neither rule.
  - The fallback to the first page lives in the component alone (`packages/ui/src/components/HelpScreen.vue:31`, `shown`).
  - `state.helpPage` keeps the page that isn't offered, and a test pins that unseen state. `apps/app/src/state/phone-history.test.ts:120-128` builds a phone store (`backStore`'s `phone` defaults to true, `:10`), calls `openHelp('keys')`, and expects `helpPage` to be `'keys'`. The screen meanwhile shows Creating tasks.
- **Canonical:** one ui-logic function decides the pages offered and the page shown (`offeredHelpPages({ phone, diagnostics })`, `shownHelpPage(asked, offered)`). `screens.ts`' `openHelp` stores the page actually shown; AppHelp and HelpScreen bind the result. Core's `onlyWhen` stays as the command's rule.
- **Guard:** a store test that on the phone `openHelp('keys')` leaves `helpPage` as the first page offered (rewriting the test above).
- **Status:** fixed (7d7e8d9: `offeredHelpPages({ phone, diagnostics })` and `shownHelpPage(asked, offered)` in ui's `screens.ts` decide the pages and the page shown; the store's `openHelp` stores the page shown, HelpScreen reads the same two (its `shortcuts` prop gone); the phone test now expects the first page offered)

#### R-606 Help's phone stack bolts its third level on in four places, and its focus rule is a looser copy of Settings'
- **Severity:** debt
- **Evidence:**
  - Settings models three levels as a list: `SETTINGS_PHONE_SCREENS = ['sections','section','panel']` (`packages/ui/src/logic/screens.ts:10`).
  - Help has two: `HELP_PHONE_SCREENS = ['pages','page']` (`:31`). About's Licence is added by hand in four places:
    - `helpDepth`'s +1 (`:37`);
    - an extra Back branch (`apps/app/src/state/phone-history.ts:250-253`);
    - HelpScreen's `under` and title ternaries (`HelpScreen.vue:38`, `:65-66`);
    - its focus watch, keyed on the depth (`:46-55`).
  - The "a stack screen takes the focus" watch is written twice: `HelpScreen.vue:44-55` and `SettingsScreen.vue:142-154`. Settings returns early while a text field has the focus (`isTextField`, `:149`); Help doesn't.
  - `screens.ts:10-20` and `:31-40` are two parallel sets of stack helpers.
- **Canonical:** Settings' shape, `['pages','page','subpage']`, with `helpScreenUnder` deriving Back and the depth. Also one generic stack helper and one focus composable in `packages/ui/src/logic`, with Settings' text-field rule.
- **Guard:** a reviewer item (jscpd can't see either copy). The composable's unit test holds the text-field rule.
- **Status:** fixed (0fb81af: Help's stack `['pages', 'page', 'subpage']` from one `phoneStack` shared with Settings; Back, the depth, the title and "‹" derived from it; `useStackFocus` in ui's logic holds the focus rule once, with Settings' text-field rule, tested)

#### R-607 The version comparison is written twice, and the two copies accept different versions
- **Severity:** debt
- **Evidence:**
  - Core's `isNewerVersion` with `VERSION_FORM` refuses leading zeros (`packages/core/src/updates.ts:25-39`).
  - The release script's `versionProblem` has its own `VERSION = /^(\d+)\.(\d+)\.(\d+)$/`, which accepts `01.0.0`, and its own three-number loop (`scripts/lib/release-mac.ts:75-92`).
  - So a release the script accepts can be one the app's check reads as "no newer version", and no banner would ever show for it.
  - Small accretion beside it:
    - `apps/app/src/mac-updates.ts:39` trims the answer, though `isNewerVersion` already trims it (`updates.ts:32`).
    - `:41` checks `known?.kind === 'download'`, which is always true there (rule 6).
- **Canonical:** core's `isNewerVersion`, since core owns the decision and the script already imports core's `app-info`. `versionProblem` keeps only its messages around it.
- **Guard:** the release lib's test runs core's table (`updates.test.ts:71-82`) through `versionProblem`.
- **Status:** fixed (9038b3d: `versionProblem` asks core's `isVersion` and `isNewerVersion`, keeping only its messages; `NEWER_VERSIONS` in core's testing.ts runs through both; the Mac check's always-true kind check went by typing what it knows as a download. Its `trim` stays: it trims the version the banner shows, which `isNewerVersion`'s own trim doesn't)

#### R-608 The release script reads `project-links.json` raw, and the website's addresses are composed in two owners
- **Severity:** debt
- **Evidence:**
  - `scripts/release-mac.ts:92` reads the file with `JSON.parse(readFileSync(…'project-links.json'…)) as { website?: string }`. It bypasses `projectLinks()` (`scripts/lib/build-info.ts:51-71`), which trims and refuses a link that isn't https, an unknown key, or a value that isn't a string. It also writes the file's name a second time beside `LINKS_FILE` (`:33`).
  - The website's pages are composed with three copies of `website.replace(/\/+$/, '')`:
    - `macLatestAddress` and `macDownloadPage` (`packages/core/src/updates.ts:43`, `:46-47`);
    - the release notes' `/docs/whats-new` (`scripts/lib/release-mac.ts:259`).
  - ADR 219 amendment 2 point 4 says those addresses are never written again.
  - `/mac/latest.json` is a contract between core (`updates.ts:43`) and the shell's allow check (`apps/app/src-tauri/src/lib.rs:217`), and no test ties the two. If core's path changed, every check would be refused, logged, and silent.
- **Canonical:**
  - `releaseNotes(projectLinks().website)`.
  - A core `websitePage(website, path)` beside `macLatestAddress`, which the notes call.
  - The Rust literal stays as the security check, held equal by a test that reads it, as `wake-log-shell.test.ts` does for its constant.
- **Guard:**
  - A signature: `project-links.json` read only in `build-info.ts`.
  - The test above, for the Rust literal.
- **Status:** fixed (bd2e94e: `releaseNotes(projectLinks().website)`; signature `project-links-read`; core's `websitePage(website, path)` makes the three addresses; `MAC_LATEST_PATH` held to the shell's Rust check by `tests/integration/mac-latest-shell.test.ts`)

#### R-609 The release and TestFlight entry points copy each other's rules, and `ghRead` turns any failure into "no release yet"
- **Severity:** debt
- **Evidence** (architecture §2: an entry point only wires):
  - **The PATH with cargo's folder first** is written twice, identically: `scripts/testflight.ts:23-26` (`withCargo`) and `scripts/release-mac.ts:118-122`.
  - **The App Store Connect key** is read twice, each with its own "Set … first" message and `.p8` path: `scripts/lib/testflight.ts:28-43` (`uploadKeys`) and `scripts/lib/release-mac.ts:37-56` (`releaseKeys`).
  - **The start line's full-run words** are written three times: `scripts/testflight.ts:40`, `scripts/release-mac.ts:116` and `scripts/deploy-web.ts:33`.
  - **The data-check record's line** is checked in the lib (`scripts/lib/release-mac.ts:100`) and written again as the entry's instruction (`scripts/release-mac.ts:88`).
  - **`ghRead`** (`scripts/release-mac.ts:58-68`), with `allowFail`, returns null for any failure of `gh release view`: auth, the network, a renamed repository. `publishStep(null)` then reads that as "create". `scripts/lib/git.ts` exists so "a broken call can never look like an empty answer". The harm is bounded, since `gh release create` would then fail too, but it is the catch-to-fallback class.
- **Canonical:**
  - `pathWithCargo(env, exists)` beside `findCargo` (`scripts/lib/format-rust.ts`).
  - One `appStoreConnectKey(env, home)`, which each script extends with its identity or team.
  - `gateWords(gate)` beside `headDeployGate` (`scripts/lib/deploy-web.ts`).
  - `dataCheckProblem(runbooks, version)` returning its message.
  - A tested `gh` runner in `scripts/lib` that maps only "release not found" to null and throws on anything else.
- **Guard:**
  - jscpd and the review for the copies.
  - Signature `catch-to-fallback` extended to process wrappers in `scripts/*.ts`.
- **Status:** fixed (20c951a: `pathWithCargo`, `appStoreConnectKey`, `gateWords`, `dataCheckProblem`; `scripts/lib/gh.ts` throws on any failure but "release not found" (`releaseState`), tested; signature `gh-outside-lib` rather than an extended `catch-to-fallback`, whose rule can't tell the old reader's rethrowing catch from a sound one)

#### R-610 ADR 237's one family of heights holds five tokens; ten more line-holding heights keep their own bases, one of them a field at 48
- **Severity:** debt
- **Evidence:**
  - Decision 6 and [UI-118] give one family: task row 43, list row 36, menu row 30, control 36, small control 28. They also say "every field and select is a control". The test holds exactly those five, by a hand-written list (`packages/ui/src/logic/design.test.ts:374`).
  - Other heights grow by the line from bases of their own (`packages/ui/tokens.css`):
    - `--combobox-input-h` 48: the pickers' text box, a field (`:286`, used at `Combobox.vue:212`);
    - `--layout-field-min-h` 44 (`:322`);
    - `--field-row-min-h` 40 (`:307`);
    - `--settings-row-min-h` 48 (`:312`);
    - `--option-row-h` 46, a fixed `height`, not a least one (`:315`, `PropertyOptions.vue:95`);
    - `--preview-row-min-h` 40 (`:321`);
    - `--notice-min-h` 40 (`:296`);
    - `--ghost-h` 40 (`:302`);
    - `--quick-bar-h` 40;
    - `--heading-h` 52.
  - Unit 1's *As built* says the four components' own field heights went, but the picker's field kept its 48. The ADR's record doesn't say why the others stand apart.
  - Others already alias the family the right way: `--sidebar-link-h`, `--combobox-item-h`, `--settings-item-h`.
- **Canonical:** each such height either aliases a family member (`--combobox-input-h: var(--control-h)`, or the list row) or is named in ADR 237's *As built* as a kind of its own (a Settings box row, a group's heading), with its reason.
- **Guard:** a test built from the tokens. Every token whose value holds `var(--grow-line)` is either one of the five, a `var()` alias of one, or in a named list beside the test, each entry with its reason. A new base then can't arrive silently.
- **Status:** fixed (b3a11a4: the ten bases are the audit's, as accepted (its `proposed.css`), so each is named in ADR 237's As built and in `design.test.ts`' `OWN_HEIGHTS` with its reason rather than aliased; the test holds every height growing by the line to the five, a finger's form or that list; the property's option took a least height, `--option-row-min-h`)

#### R-611 Pull-backs are exempt wholesale, and two of them no longer match the padding they undo
- **Severity:** minor
- **Evidence:**
  - Unit 3 (72c31af4) rounded the tabs' padding from 14px to `var(--space-3)` (12px), but left their pull-backs at `-14px`. The first label now sits 2px left of the title, and both comments ("lines up with the title"/"heading") are stale:
    - `packages/ui/src/components/TabbedScreenTop.vue:65`, against `.tab`'s padding at `:69`;
    - `HelpScreen.vue:130`, against `:131`.
  - The spacing rule lets through any negative pixel value (`stylelint.arch.config.js:35-38`, "a pull back"). Decision 2, though, says "an offset made of other sizes is written as its parts".
  - Other literal pull-backs, several off the grid:
    - `BuiltinFieldPanel.vue:83` (-12), `DetailPane.vue:288` (-10), `DropRulesEditor.vue:151` (-4), `PropertyOptions.vue:83` (-8), `PropertySettings.vue:339` (-12), `QuickFilterBar.vue:98` (-4), `SettingsPanel.vue:46` (-12);
    - `Sidebar.vue:422` (-4, "lines up with New view's icon");
    - `TaskRow.vue:274` (-4), `TaskRow.vue:436` and `:443` (-6), `ViewEditor.vue:421` (-4).
- **Canonical:** `calc(-1 * var(--space-3))`, and likewise each pull-back as the parts it undoes.
- **Guard:** narrow the disallowed list so that a negative length in `margin` must be a `calc()` of tokens, with `design-rules.test.ts` cases for what it catches and lets through.
- **Status:** fixed (b3a11a4: every negative margin written as the parts it undoes, the tabs' and Help's back link now `calc(-1 * var(--space-3))`, lined up with the title; off-grid ones rounded by decision 2; the spacing rule refuses negative pixels but the hairline, `design-rules.test.ts` naming what it catches and lets through)

#### R-612 Two drawn sizes outside the icon steps and the text-size scaling
- **Severity:** minor
- **Evidence:**
  - `packages/ui/src/components/DetailPane.vue:253` declares a component-local `--add-tag-size: 18px` ("its 14px icon and 2px padding"). Since 4c0a6799 the + is `<Icon size="s">` (`:165`), 15px at the default size and growing with `--icon-scale`, so the fixed 18px box no longer holds what it says. The size also escapes the fixed point (no sizes outside `tokens.css`): a local custom property passes stylelint's `var(--…)` check.
  - `packages/ui/src/components/LingerRing.vue:10` draws `<svg width="16" height="16">` with no CSS size. Meanwhile `tokens.css:264` defines `--linger-ring: round(16px * var(--icon-scale), 1px)` for it ([UI-17], [UI-94]), and only the ring's box reads that token. The ring itself ignores the text size. R-595's sweep searched only `:size="N"`.
- **Canonical:** the add button's box as an icon step plus its padding, from tokens (e.g. `calc(var(--icon-s) * var(--icon-scale) + 2 * var(--space-half))`), and the ring sized by `--linger-ring` in CSS.
- **Guard:**
  - `design.test.ts` refuses a custom property declared with a length in a component's style block.
  - It also refuses an `<svg>` with numeric `width` or `height` in a component.
- **Status:** fixed (b3a11a4: the + box is `calc(var(--icon-s) * var(--icon-scale) + 2 * var(--space-half))`; stylelint refuses a component's custom property holding pixels (stylelint, the CSS checker, rather than design.test.ts); design.test.ts refuses an `<svg>` with numeric width or height. The ring already followed the text size through app.css' `:where(svg.countdown)`, which reads `--linger-ring`; its fallback attributes went)

#### R-613 `--grow-line` writes the default size again, and the test doesn't hold it
- **Severity:** minor
- **Evidence:**
  - `packages/ui/tokens.css:68` is `calc((var(--title-size) - 17) * 1px * var(--leading-text))`, beside `--grow-text` (`:67`) and `--icon-scale` (`:70`).
  - `design.test.ts`' last test holds `--grow-text`'s and `--icon-scale`'s 17 against `TEXT_SIZES.default`, but not `--grow-line`'s.
- **Canonical:** `--grow-line: calc(var(--grow-text) * var(--leading-text))`, so the default is named twice in the tokens (the size and its change), not three times.
- **Guard:** the same test asserts `--grow-line`'s form.
- **Status:** fixed (b3a11a4: `--grow-line: calc(var(--grow-text) * var(--leading-text))`, its form asserted beside `--grow-text`'s)

#### R-614 Set-up's copy key ignores a selection, against [UI-80] and ADR 144
- **Severity:** debt (a spec rule bypassed in one path)
- **Evidence:**
  - [UI-80] (`docs/spec/ui.md:125`) says: "Wherever numbered words show (here and in set-up), a selection of them copies only the words". ADR 144 lists `SYNC_DIALOG_KEYS.copy` among the keys that give way to a selection.
  - `packages/ui/src/components/SyncDialog.vue:153` is `copy: on('phrase', () => emit('copy'))`, with no `textSelected()`.
  - Its siblings do check: `DiagnosticsHelp.vue:27`, `AddDeviceDialog.vue:63`, `SettingsScreen.vue:165`.
  - faf7dd09's sweep searched for `getSelection(`, so it found three copy keys, not four.
- **Canonical:** one helper in `logic/keymap.ts` that every copy binding goes through (`copyKey(act)` → `textSelected() ? undefined : act`).
- **Guard:** a test built from the keymaps: every binding of a `Mod+C` key is made through that helper.
- **Status:** fixed (277c97b: the rule moved into `bindKeys`: a key marked `copies` in core's keymaps runs nothing while text is selected, so set-up's copy key gives way too and the components' own checks go; core's test holds every key on `COPY_KEY` to the mark, ui's test each marked key to the rule. Not the `copyKey` helper: in `bindKeys` no binding can forget it)

#### R-615 On iOS, a failed share sheet is reported without its cause
- **Severity:** minor (a suspicion about real failures; the code path is confirmed)
- **Evidence:** in `apps/app/src/download.ts:50-53`, any rejection but `AbortError` falls to `downloaded()`. With `Host.downloads` false that answers `'unsaved'` and drops `e`. The toast says the sheet didn't open, and nothing records why. §3 lists "a fallback that hides an error" under *Not*.
- **Canonical:** log `e` through the diagnostics' log (`logRaw`) on the unsaved path.
- **Guard:** signature `catch-to-fallback` reads a rejection handler that ignores its error.
- **Status:** fixed (3202158: a share sheet that failed for any reason but the person closing it is logged with its error (`FileHost.report`, `logRaw`), whatever follows; download.test.ts holds it. Not the extended `catch-to-fallback`: this handler reads `e` for its AbortError check, so the extension wouldn't see it, and the only rejection handlers that ignore their error are two sound ordering chains)

#### R-616 `stuck-reload.test.ts` copies the page's life by hand
- **Severity:** minor
- **Evidence:** `apps/app/src/stuck-reload.test.ts:50-62` re-implements page-life's hide-once rule and its `hiddenMs`, and the probe sent once per showing. It lacks e96720cb's "loaded hidden → null" case, so the stuck check is never tested against page-life's real showings. `job-measure.test.ts:166` already builds on `createPageLife` with a fake document.
- **Canonical:** build on `createPageLife` and `probedShowings`, as `job-measure.test.ts` does.
- **Guard:** a reviewer item.
- **Status:** fixed (27ec6ea: the stuck check's tests run on `createPageLife` over a fake document and `probedShowings`; they fail when page-life's loaded-hidden rule is broken)

#### R-617 Three hand-written page waits
- **Severity:** minor
- **Evidence:** `apps/app/src/reload.ts:44` (new in cc6b5ded), `stuck-reload.ts:155` and `resume-probe.ts:301` each write `wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms))`. `timing.ts` owns the page's other adapters (`windowTimers`, `windowEvery`).
- **Canonical:** `windowWait` in `packages/ui/src/logic/timing.ts`.
- **Guard:** a signature on `new Promise((resolve) => setTimeout(resolve` outside `timing.ts`.
- **Status:** fixed (27ec6ea: `windowWait` in `timing.ts`, used by the reload's wait, the stuck check and the resume trace, its page-timer hop too; signature `page-wait-by-hand`)

#### R-618 R-554 half fixed: Help opened by its key has no opener, and the signature can't see that form
- **Severity:** debt
- **Evidence:**
  - `tests/e2e/support/screens.ts:49-52`: `openHelp` takes a click or a tap only. `openSettings` has `'key'`.
  - Raw `page.keyboard.press('?')` openings remain:
    - `help-creating.spec.ts:153`;
    - `offline.spec.ts:92`, which is not among R-554's reasoned exceptions;
    - `quick-filter.spec.ts:211`;
    - `screen-keys.spec.ts:31`, `:49`, `:56`, `:103`.
  - Signature `e2e-screen-open` (`scripts/arch/test-signatures.ts:110`) doesn't match `press('?')`. It also lists the built-in views' names by hand, twice, against rule 4.
- **Canonical:** `openHelp(page, 'key')`, which waits for the job.
- **Guard:** the signature reads the key form, and takes its view names from the built-in views' catalogue.
- **Status:** fixed (a147aeb: `openHelp(page, 'key')`, used at every raw `?` but the production build's reasoned exception; `e2e-screen-open` reads `keyboard.press('?')` and takes the view names from `BUILTIN_VIEWS`)

#### R-619 A slow machine's stretch is written three times, outside the module that claims every such setting
- **Severity:** debt
- **Evidence:**
  - The three stretches:
    - `playwright.config.ts:33-34` (×3: 90/30 s, 15/5 s);
    - `tests/e2e/support/timing.ts:12` (`scaledMs`, ×5);
    - `vitest.config.ts:75` (`slowMachine() ? replicaTimeoutMs()`).
  - `scripts/lib/load-limits.ts:1-6` says it holds every such setting.
  - So on the VPS `within(5_000)` waits 25 s while the default expect waits 15 s.
  - Beside it, signature `test-timeout-literal` (`test-signatures.ts:44`, `timeout:\s*\d`) matches digits only, and a bound written as a name passes unseen. The review of 9911e06 found such bounds by hand: `tests/chaos/browsers.spec.ts:142,145` `{ timeout: AGREE_MS }`.
- **Canonical:** one `SLOW_MACHINE_FACTOR` in `load-limits.ts`, read by `scaledMs` and both configs.
- **Guard:** a `load-limits` test. The signature also reads a `timeout:` given a name that isn't from `within`, `hangMs` or `scaledTimeout`.
- **Status:** fixed (a147aeb: one `SLOW_MACHINE_FACTOR` in `load-limits.ts`, `slowMachineMs` and `hangBoundMs`, read by both configs, `scaledMs` and `hangMs`; signature `slow-machine-stretch`, the collector reading root configs; `test-timeout-literal` also reads a constant this file defines without a stretch: a name imported, `LINGER / 2` and `pastCountdown(…)` still pass, as the signature's tests already required)

#### R-620 R-591 half fixed: comment strippers and import readers by hand beside `codeOf`
- **Severity:** minor
- **Evidence:**
  - **CSS comments stripped by hand:** `packages/ui/src/logic/design.test.ts:142`.
  - **Objective-C comments stripped by hand:** `tests/integration/objc-selectors.test.ts:42`. A `//` inside an `@"…"` string is eaten.
  - **Components read raw:** `checkbox-tap.test.ts:26-27`, `command-labels.test.ts:33,65,150`.
  - **Import readers on raw text:**
    - `packages/ui/src/logic/every-module-tested.test.ts:37-42`, new in f9ff2802: a commented-out `import` marks a module tested;
    - `scripts/test-impact/strict-snapshots.ts:24-26`;
    - `tests/integration/evolu-adapter.test.ts:171`.
  - The new coverage rule lives in a test file, not in a tested `scripts/lib` module.
- **Canonical:** `scripts/lib/comments.ts`' `codeOf`/`withoutComments`, and one `importsOf(path, text)` built on it.
- **Guard:** `importsOf`'s tests (a commented import among them). A signature on `.replace(/\/\*` and `/\/\/.*$/` in tests outside `comments.ts`.
- **Status:** fixed (709fb4d: one `importsOf(path, text)` in scripts/lib/imports.ts on `codeOf`, tested with a commented-out import, used by every-module-tested, strict-snapshots and the polyfill-order test; design.test.ts, objc-selectors and nine component scans read through `codeOf`; signature `comment-stripped-by-hand`. template-whitespace's `<!--…-->` removal between two template nodes stays: blanking would change the gap it checks)

#### R-621 The deploy scripts read their flags by hand beside `argv.ts`, and the README test fits those hand forms
- **Severity:** minor
- **Evidence:**
  - Hand flag readers, each with a different missing-value rule:
    - `scripts/lib/deploy-relay.ts:27-34` (`take`);
    - `scripts/lib/deploy-web.ts:83` (`overrideArg`), `:123` (`projectArg`), `:158`.
  - `scripts/lib/argv.ts` says it is the one reading for every script.
  - `tests/integration/deploy-readmes.test.ts:11-13` (9712f412) finds the flags by a regex over those hand forms.
- **Canonical:** `arg()`, with a required-value check. Each deploy script declares its flags in a table, and the README test reads that table.
- **Guard:** the README test built from the tables.
- **Status:** fixed (2fe0e8d: `arg` takes `needs`, `positionals` the rest; `DEPLOY_FLAGS` and `RELAY_DEPLOY_FLAGS` read through it; the README test is built from the tables and fails on a flag read by hand)

#### R-622 R-578 half fixed: short weekday and month names still indexed by hand, and the signature can't match them
- **Severity:** debt
- **Evidence:**
  - Signature `weekday-names` (`scripts/arch/date-signatures.ts:73`) has `\bWEEKDAY_NAMES\[`, which can't match `SHORT_WEEKDAY_NAMES[` (`_` is a word character) or any month table.
  - **Short weekday names by index outside `dates.ts`:**
    - `packages/core/src/repeat-phrase.ts:270` (`dayName`);
    - `packages/filter/src/format.ts:188`.
  - **Month names by index:**
    - `packages/core/src/repeat-builder.ts:250`, which bypasses core's own `monthName` (`repeat-phrase.ts:294`);
    - `packages/ui/src/logic/format.ts:165`;
    - `repeat-phrase.ts:294` itself.
  - The owner already has `dayMonthText` and `shortWeekday` (`packages/filter/src/dates.ts:75`, `:139`).
- **Canonical:** filter's `dates.ts`, with `shortWeekdayOf(isoDay)` beside `weekdayNameOf`, and `monthNameOf`/`shortMonthOf`.
- **Guard:** the pattern `(?:SHORT_)?(?:WEEKDAY|MONTH)_NAMES\[` outside `dates.ts` (test support exempt), with a test case for each form.
- **Status:** fixed (f41302f: `shortWeekdayOf`, `monthNameOf`, `shortMonthOf` in filter's dates.ts, every lookup by index moved onto them, the tables no longer exported from filter's index; `weekday-names` and `month-names` read `(SHORT_)?…_NAMES[` and a map over either, a test case per form)

#### R-623 Core's UI port keeps a stale, partial list of Help's pages
- **Severity:** minor
- **Evidence:**
  - `packages/core/src/commands/registry.ts:121`: `openHelp: (page?: 'creating' | 'syntax' | 'keys')`. The pages are `HelpPageKey` (`packages/ui/src/logic/screens.ts:28`), which also has `'diagnostics'` and `'about'`. No core caller passes a page; the one call is `trash.ts:67`, `openHelp()`.
  - `HelpPageKey` and `SettingsSection` (`screens.ts:8`) are unions written beside their tables (`screens.ts:49`, `SettingsScreen.vue:42`).
- **Canonical:** drop the parameter from the port, and derive each union from its table (`as const`).
- **Guard:** the type, once derived.
- **Status:** fixed (7d7e8d9: the port's `openHelp()` takes no page; `HelpPageKey` and `SettingsSection` derived from `HELP_PAGES` and `SETTINGS_SECTIONS`, the latter moved to `screens.ts`)

#### R-624 Records and comments left behind by the range
- **Severity:** minor
- **Evidence** (§6: a comment that is touched loses its history references):
  - **Lines touched in the range that kept their ids:**
    - `apps/app/src/tauri-notifier.ts:5-6` (B-157, R-439, R-482; 0d127148; also past 120 columns);
    - `tests/integration/tauri-config.test.ts:159`, a test title ("review F2 of fbd8c09", bd5a0147);
    - `apps/app/src-tauri/src/background.rs:31` (R-493);
    - `scripts/lib/deploy-web.ts:60` (B-105, 8be6b37e);
    - `apps/app/src/state/phone-history.ts:240` (D74, 062ba8f6);
    - `scripts/arch/arch.test.ts:193` (R-243) and `:760` (R-67);
    - `scripts/docs-links.ts:3` (Q84, 8d86e702).
  - **A comment over the wrong signature:** `scripts/arch/host-signatures.ts:15` ("the page's lifecycle has one owner") now heads `text-selected-by-hand`, which faf7dd09 inserted. `page-life-listener` (`:24`) is left with no comment.
  - **A comment that goes stale at the next release:** `packages/core/src/app-info.ts:9-10` names the current version's numbers ("0.9.0 the first release…").
  - **Owner rows behind the code:**
    - `docs/owners.md:152` (the reloads) lacks `afterFailedStart` and `ReloadReason`;
    - row 103 lacks `job-measure.ts` and the trace's `hiddenAt()` read (R-604).
- **Canonical:** drop the ids from the touched lines, move the comment, keep the policy in `app-info.ts` without the numbers, and complete the rows.
- **Guard:** a reviewer item (`cinnabar/history-reference` counts per file, so a touched line keeping its id passes).
- **Status:** fixed (7673f63: ids dropped from the touched lines, the comment back over `page-life-listener`, app-info's comment without the numbers, the reloads' row completed; row 103 in 3202158)
