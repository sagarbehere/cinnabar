# Scoped review: 826eb188..a08d227c

Reviewed up to: `a08d227`

- **The sweep** (ADR 186 decision 4): `npm run perf:sweep` on a08d227. The desktop half passed. The phone half was not measured at a load of 66.5; run again alone on a quiet machine (2026-12-05), it passed (13.8 min).
- **The arch baseline** went from 3818 to 3800 (−18), all in `eslint/cinnabar/history-reference` (3735 → 3717). No file's count rose under any rule.
- **The 2026-12-02 review's findings:** R-625–R-633 are all fixed, and none is half fixed:
  - page-life's `mark()` and `shownThroughout` are read by the start's line and the guard's late paint.
  - Each showing carries `hiddenAgainAt`/`hiddenAgain`. The `.onHidden(` listeners left (`resume-probe.ts:262`, `stuck-reload.ts:68`) act on a hide and are on `hide-listener`'s list.
  - `KeptPlace` is one map.
  - `LogLine` and `HELD_STEPS` come from `repeat-hold.ts`. No `log: async (step` fake is left.
  - `updateOutcome` is in `updates.ts`.
  - `versionsIn` reads through `VERSION_LINES`.
  - `windowPainted` waits through `afterPaint`.
  - R-633's records are corrected.
  - The follow-up B-241 is still open in the backlog.

**What the range touches:**
- **Counts without Someday** (ADR 248):
  - `view-counts.ts`: `ViewCount`, `filterCount` and `viewCounts` in one statement; `countChoice`, `countByDefault`, `storedCount` and `badgeNumber`; `viewCountParts` and `shownCountText`.
  - The view editor's *Count in sidebar* select, and its preview counted by `filterCount`.
- **The header laid out by the list's width alone** (ADR 249 and its two amendments):
  - `ScreenHeader.vue`'s container, `--header-beside-w`, `headerLineText` and `HEADER_SEPARATOR`.
  - The phone's two lines (`ViewSubtitle` `lines`).
  - The quick filter's bar: its words on one line, its note on a line of its own, `quickFilterNote` with the parser's message.
  - The pill's cap removed.
- **The key queue** ([CMD-28]): `keyTurn`'s `'closed'`, and the runner's `typedHere` with its resets (805c3be, c646ce7, 0e65ea6, e8dd39a).
- **The previous review's fixes:** listed above.
- **Other changes:**
  - The Mac release's notes from the CHANGELOG (`versionChanges`, `RELEASE_NOTES_LIMIT`).
  - ADR 246: no GitHub workflow. CI is gone from `spec-check`, `machine-reach` and the Playwright configs, and no reader of `CI` or `SPEC_CHECK_BASE` is left.
  - Release 0.10.1.
  - ADR 247 (proposed).
  - Docs.

## Findings

#### R-634 A key burst's bookkeeping is split between `keyTurn` and the runner: three counters and flags, reset by hand at four places, each found by a review
- **Severity:** debt. The rule now works: each of the three rounds' cases has a store test. But each round of this unit's review found one more reset that had been missed (c646ce7, F1; 0e65ea6, F1), which is the accretion pattern of priority 4.
- **Evidence:**
  - **The decision** is in `apps/app/src/escape.ts:76-98` (`keyTurn`). It is pure and unit-tested, and it takes the burst's state as two inputs, `afterTyped` and `afterDropped`.
  - **The burst's state and its changes** live inline in the store's `keyRunning` (`apps/app/src/state/commands.ts:354-399`): `typedWaiting`, `burstDropped` and `typedHere`.
    - `[burstDropped, typedHere] = [false, false]` is written three times: at a burst's start (`:373`), after `'closed'` (`:385`) and after `'run'` (`:398`).
    - `typedHere` is set by a typed character (`:394`) and cleared by a choosing key (`:395`). To do that, the runner imports `CHOOSING` from `escape.ts`. Until 0e65ea6 that list was private to `forField`.
  - The input `keyTurn` is given is put together by the caller: `afterTyped: afterTyped && typedHere` (`:377`).
  - **The tests:** only the store tests prove the transitions (`apps/app/src/state/commands.test.ts`, the bursts added by 805c3be, c646ce7, 0e65ea6 and e8dd39a). `escape.test.ts` sees one key at a time.
- **Canonical:** one value for the burst beside `keyTurn` in `escape.ts`, for example `type Burst = { dropped: boolean; typedHere: boolean }`. A pure `keyTurn(s, closeScreen, key, burst)` returns `{ turn, burst }`, the next burst included, covering the start of a burst, `'closed'`, `'run'`, a character, a choosing key and a drop. The runner keeps one `let burst` and only assigns what `keyTurn` returns. `CHOOSING` goes back to being private.
- **Guard:** the type. With the next burst being `keyTurn`'s return, a turn kind can't be added without saying what it does to the burst. Unit tests in `escape.test.ts` take each transition in turn: each `KeyTurn` kind from a burst with characters typed and from one with a dropped key. The store's burst tests stay as the wiring's proof.
- **Status:** fixed (6fe4b03, f592c39: `escape.ts`'s `Burst`; `keyTurn(s, closeScreen, key, burst)` returns `{ turn, burst }`, every kind's next burst decided in `burstAfter`; the runner keeps one `let burst`; `CHOOSING` private; `escape.test.ts` takes each kind from a typed burst and a dropped one)

#### R-635 The header's date line is put together twice: core's `headerLineText` for the tooltip, and `ViewSubtitle`'s template for what is drawn
- **Severity:** debt
- **Evidence:**
  - **Core's version:** `packages/core/src/view-counts.ts:122-128`, `headerLineText(date, count, selected, selecting)`. It joins the date, the count's parts and, `selected > 1 && !selecting`, "N selected". `ViewHeader.vue:102` passes its result as `ScreenHeader`'s `subtitleText` (the tooltip, ADR 249 decision 3).
  - **The template's version:** `packages/ui/src/components/ViewSubtitle.vue:20-31` draws the same line from the same props, with its own copy of the rule (`(selected ?? 0) > 1 && !selecting`, `:24`) and its own placing of `HEADER_SEPARATOR`.
  - So the text that is drawn and the tooltip that is meant to say it in full are two implementations. A change to when "N selected" shows, or to the order of the parts, has to be made in both, and nothing compares them.
  - **`ScreenHeader` takes the subtitle twice,** as a slot and as `subtitleText` (`ScreenHeader.vue:12-14, 32`). Every caller has to keep the two equal by hand. `TrashScreen.vue:80-81` passes `trashCountText(rows.length)` to both.
- **Canonical:** core gives the line's parts once. For example, `headerLineParts(date, count, selected, selecting): { parts: string[]; selected?: string }` holds the rule for when "N selected" shows. `headerLineText` joins those parts, and `ViewSubtitle` draws those parts (the selected part as its button), so neither restates the rule. `ScreenHeader` takes the subtitle's text once and draws its tooltip from it. The Trash passes one text.
- **Guard:** the type. `ViewSubtitle` takes the parts object, not `selected`/`selecting`, so it has nothing to decide. A core test of `headerLineParts` covers fewer than two selected, two, and two while selecting.
- **Status:** fixed (8db0e24: core's `headerLine` gives the line's parts with the rule for "N selected"; `headerLineText(line)` joins them; `ViewSubtitle` takes a `HeaderLine`; `ScreenHeader` takes one `subtitle` text, drawn by default; the Trash passes one)

#### R-636 The quick filter's state keeps the parser's message twice: in `note` and in `why`, which is read only to decide whether *Syntax* is offered
- **Severity:** minor
- **Evidence:**
  - ADR 249's amendment, decision 4, put the reason into the note: `quickFilterNote` returns `Not a filter yet: ${r.error}` (`packages/core/src/quick-filter.ts:50`).
  - The store still sets `why: r.kind === 'incomplete' ? r.error : null` beside it (`apps/app/src/state/quick-filter.ts:56`, and its blanks at `:37` and `:84`; the field is declared at `apps/app/src/state/app-state.ts:239`).
  - Its one reader is `:syntax="store.state.quick.why !== null"` (`apps/app/src/AppListScreen.vue:59`).
  - So "is this text not a filter yet" is decided in two places, core's note and the store's `why`, and the same message is stored twice.
- **Canonical:** core answers both from the reading. Either `quickFilterNote` returns `{ text, offersSyntax }`, or a `quickFilterOffersSyntax(r)` sits beside it. The state holds that answer (`syntax: boolean`) in place of `why`.
- **Guard:** the type. With `why` gone from `AppState['quick']`, no reader can rely on it again. Add a core test that the note and *Syntax* come together for an incomplete reading.
- **Status:** fixed (ce0aaab: `quickFilterNote` returns `{ text, offersSyntax }`, which the state keeps in place of `why`)

#### R-637 What the Someday view lists is written twice, and a count's total is summed by hand in three places
- **Severity:** minor
- **Evidence:**
  - **The Someday filter:** `packages/core/src/view-counts.ts:54` (`IN_SOMEDAY = fixedFilter('open & someday')`, documented as "what the Someday view lists", ADR 248 decision 1) and the Someday seed's `filter: 'open & someday'` (`packages/core/src/views.ts:128`) are two literals of one rule. A change to the seed, for example to how Someday's inheritance is read, would split the counts from the view they are named after, and no test compares the two.
  - **A count's total:** `rest + someday` is written by hand three times. In core it is in `badgeNumber` (`view-counts.ts:50`) and `shownCountText` (`:146`). In the UI's logic it is in `previewMore` (`packages/ui/src/logic/view-editor.ts:183-187`). The UI's logic shouldn't decide what a count's total is (`docs/architecture.md` §2).
- **Canonical:**
  - One exported `SOMEDAY_FILTER` text in `views.ts`, read by the seed and by `IN_SOMEDAY`.
  - `countTotal(c: ViewCount)` in `view-counts.ts`, used by `badgeNumber`, `shownCountText` and `previewMore`.
- **Guard:** the shared constant, plus a core test that the split's filter is the Someday seed's. The reviewer checks for `.rest + ` outside `view-counts.ts`.
- **Status:** fixed (ce0aaab: `SOMEDAY_FILTER` read by the seed and `IN_SOMEDAY`; `countTotal` used by `badgeNumber`, `shownCountText` and `previewMore`; a test that the split is the Someday seed's)

#### R-638 Tests and stories copy the header's threshold and the text size instead of reading their owners
- **Severity:** minor
- **Evidence:**
  - **The threshold in the end-to-end test:** `tests/e2e/header-layout.spec.ts:10` sets `BESIDE = 52 * 17`, and `:150` uses `52 * 24 + 20`. Both copy `--header-beside-w: 52em` (`packages/ui/tokens.css:298`) and the text sizes 17 and 24 (`TEXT_SIZES`'s default and largest).
    - If the token changes, the test's widths "inside the old fault's band" quietly move away from the band.
    - Other specs read tokens through `getComputedStyle(...).getPropertyValue('--…')` (`tests/e2e/drag.spec.ts:28`, `phone.spec.ts:75`).
  - **The text size in stories:** four stories set it by hand with `document.documentElement.style.setProperty('--title-size', '24')`. Two of them were added in the range: `packages/ui/src/stories/ViewHeader.story.vue:13` and `ViewEditor.story.vue:87-91`. The others are `TaskList.story.vue:20` and `TextSizePanel.story.vue:7`. The owner is `packages/ui/src/logic/text-size.ts` (`browserTextSizeHost(...).setTextSize`, with `TEXT_SIZES` from core).
- **Canonical:**
  - The spec reads the width from the page: the header wrapper's computed `font-size` times the token's `em` value. It takes the sizes from core's `TEXT_SIZES`.
  - The stories call `browserTextSizeHost(document).setTextSize(<the largest of TEXT_SIZES>)`, through one story helper beside `setTheme`.
- **Guard:** a signature, `title-size-by-hand` (`'--title-size'` outside `text-size.ts` and `tokens.css`), with its catch and let-through cases.
- **Status:** fixed (ce0aaab: the spec reads the width from the page and the sizes from `TEXT_SIZES`; the stories through `stories/text-size.ts`; signature `title-size-by-hand`)

#### R-639 `ScreenHeader`'s new rules: the one-line cut is written three times, and the action that gives way is chosen by position
- **Severity:** minor
- **Evidence:**
  - **The one-line cut:** the range wrote the same "one line, cut across only" rule (`white-space: nowrap; overflow-x: clip; text-overflow: ellipsis`, with `min-width: 0`) three times.
    - Its reason (tall serif letters, a focus ring and a press area kept whole) is given only in `packages/ui/src/components/ScreenHeader.vue:70-77`.
    - The other copies are `ViewSubtitle.vue:33-39` and `QuickFilterBar.vue:124-129`.
    - `docs/architecture.md` §3 asks for shared classes in styles. `app.css` already has such classes (`.press-around`, `.screen-title`).
  - **The action that gives way:** `ScreenHeader.vue:94-98` makes the first slotted action the one that shrinks (`.actions > :slotted(:first-child) { flex: 0 1000 auto; min-width: 0; margin-left: auto }`). That is the pill in a view's header. In the Trash's header (`TrashScreen.vue:82-85`) the first, and only, action is *Empty trash*, so on the title's line it is the button that is allowed to shrink, against ADR 249 decision 2 ("the buttons never").
    - No failure is seen today: "Trash" is short.
    - Which action may give way should not depend on the order the slot happens to be filled in.
- **Canonical:**
  - One shared class in `packages/ui/src/styles/app.css` (for example `.cut-line`) with its reason, used by all three.
  - A named slot or a class for the action that gives way (`#pill`, or `.gives-way` set by `ViewHeader`), so the Trash's button stays `flex-shrink: 0`.
- **Guard:** the class's single definition (the reviewer). For the action that gives way, the named slot makes it explicit at the call site.
- **Status:** fixed (ce0aaab: `.cut-line` in `app.css`, used by all three; `.gives-way`, set on the pill by `ViewHeader`)

#### R-640 Records the range left: history references kept on touched lines, and comments that no longer describe the count
- **Severity:** minor
- **Evidence:**
  - **History references on lines the range touched** (ADR 215: a touched comment loses its references). The per-file count fell, so the lint let them through.
    - `apps/app/src/escape.ts:35`: "D101".
    - `apps/app/src/escape.ts:50`: "B-58", "B-95".
    - `packages/ui/src/components/ViewHeader.vue:5`: "D79".
    - `scripts/spec-check.ts:10`: "Q21".
    - `scripts/spec-check/lib.ts:221`: "R-165".
    - `tests/e2e/quick-filter.spec.ts:42`: "(R-12)", in a test title.
    - `tests/integration/tauri-config.test.ts:118`: "review F2 of 972bae2", in a test title.
  - **Stale comments:**
    - `packages/core/src/display.ts:106` says `Outline.count` is "the view's count, [UI-04]". Since ADR 248 the header's count is `state.counts` (`viewCounts`), and `Outline.count` is the list as shown: the quick filter's "N of M shown" and the fallback for a view whose list can't be read (`apps/app/src/state/chrome.ts:163-168`).
    - `apps/app/src/state/chrome.ts:190` says the count is "as in the sidebar: two fields". The sidebar's badge now shows one number by the view's choice (ADR 248 decision 6), which can differ from the header's, and the count comes as parts.
- **Canonical:** drop the references from those seven lines, keeping each reason. Reword the two comments: `Outline.count` is the list's shown matches, and the header's count is `viewCountParts` of the view's `ViewCount`.
- **Guard:** the lint counts per file, which a touched line can hide behind other removals. The reviewer reads the diff's added comment lines for `R-`, `B-`, `D`, `Q` and `review F`, as the per-commit reviewer's item already asks.
- **Status:** fixed (6fe4b03 for `escape.ts`'s two; ce0aaab for the other five and the two comments)
