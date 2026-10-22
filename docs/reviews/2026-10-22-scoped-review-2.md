# Scoped review, 2026-10-22, the second (ADR 170)

Reviewed up to: `c4910aa`

This review follows [prompt.md](prompt.md), section "Scoped review". It covers 86622bc..c4910aa6: 26 commits. They hold the fixes of the first scoped review's R-213–R-229, R-206's long-press (739c1db–a78e68e), ADR 171's scanner (da3f013–aea6032), `npm run large-export` (c4910aa), and the Phase 5 decisions and handoff docs. Ids continue from [2026-10-22-scoped-review.md](2026-10-22-scoped-review.md)'s last one, R-229.

**The file name.** Today is the same date as the previous report, and ADR 170's name, `YYYY-MM-DD-scoped-review.md`, can hold only one report a day. So this report is `-2`, which `scripts/arch/periodic.ts` doesn't read (R-239). Until that is fixed, `verify:commit` and `test:report` still count from `86622bc`.

**How it was done.** One reviewer read the range's diff and searched the whole repo for each concept the range touched: the scanner (camera, decoder, test pictures, headers, spec, ADRs), the long-press and the right-click menus, "sorted by hand?", the import's depth check, the stored title, view commands, the platform reading, the window's sync state, property lookup, relative paths in scripts, and the review-report tooling.

**Found fully fixed:** R-213, R-216, R-219, R-220, R-221, R-222, R-223, R-224, R-226, R-227, R-228, R-229 (D32's acceptance of the overlap is recorded). The long-press has one owner (`long-press.ts`), every right-click menu goes through `ContextMenu.vue`, and Reka's own long-press is turned off in that one place. The scanner names jsQR only in `qr-scan.ts`, and its words are in core. Half-fixed: R-214 (R-237), R-215 (R-236), R-217 (R-235), R-218 (R-234), R-225 (R-238). No finding is structural.

## Findings

#### R-230 ADR 171's spec and ADR edits stopped at [UI-23]: [SYNC-22] still says the camera is off, and ADR 146 still says jsQR never ships
- **Status:** done, 2026-10-22: [SYNC-22] allows the camera to the app's own page (ADR 171); ADR 171 amends ADR 146's decision 5 (jsQR ships) and ADR 141, both linked back; [UI-80] names Join's scanner. Guard: `docs:check`'s `decisionProblems` refuses an `Amends:` that names a decision its ADR doesn't have (each numbering form in the corpus, tested). (review F1, F4, F7 of 96c95df) The check reads every decision a clause names (lists, ranges, a bare second one, one after other words) and counts only the amended ADR's Decision section; ADR 171 amends ADR 146's decisions 3 and 5. A clause ends at a `;` or a sentence's end outside parentheses (review F1 of 66cd6a8): a mutation of every decision number in the corpus's `Amends:` lines is caught but the amending ADRs' own (ADRs 080, 102, 124).
- **Severity:** debt (a security spec and an accepted ADR contradict the code, and a test tagged with that spec ID asserts the opposite of its text).
- **Evidence:**
  - `docs/spec/sync-security.md:50` ([SYNC-22]): the web build's headers "turn off the camera, microphone and location". The code says `camera=(self)` (`scripts/lib/csp.ts:40`), and the test tagged `[SYNC-22]` asserts it (`tests/integration/web-headers.test.ts:24,28`). ADR 171 decision 4 changed it, so rule 8's spec edit is missing.
  - `docs/adr/146-adding-a-device.md:17`, decision 5: jsQR is "a dev dependency of `packages/ui`… it never ships". It is now a runtime dependency (`packages/ui/package.json:30`), loaded by the app (`packages/ui/src/logic/qr-scan.ts:33`).
  - ADR 146's Status (`:3`) and ADR 171's header (`docs/adr/171-scanning-the-add-a-device-code.md:5`) both say ADR 171 amends ADR 146's "decision 6". ADR 146 has five decisions (`:13-17`). The decision ADR 171 actually overturns is decision 5, and its Status still says "jsQR, dev only".
  - ADR 171's "Where this lives" lists "[UI-80] (the code is scanned by *Join*'s scanner)". [UI-80] (`docs/spec/ui.md:107`) was not changed in the range: it still says only "a code your other device scans", with nothing about *Join*'s scanner.
  - ADR 141 (`docs/adr/141-the-qr-code-library.md:3`, and its row at `docs/adr/README.md:145`) says it was amended by ADR 146 for "the test's decoder". Nothing says the decoder now ships, through ADR 171.
- **Canonical:** the spec and the ADRs say what ships. [SYNC-22]: "allow the camera for the app's own origin only (ADR 171), turn off the microphone and location". ADR 146's Status: "decision 5 amended by ADR 171: jsQR is a dependency of `packages/ui`, loaded only when Join scans". ADR 171's `Amends:` line names decision 5 (and decision 3's "the phone app scans it in phase 5", if that is what "decision 6" meant). [UI-80] says the code is scanned by *Join*'s *Scan the code* ([UI-23]). ADR 141's Status and its README row are amended by ADR 171 too.
- **Steps:** a docs-only unit: the five edits above.
- **Spec/ADR:** these are the spec and ADR edits.
- **Guard:** `docs:check` could refuse an `Amends: ADR n (decision k)` whose ADR n has no decision k. That is a check built from the ADRs themselves. A spec ID whose tagged test asserts a value its text contradicts can't be checked mechanically, so for that: a reviewer item in `commit-review.md`, "a header, permission or dependency change: the spec ID that names it says the same".
- **Lesson:** lesson 2 (a contract changed in one layer). Here the layer left behind was the spec and the ADR text.

#### R-231 "The camera isn't available" is also shown when the decoder fails to load, and it tells the person to change the device's settings
- **Status:** done, 2026-10-22 (D34): `ScanEnd` tells `{ unavailable }` (the camera) from `{ failed }` (the read), with words of its own (`SCAN_FAILED`); [UI-23] and ADR 171 say so. The dialog maps each way a scan can fail to its words through an exhaustive function (`scanWords`), and the e2e test shows the read's failure words (review F5 of 96c95df).
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/logic/qr-scan.ts:22`: `ScanEnd`'s `{ unavailable }` is documented as "no camera (with the browser's reason)".
  - `qr-scan.ts:77-78`: a read that throws, "the decoder's chunk didn't load, or it threw", also ends with `{ unavailable: reason }`.
  - `readCode` (`:31-39`) expects that case ("offline, a deploy in between").
  - `packages/ui/src/components/SyncDialog.vue:66` maps every `{ unavailable }` to `SCAN_UNAVAILABLE` (`packages/core/src/account.ts:48`): "The camera isn't available here. Allow it in this device's settings…". After a decoder failure the camera was granted and working, so that advice is wrong.
  - [UI-23] and ADR 171 decision 5 describe only a camera that can't be used: "refused, none, or the browser's error".
  - `qr-scan.test.ts`'s `pictureFails` case pins the merged outcome.
- **Canonical:** `ScanEnd` tells the two apart, for example `{ unavailable }` for the camera and `{ failed }` for the read. Core holds the words for each. For a failed read, a sentence that doesn't mention the device's settings, e.g. "The scanner couldn't start. Try again, or paste the text or type the words."
- **Steps:** split the type. SyncDialog maps each end to its words. Add the case to [UI-23] and a sentence to ADR 171 decision 5. Change the unit test to the new end.
- **Spec/ADR:** [UI-23] (one sentence); ADR 171 decision 5. The words are an open question for the owner, or a delegated decision.
- **Guard:** the type. With two variants, the dialog can't show the camera's words for a read that failed without saying so.

#### R-232 *Scan the code* is the only action in the sync dialog with no declared key and no key hint
- **Status:** answered, 2026-10-22 (D35): no key; [UI-23] says why (a device with a camera; Tab reaches it).
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/SyncDialog.vue:164`: a plain `@click="startScan"` button with no `<kbd>` and no `withKey` title.
  - Every other action in the dialog has a key declared in `SYNC_DIALOG_KEYS` (`packages/core/src/commands/keymaps.ts:130-139`) and shows it, including the two that aren't commands: *Copy* (`Mod+C`) and *Export first* (`Mod+E`, ADR 144's pattern).
  - The fixed point "every user action has a command and a keyboard path" is met only by Tab. Neither [UI-23] nor ADR 171 says why this action is different.
- **Canonical:** ADR 144's pattern for a dialog's own action: a declared key in `SYNC_DIALOG_KEYS`, active only on the Join page while a camera exists and not scanning, shown in the button's title and `<kbd>`. A `Mod+` chord, since the phrase field has the focus. If the owner prefers no key for a camera action, ADR 171 says so as a reasoned exception (rule 12).
- **Steps:** add the key, bind it through `bindKeys` with the `scanning` and `camera` guards, show it, and extend the e2e scan test to start a scan by the key.
- **Spec/ADR:** [UI-23] names the key, or ADR 171 records the exception.
- **Guard:** a test built from the catalogue: every `<button>` in a dialog component either names a `*_DIALOG_KEYS` entry or a command, or is on a reasoned list. Only a reviewer item if that is too costly.

#### R-233 The app's code drawn as a picture is built by three copies of one test helper
- **Status:** done, 2026-10-22: `codePicture` in `packages/ui/src/testing.ts`, used by `qr.test.ts`, `qr-scan.test.ts` and `tests/perf/scan.test.ts`. The round trip is `qr.test.ts`'s alone (review F3 of 96c95df).
- **Severity:** minor.
- **Evidence:** each of these turns `qrModules(...).dark` into RGBA pixels, dark on light, `scale` pixels a module, with the same nested loop:
  - `packages/ui/src/logic/qr.test.ts:7-17` (`read`);
  - `packages/ui/src/logic/qr-scan.test.ts:9-21` (`pictureOf`);
  - `tests/perf/scan.test.ts:16-29` (`picture`, offset on a larger white ground).

  The e2e test draws it a fourth way, on a canvas in the page (`tests/e2e/sync-setup.spec.ts:71-89`), which can't share Node code. `qr.test.ts`'s round trip ([UI-80]: the code reads back as its text) now duplicates `qr-scan.test.ts`'s reads through the same `readCode`.
- **Canonical:** one `pictureOf(text, { scale, ground? })` beside `qr-scan.ts`, in a testing module that the unit and perf tests import (as `packages/core/src/testing.ts` is used). Keep the [UI-80] round trip in one file.
- **Steps:** extract the helper, point the three tests at it, and merge or delete the duplicated round trip.
- **Spec/ADR:** none.
- **Guard:** jscpd let these through, since each copy is under its threshold. A reviewer item: "a test fixture another test already builds".

#### R-234 "Sorted by hand?" still has two functions, a flag one level down, and `architecture.md` names the old owner (R-218 half-fixed)
- **Status:** done, 2026-10-22: `ordersByHand` is the only answer (`isManualSort` folded into it); `planListDrop` takes the view; `listDropAt`'s option is `byHand`, which drag.ts gives as `ordersByHand(d.view())`; `architecture.md` names `ordersByHand`. The guard is the type: `isManualSort` is gone.
- **Severity:** minor.
- **Evidence:**
  - `docs/architecture.md:33` names `isManualSort` as the owner of a view's sort. R-218 made `ordersByHand` the one answer (`packages/core/src/sorting.ts:41-46`, whose comment says so).
  - `sorting.ts:39` keeps `isManualSort` exported beside it. Its only callers are `ordersByHand` and `sorting.test.ts:27`, so there are still two names for one question.
  - `packages/core/src/tasks.ts:346-349`: `planListDrop(…, manualSort: boolean)` still takes the answer as a flag (from `operations/tasks.ts:117`).
  - `packages/ui/src/logic/drag.ts:79-82`: `listDropAt` takes `manual: boolean`.
  - `apps/app/src/drag.ts:77-80` wraps `ordersByHand` as `viewSorted = !ordersByHand(…)`, then passes `manual: !viewSorted(d)` (`:88`): a double negation of the one answer.
- **Canonical:** `ordersByHand(view)` is the only function. `isManualSort` folds into it (it is `sortingOf(view).kind === 'manual'`). `planListDrop` takes the `view` as the operations do. drag.ts drops `viewSorted` and passes `ordersByHand(d.view())` as `listDropAt`'s option. `architecture.md` §1 names `ordersByHand`.
- **Steps:** one unit in core, ui logic and the app, plus the §1 row (`docs/architecture.md` is at budget, B-43: the row only swaps a name).
- **Spec/ADR:** none.
- **Guard:** signature: `isManualSort` and `manualSort` nowhere outside `sorting.ts` (or the name gone, which is the type).
- **Lesson:** lesson 1. The fix reached the operations R-218 listed, not the helper below them or the ownership table.

#### R-235 The import builds a task's tree entry from a row twice, and reads `parent_id` in a third way (R-217's fix)
- **Status:** done, 2026-10-22: `treeTask(row)` beside `TreeTask` (import-checks.ts), used by both, reads `parent_id` with `textOrNull` as core's decode does.
- **Severity:** minor.
- **Evidence:**
  - `packages/core/src/operations/import.ts:75` (`asTree`) and `packages/core/src/operations/import-checks.ts:107` (`fileTree`) each write `{ id: String(r.id), parent_id: r.parent_id == null ? null : String(r.parent_id), title: storedTitle(r.title) }`.
  - Core's decode reads a stored `parent_id` with `textOrNull` (`packages/core/src/tasks.ts:105`). There, a number becomes null rather than `"5"`. So a non-text `parent_id` in a file is a parent in the depth check and none in the decode.
- **Canonical:** one `treeTask(row): TreeTask` exported beside `TreeTask` in `import-checks.ts`, used by both. It reads `parent_id` with `textOrNull`, as the decode does, so the depth check counts the tree the app will read.
- **Steps:** extract it, use it in both places, and add a test case (a file row whose `parent_id` is a number).
- **Spec/ADR:** none.
- **Guard:** the function's single definition, plus a signature for `parent_id == null ? null : String(` in core.

#### R-236 Property lookups by key in forms `property-lookup` doesn't match (R-215's class)
- **Status:** done, 2026-10-22: `findPropertyByKey` is generic over a property's shape; `viewChips` and `viewProblems` use it; signature `property-lookup` catches `.filter`, `.findIndex`, `.every` and the `flagged` and `hidden` lists too.
- **Severity:** minor.
- **Evidence:**
  - `packages/core/src/view-chips.ts:20`: `properties.filter((p) => p.key === k)`, a lookup by key written as `.filter`.
  - `packages/core/src/views.ts:250`: `schema.flagged.some((p) => p.key === f)`, over the flagged list.
  - The signature (`scripts/arch/signatures.ts:486`) matches only `properties`/`allProperties(…)` followed by `.find`/`.some`. The owner is `findPropertyByKey` (`packages/core/src/query.ts:180-181`, which takes `flagged`).
- **Canonical:** `viewChips` maps `chip_props` through `findPropertyByKey` (or a generic one for its `Pick` shape). `viewProblems` asks whether the key is one of the reserved ones through the owner, e.g. `findPropertyByKey(schema, f, { flagged: true })` and that property not being in `schema.properties`, or a `isFlaggedKey(schema, key)` beside it in `query.ts`.
- **Steps:** two call sites, then widen the pattern to `.filter` and to `flagged` lists, with these two lines as its caught cases.
- **Spec/ADR:** none.
- **Guard:** the widened signature.
- **Lesson:** lesson 8 (a guard built for one form).

#### R-237 The user agent is still read a second time for the Safari line, and App.vue's comment says otherwise (R-214 half-fixed)
- **Status:** done, 2026-10-22: App.vue reads the user agent once and hands it, with the platform, to `browserHost`. Signature `user-agent-read-twice` (review F6 of 96c95df). `browserHost` takes only `standalone` of the navigator, so its type can't read the user agent again (review F4 of 66cd6a8).
- **Severity:** minor.
- **Evidence:**
  - `apps/app/src/App.vue:36-37` says "the browser read once; the device's name, its keys and the Safari tab ([UI-40]) all come from it".
  - `browserHost` reads `nav.userAgent` again (`apps/app/src/keep-data.ts:23-24`) and hands it to `isIosSafari`.
  - R-214's canonical approach was "App.vue reads the host once". The classification is now in core, once, but the reading isn't. The signature `platform-read-twice` (`scripts/arch/signatures.ts:373`) watches only `platformName(`, not `userAgent`.
- **Canonical:** App.vue reads `navigator.userAgent` and `maxTouchPoints` once into one value, computes `isIosSafari(thisPlatform, userAgent)` there, and hands `browserHost` the boolean. `browserHost` then reads only `standalone` and the display mode. Alternatively, fix the comment to say the user agent is read twice and why that is harmless (it can't change).
- **Steps:** a few lines in App.vue and keep-data.ts, with the test's `browserHost` calls.
- **Spec/ADR:** none.
- **Guard:** signature: `navigator.userAgent` / `.userAgent` only in App.vue (product scope).

#### R-238 The relative-path guard still misses a path held in a constant; bench's was found by hand (R-225 half-fixed)
- **Status:** done, 2026-10-22: `relative-path` catches a file call handed a constant that its file declares as a relative path literal (`relativeConstant`), and lets one declared through `join(REPO_ROOT, …)` through; tested both ways.
- **Severity:** minor.
- **Evidence:**
  - c4910aa's message says it: `scripts/bench.ts`'s `BASELINE = 'tests/perf/baseline.json'` was "the relative path R-225's class; a variable, so the signature missed it". It was fixed by hand (`scripts/bench.ts:13`). The signature `relative-path` (`scripts/arch/signatures.ts:531`) still matches only a string literal as the first argument of an `fs` call or `cwd:`.
  - A search of `scripts/` and `tests/` for an `fs` call on a bare identifier found no other cwd-relative constant at HEAD. So this is the guard's gap, not a live bug. Rule 4 asks that a lesson be closed by a guard.
- **Canonical:** a repository path is written once, through `join(REPO_ROOT, …)`, where it is declared.
- **Steps:** widen the signature to a module-level `const X = '<docs|tests|packages|apps|scripts|infra>/…'` whose value isn't wrapped in `join(REPO_ROOT,`/`resolve(REPO_ROOT,`. The test-impact constants that are globs or path prefixes for matching, not reads (`scripts/test-impact/strict-snapshots.ts:71`, `scripts/arch/baseline.ts:91-92`, already joined at use), become reasoned exceptions, or the pattern only fires where such a constant reaches an `fs` call in the same file.
- **Spec/ADR:** none.
- **Guard:** that signature.
- **Lesson:** lesson 8.

#### R-239 ADR 170's report name can't hold two scoped reviews on one day
- **Status:** done, 2026-10-22: a later scoped review the same day is `-2`, `-3`; `newestReview` ranks by date, kind, then that number; the prompt and ADR 170 say so; `test:report` now counts from this report.
- **Severity:** minor (it applies now: this report).
- **Evidence:**
  - `scripts/arch/periodic.ts:13` (`ANY_REVIEW = /^\d{4}-\d{2}-\d{2}-(architecture|scoped)-review\.md$/`) and `newestReview` (`:32-35`, ranked by date and kind only) allow one scoped report per date.
  - `docs/reviews/prompt.md` ("Output: `docs/reviews/YYYY-MM-DD-scoped-review.md`") and ADR 170 decision 1 say the same.
  - `2026-10-22-scoped-review.md` already exists, so this second report on 2026-10-22 had to be named `-2`. `newestReview` ignores that name, so `scopedReview` keeps counting product commits from `86622bc` and will keep saying a review is due.
- **Canonical:** the name allows a same-day sequence, `YYYY-MM-DD-scoped-review[-n].md`. `ANY_REVIEW` accepts the suffix, and `newestReview` ranks by date, then kind, then `n`. The prompt and ADR 170's "Where this lives" say so. Alternatively, a later scoped review on the same day is appended to that day's file, with its own `Reviewed up to:` line, and `reviewedUpTo` takes the last one. The suffix is simpler and keeps one report per file.
- **Steps:** the regex and the rank, a case in `scripts/arch/arch.test.ts` beside `:1168-1170` (`2026-10-25-scoped-review.md` and `2026-10-25-scoped-review-2.md`: the second wins), and the prompt's output line. Then this report is found as it is named.
- **Spec/ADR:** a one-line amendment to ADR 170 (the name).
- **Guard:** that test.

#### R-240 [UI-50] still says "the menu is for the mouse" beside its new long-press sentence
- **Status:** done, 2026-10-22: [UI-50] says the menu is for the mouse and, by a long-press, touch.
- **Severity:** minor.
- **Evidence:** `docs/spec/ui.md:53` ([UI-50]) now says "On a touch screen a long-press does what a right-click does, on the row pressed (R-206, Q93)". The same paragraph still ends "The menu is for the mouse; every item is also reachable from the keyboard…". [UI-57] and [UI-63] got their long-press clauses without that contradiction.
- **Canonical:** "The menu is for the pointer and touch; every item is also reachable from the keyboard…" (or drop the clause).
- **Steps:** one sentence.
- **Spec/ADR:** this is the spec edit.
- **Guard:** none worth adding (a reviewer reading the edited paragraph whole).

## Open questions for the owner

- R-231: the words for a scanner that couldn't start although the camera was allowed (the decoder didn't load).
- R-232: a key for *Scan the code*, or a reasoned exception in ADR 171 (an action that needs a camera, so it's for touch devices).
