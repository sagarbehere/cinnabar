# Scoped review: ab0d319..c62ddcb

Reviewed up to: `c62ddcb`

- **The sweep** (ADR 186 decision 4): the author ran `npm run perf:sweep` alone on `c62ddcb`, desktop and phone, at a load of about 9 on 14 cores (another project's development beside it). **Passed**, 30.0 min. No command went over the sweep's limits. The only jobs over their ceilings were the excused ones that write every task (B-101): `task.toggleComplete`, `task.delete`, `task.somedayYes` and the Trash's set-up.
- **The arch baseline:** 3712 → 3692 (−20). Every change is in `cinnabar/history-reference`:
  - `BarBack.vue` −6, `testing.ts` (core) −3, `PhoneBar.story.vue` −3;
  - `store-surface.ts` −2, `phone.spec.ts` −2, `data-model-tables.test.ts` −2;
  - `arch.test.ts` −1, `signatures.ts` −1.
  - No file's count rose.
- **The backlog:**
  - **Left with their commits:** B-238 with `849bd4a` (the click guard on, its message says so) and B-249 with `b27c9dda`.
  - **Opened in the range and still open, rightly:** B-284, B-285, B-286, B-287 and B-288. B-280 gained question 7 with `175668b`.
  - **No entry was closed without its commit.** One entry was done and never closed: B-283 (R-744).
- **The 2026-12-21 review's findings:**
  - R-741 is fixed. [DATA-23] (`data-model.md:215`) and [EXP-01] (`:250`) say the export carries a column this version doesn't know.
  - R-742 (a) is fixed. `held.test.ts` builds no `kind: 'task'`.
  - R-742 (b) is B-284, still open. `packages/storage/src/schema.ts` is untouched in the range, so nothing is half-fixed.
  - R-742 (c) was settled by the owner (`fd40562a`: [DATA-23]'s refusal words kept as they are).

**What the range touches:**
- **A drop into a date group** (ADR 266): `group-drop.ts`'s `GroupDrop` union; `groupDropKind`, `writeGroupValue` by `updateTasksTx`, `withGroupDay` and `passedDownFrom`; the commands `task.dropOnGroup` and `task.dropOnTask`; `typed-tasks.ts`'s previews; the app's `headingDrops` and `valueHint`; ui's `otherGroupAt` and `withGroupValue`.
- **The phone's bar** (ADR 264): `PhoneScreenTop.vue` as the one bar; `BarBack.vue` bare; `SCREEN_ICONS`; the Trash's count line.
- **The click guard on** (`849bd4a`, [CMD-33], [UI-113]).
- **The store's surface** (R-677, `7e9017a`): its test-only members under `testing`, and `store-surface.test.ts`.
- **[UI-121]:** `keyboardShown` (ADR 261's amendment).
- **The agent's status line** ([AGENT-33], [AGENT-31]).
- **The export format's reference** (ADR 265): the spec's column tables, `SETTING_KEY_FORMS` and `REPEAT_FROMS`, the generator, and the example and its test.
- **Test limits** (ADR 217's amendment): `scaledTimeout` in core's `testing.ts`, and the `test-timeout-literal` signature.
- **The social cut's tooling:** `scripts/video/production.ts` shared with the quickstart, `social.ts` and `assistant.ts`.
- **ADR 267:** `eslintThreads` by free memory, with one reader, `freePercentNow`.

**What held:**
- **`GroupDrop` is a union, so every caller handles both kinds.**
  - `groupDropText` takes the drop and the value.
  - `held` takes `groupDropField`, and `groupValueNow` replaces `task[into.property.key]` in `valueHint`.
  - No caller still reads `into.property` without narrowing.
- **The date write is the `D` picker's.**
  - `writeGroupValue` calls `updateTasksTx` with the date alone, so time and zone are kept ([DATA-46]) and the group is written whole (§4 rules 1 and 6).
  - The day each task moves from is `ownGroupValue`. It rebuilds the task's own group, including `due_at__own`, for `shownDate`, under a reasoned `date-group-write` exception.
  - The decision (`intoGroup`) and the hint (`groupValueAfter`) compare the same thing: the day as shown, through one `decide`.
- **The two-replica tests** (`tests/sync/date-group-drop.test.ts`) cover each case ADR 266's *Sync impact* names: a rename, a time set, two days, and a completion.
- **`otherGroupAt`** judges by every dragged task drawn in the list (decision 2), for choices and dates alike.
- **`emptyHeadingsOf`** still draws only a choice's empty groups (decision 5).
- **The new task in a date group goes through the plan, so the summary line can't say another day.**
  - `withGroupDay` runs after the rules in `newTaskValues`.
  - `previewNewTaskGroup` asks the same plan.
  - `previewNewTaskRepeat` moves the group's day as the write does (`fd88705`).
- **ADR 264:**
  - No screen draws its own bar: `ViewHeader.vue` now uses `PhoneScreenTop`.
  - `SCREEN_ICONS` is read by the sidebar and by each screen. No literal `help`, `trash` or `settings` icon is left in the components.
  - The desktop's "‹ About" ([UI-117]) stays, as decision 6 says.
  - `settingsScreenUnder` and `helpScreenUnder` still have readers in `phone-history.ts` and `settings-panel.ts`, so they aren't dead.
- **The click guard:** `watches` is gone from `clickGuard`'s type. `guarded` still reads the watch's old lines (`wake-log.ts:110`).
- **R-677:** `store-surface.test.ts` derives the members from the store itself, not from a hand-written list. The one product read of `testing` (the dev hook) has its exception.
- **ADR 265:**
  - The known values come from the readers' own lists.
  - `SETTING_KEY_FORMS` is built from the same `KEY_FAMILIES` that `codecOf` reads, so the two can't drift.
  - The example file has a test.
- **ADR 267:** `freePercentNow` is the one reader of free memory (`scripts/test-impact/memory.ts`).
- **Core's `testing.ts` now imports `scripts/lib/load-limits`.** That module imports `node:os` and a Playwright support file. This is test support only: dependency-cruiser's exception for `testing.ts`, and its one product-side importer, `apps/app/src/state/testing.ts`, is itself test code.

## Findings

#### R-743 A "No value" drop on a task with its own value, whose parent passes one down, says "Already in No value"
- **Severity:** minor.
- **Evidence:**
  - `intoGroup` leaves such a task alone. `decide(null, own, passed)` (`packages/core/src/group-drop.ts:185-187`) writes only when `passed === null`: clearing the task's own value would leave it inheriting, as [TREE-06] says ("one that would still inherit a value is left as it is").
  - `passedDownFrom` (`group-drop.ts:233-247`) explains only a task with no own value: `if (ownGroupValue(into, r) !== null || …) continue;`.
  - So `task.dropOnGroup` (`packages/core/src/commands/tasks.ts:339-342`) words the step "Already in No value: nothing changed." The task is drawn in its own value's group (its own day, its own option), so the words are false.
  - ADR 266 decision 4 names exactly this case: "One that would still inherit a date (a due date from its parent) is left alone, and the toast says why (decision 6)." Decision 6 says the same for a choice, "replacing today's 'Already in No value', which is wrong for it".
  - The tests cover only an inheriting task with no value of its own: `group-drop-dates.test.ts:118`, and `:168` for a choice.
- **Canonical:**
  - `passedDownFrom` answers from the same rule `intoGroup` decides by: for each task the drop leaves unwritten under "No value" whose clearing would leave it inheriting, the holder is the nearest ancestor holding a value of its own. The same `inheritChain` over `chainUp` that `passedTo` walks, so the words and the write can't disagree (R-501's principle).
  - The words follow decision 6: "Due date comes from “Plan trip”: nothing changed." This fits as decision 6 gives the reason ("comes from"). If the owner wants different words for "would come from", that is the only open point.
- **Guard:** a unit test per kind: a task with its own due date (and its own priority) under a parent that has one, dropped under "No value". It fails with today's `continue`.
- **Status:** fixed: `passedDownFrom` finds the holder by `decide`'s rule (a task holding its own value: its parent's source), with a test for a date and for a choice, each failing without the fix.

#### R-744 B-283 (the export format on the website) is done but still in the backlog
- **Severity:** minor.
- **Evidence:**
  - `docs/backlog.md:28` still lists B-283: "The export format, documented on the website … generated by `npm run docs:gen` … a guard fails on a column with no description. An ADR first".
  - Every part of it is built:
    - ADR 265 (accepted, *As built* 2026-12-26);
    - `scripts/docs-gen/export-format.ts`;
    - the spec-and-schema guard (`tests/integration/data-model-tables.test.ts`) extended to the stability column and setting keys;
    - the page on the website's `main` (`src/content/docs/export-format.md`, from `3465261` and `0e4ada2`, deployed with 0.12.0's web deploy, 2026-12-27).
  - What is left is B-285's (older exports as fixtures), already its own entry.
  - The backlog's rule is that an entry leaves with the commit that does it. Here none did, so the next reader takes done work for open.
- **Canonical:** remove B-283 in a commit naming `b85749e` (its build) and the website's commits that published it.
- **Guard:** none worth adding. Rerunning the backlog check catches an entry left open, as here.
- **Status:** fixed: B-283 left the backlog.

#### R-745 Small items (one batch)
- **Severity:** minor.
- **(a) Two docstrings rewritten in the range kept their history references.**
  - The ADR 215 rule is: "a comment touched loses its references and keeps its reason".
  - `group-drop.ts:280` (`entryGroupOption`'s, rewritten for ADR 266) ends "(`previewNewTaskGroup`, R-501)". `typed-tasks.ts:182` (`previewNewTaskGroup`'s, rewritten) keeps "(R-501: the plan's, …)".
  - `history-reference` counts per file. Neither file's count changed (group-drop.ts 9, typed-tasks.ts 11), so the ratchet can't see this.
  - **Fix:** drop the two `R-501`s and keep the reason ("the plan's, so the line can't say another").
- **(b) Two small double ways in `group-drop.ts`.**
  - **"No value" for a date group** is `choiceGroupName([], null)` (`:216`), a choice's lookup used for its fallback. The word's owner is `NO_VALUE_GROUP` (`grouping.ts:134`), as `rows.ts:248` uses it for the same heading.
  - **Date or choice is decided twice:** by `groupDropKind` (`:64-68`, `choiceProperty` on the grouping) and again inside `groupDropOf` (`:83-97`, `isDateField`, then `groupPropertyOf`, which reads the grouping again). They agree today.
  - **Canonical:** `groupDropName` returns `NO_VALUE_GROUP`, and `groupDropOf` branches on `groupDropKind(view, schema.filter)`.
- **(c) A stale next step.** `docs/open-questions.md` (OQ-36's status) still says "Next, after the r/selfhosted post". The launch is dropped (`docs/progress.md`: OQ-36's (b) is under *Later*). The line should match progress.
- **Status:** fixed: (a) both references dropped, the reasons kept; (b) `groupDropName` returns `NO_VALUE_GROUP`, and one private `groupsTakingDrops` decides date or choice for both `groupDropKind` and `groupDropOf`; (c) OQ-36's status says the launch was dropped.

## Suspected, not confirmed
- **`withGroupValue` may be a defensive check.** `packages/ui/src/logic/quick-entry.ts:125-130` adds a date group's day to the summary only when `values[g.field] === undefined`. Core's `entryGroupOption` already gives no day when a date of that field is typed, so this is either a defensive check against something that can't happen, or it protects against an answer from `previewNewTaskGroup` that arrived after the text changed. The choice branch has no such check. Which one wasn't confirmed without running it.
- **The phone bar's inset.** `PhoneScreenTop.vue` dropped `.phone-top`'s horizontal padding, which put the Large Title's words on the screen's edge. The bar's place on Settings, Help and the Trash now depends on their containers. The phone snapshots were recorded again in the range, but they weren't inspected here.

**The author's answers to the suspicions (2026-12-29):**
- **`withGroupValue`:** not defensive. The summary line draws the typed text as it is now beside the group's answer from core, which may come from before the text changed, so a typed value must win in the line too. The choice branch lacked that, so a property typed after the answer could show the group's option for a moment: it now checks as the date branch does, with a test.
- **The phone bar's inset:** shipped in 0.12.0 (build 2987, live 2026-12-27), with no misplaced bar reported since; the snapshots were recorded again in their unit and reviewed there. Nothing to do.
