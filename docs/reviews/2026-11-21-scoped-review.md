# Scoped review, 2026-11-21 (ADR 170)

Reviewed up to: `9c2a53c3`

**The sweep** (`npm run perf:sweep`, ADR 186 decision 4), run by the author alone on c268204a, the range's last product commit (HEAD adds only docs after it): **passed**, 2 tests (sweep-desktop 12.0 min, sweep-phone 12.9 min), every palette command within its limits. Its log printed "a job over its ceilings" for `task.delete`, `{"queries":206,"rows":0}`: the palette's Delete, and the Trash's set-up after every task was deleted. That isn't a finding. `task.delete` is one of `WRITES_EVERY_TASK` (`tests/perf/sweep.spec.ts:37-40`), excused by name at scale with its ceilings (B-94, B-101: "101 and 202 queries: their reads per IN_CHUNK", `:35`). It draws no rows, and 206 is the same reads per chunk within a few percent of the 202 recorded. The comment's figure can be brought up to date with the file's next change.

Range: `ed11486c..9c2a53c3`, 33 commits, docs included. The product commits are:
- The fixes of the 2026-11-20 report, R-500–R-510, with their reviews' follow-ups (e548a94, 6679283, 157cb34, 57346fc, 23988b4, 12b9d14, eb4aa44, 350c5de, 28e198b, 6bcd614, 39b30c5, eccf261).
- ADR 212's amendment of 2026-11-21:
  - point 12, *Unfold group* by key (49560a8);
  - point 13, a drop on another group's row sorted by fields (d32a9c0, a8c5799);
  - point 14, the preview's groups (63168af).
- ADR 215:
  - unit 1, Prettier, rustfmt and `fmt:preview` (07e984c, d7e7888);
  - units 2–4, the splits for the size limits once formatted (4a755b9, 6e759c9, c268204).
- Docs only: ADRs 213 and 214 (proposed), 215, and 216 (accepted, not built; reviewed below as a design against the code it will change).

The concepts reviewed, each searched across the repo:
- **R-500–R-510, checked whole:**
  - `intoGroup` has no `__own` read or `passedBy` walk left;
  - no `options.some((o) => o.id === …)` outside `values.ts` and filter's literal check;
  - no heading `taskId`;
  - `groupFieldOf` is gone from the code;
  - `choiceProperty` is used;
  - `.group-heading` is shared;
  - `toastWordsFor` is in core, and its two app callers use it.

  The option *label* by id is written in five places (`values.ts:69`, `filter/src/format.ts:128`, `completion.ts:179`, `import-checks.ts:147`, `repairs/old-type-values.ts:29`). Each has a different fallback for its context (the "Unknown option" text, `id:` in filter text, the offered option, the import's message), so none of them is reported.
- **Group headings and the drop line (points 12 and 13):** `foldedGroupAbove`, `besideGroup`, `firstOfGroup`, `groupAbove`, `groupOfKey`, `groupHeadingAt`, `otherGroupAt`, `isEmptyGroup`, `emptyGroupDrop`, `listDropAt`, the app's `overAt` hold check ([CMD-61]), `task.dropOnGroup`.
- **The preview (point 14):** `previewRows`, `PREVIEW_ROWS`/`PREVIEW_PER_GROUP`, `previewOf`'s `PreviewRow` mapping (its own `kind: 'heading'` for both heading kinds, drawn like the list's `.heading group-heading`: consistent).
- **ADR 215's splits:**
  - every `store-*.ts` layer and the lint scopes that name them (`eslint.config.js:73`, `eslint.arch.config.js:52`);
  - every reference in code, owners, architecture, spec and backlog of the form ``file.ts's `name` `` or `` `name` (`path`) `` to a member of a file split in the range, checked by script against the file it names (one stale: R-515);
  - the new core and filter modules (`live-tasks.ts`, `trash.ts`, `task-values.ts`, `new-task-in-view.ts`, `ruled-flags.ts`, `view-json.ts`, `outline.ts`, `sql-expression.ts`): moved, not copied (jscpd unchanged at 16 lines, knip clean);
  - the baseline's changes, all falls.
- **ADR 215's tooling:**
  - `fmt:preview`;
  - the rules `eslint-config-prettier` turns off, computed against the config without it (R-514);
  - `prettier --check` (not on yet, as decision 3 plans: 1,888 files to format).
- **ADR 216 against the code it changes:**
  - the Inbox's and All tasks' rules (`views.ts:66`, `:86`);
  - quick entry's `inbox` (`quick-entry.ts:148`);
  - [AGENT-10];
  - every writer of a do date (`dateGroup` and its callers), a tag (`addTagRowTx` and its callers) and `someday` (the flag commands);
  - `move-flags.ts`/`ruled-flags.ts` ([TREE-15]);
  - [INV-24]'s check;
  - `Tx.write`'s refusal of a second write (ADR 157);
  - the toast's words for `inbox` (`toasts.ts:28`);
  - [DATA-31]'s inherited fields.

Read first:
- **The backlog.** B-175 and B-176 left with 63168af. B-178 keeps its second half. B-60's trigger passed again (`state/entry.ts` was split in unit 2), and the last report already said so. The others are unchanged and aren't repeated here.
- **The 2026-11-20 report:** R-500–R-510 are done whole.
- **The design records:** ADR 212's amendment of 2026-11-21, ADR 215 with its *As built*, ADR 216; [CMD-55], [TREE-06], [TREE-15], [UI-21], [VIEW-12], [DROP-05], [DROP-09], [DROP-12], [CMD-42], [DATA-28], [DATA-31], [INV-24], [INV-25], [AGENT-10]; lessons 1, 3, 6 and 8.
- **Checks run here, read-only:**
  - `npm run arch:check` stayed within the baseline: 17 violations, 85 lines or points over the size limits (161 at the last report), 16 duplicated lines;
  - `npm run docs:check` passed;
  - `npx prettier --check .` reported 1,888 files unformatted (expected until the format commit);
  - no test was run.

#### R-511 ADR 216 doesn't say what wins when one change both says "in the Inbox" (or Someday) and makes a decision; the code has five such changes today, and two of them would throw or fail the drop
- **Severity:** structural (an accepted ADR about to be built, with a gap that changes what gets written)
- **Evidence:**
  - Decision 1 exempts a move whose view's effective rules set `inbox` to yes. Decisions 2 and 3 have no such exemption: "a change that gives a task a do date, adds a tag or sets Someday also sets its own `inbox` to no … whichever way it is made: … quick entry and the entry row …, a drop's rules, inversion, the agent".
  - These changes set `inbox` yes together with a do date or a tag:
    - **Typed:** quick entry's `inbox` word (`packages/core/src/quick-entry.ts:148`, `...(v.inbox ? { inbox: true } : {})`; Help lists it, `creating-help.ts:25`). "Call mum tomorrow inbox" asks for both at once.
    - **All tasks' entry row:** its explicit rule `inbox → yes` applies to every new task (`packages/core/src/views.ts:86`, [DROP-12]). "Pay rent friday" typed there gets the rule and the typed date in one creation.
    - **The Inbox's own entry row:** its rules are inferred from `open & inbox & no do & no tags & !someday` (`views.ts:66`). A typed date beats `no do` ([CMD-42]), while the inferred `inbox` yes still applies.
    - **The agent:** `create_task` puts a task in the Inbox unless told `inbox: false` ([AGENT-10]). With `inbox: true` passed explicitly and a `do_date`, the ADR says only "the agent's creation follows decision 2".
    - **A person's own view requiring `inbox` with a tag or a date** (for example `inbox & #work`). Decision 1 keeps `inbox`, because the view's rules set it. Decision 2, triggered by the tag the same rules add, sets it to no.
  - **The last case can't be built as written.**
    - If decision 2's `inbox → no` is merged into the drop's changes, [INV-24]'s check after merging finds the task doesn't match the view, and the drop fails as uninvertible.
    - If it is written beside the rules' `inbox → yes` in the same step, `Tx.write` refuses the second, different write to one column (`packages/core/src/tx.ts:7`, ADR 157).
    - If it is written after the check, the task leaves the view it was just dropped on.
  - **Decision 3 has the same gap for a view that requires both `someday` and a do date** (`someday & do <= this_week`). Its rules set both. Decision 3 clears one, so the view becomes uninvertible and empty of new tasks. Decision 7 keeps today's tasks that hold both.
  - Decision 5's toast words, "`inbox → no`", aren't the words owner's: `describeChange` writes an `inbox` change as "out of the Inbox" (`packages/core/src/commands/toasts.ts:28`).
- **Canonical:** one sentence in the ADR, before code, settling the precedence. Recommended, matching [CMD-42] ("typed fields win over the view's add rules"):
  - **An explicit yes wins.** A yes the person or the agent states for `inbox` or `someday` in the same change stands, and decisions 2 and 3 don't apply to that field: a typed `inbox` or `someday`, `create_task`'s explicit `inbox: true`, a view's rules that set the field (decision 1's exemption, extended to 2 and 3).
  - **A default yields.** A yes that is only a default yields to the decision: All tasks' rule for a new task, `create_task`'s default.
  - **The Inbox's own entry row:** the owner to say. "Created processed" would leave a typed date's task with neither flag nor view. The ADR's "a task created with a do date … is created processed" suggests that is meant.
  - **Toasts:** use the existing words ("out of the Inbox"), or change `describeChange` with it.
- **Steps:** amend ADR 216 (decisions 2, 3 and 5) with the owner. Then [DATA-]'s new IDs name the precedence, and the unit tests walk each of the five cases above.
- **Spec or ADR:** an amendment of ADR 216, with the owner; the new [DATA-] IDs.
- **Guard:** the rule's unit tests built from a table of these cases (typed, rule, default, agent), each asserting the one write of `inbox` and `someday`. ADR 157's `Tx.write` already throws on the contradictory form.
- **Status:** fixed (c0e1aca1: the owner's answer, in ADR 216's amendment of 2026-11-21; the 2026-11-25 review, R-584, found the line stale)

#### R-512 ADR 216's "a task is never in both Today or Upcoming and Someday" doesn't hold under inheritance; nor does "the flag then means one thing"
- **Severity:** debt (design; a claim the rules as written don't deliver)
- **Evidence:**
  - `someday` and `inbox` are inherited by default, and `do_date` isn't ([DATA-31], `docs/spec/data-model.md:70`). The ADR's Context keeps inheritance, and each rule "writes only the moved or edited task's own value".
  - **Someday on a parent:** decision 3 clears the parent's own do date. Its subtasks that hold their own do dates inherit `someday` and keep them, so they are in Today or Upcoming and in Someday at once, which decision 3 says can't happen.
  - **A person who turns on inheritance for the do date** ([PROP-17]): clearing a task's own do date leaves it the parent's. "Clears its own do date" then doesn't take it out of Today.
  - **Decision 2's meaning of the flag:** "not looked at since it was captured" is broken by [TREE-15]. A dated or tagged task moved under an Inbox capture has its own yes/no values cleared (`packages/core/src/move-flags.ts`), so it inherits `inbox` yes while holding a decision. A move is decision 1's case, but decision 1 covers a move onto a view, not under a parent.
- **Canonical:** the owner to choose. Either:
  - (a) restate decisions 2 and 3 as rules about a task's own values, saying a subtask may still differ through inheritance, with [VIEW-12]'s new words saying the same; or
  - (b) extend decision 3 to a Someday parent's subtasks' own do dates, and [TREE-15]'s move to write `inbox` no on a task that holds a decision. Both are writes beyond the task's own value, which the Context rules out.

  (a) is the smaller change, and keeps ADR 020's reason for inheritance.
- **Steps:** an amendment of ADR 216 before code. Tests of a parent set to Someday with a dated subtask, and of a dated task moved under an Inbox task, asserting what the chosen rule says.
- **Spec or ADR:** ADR 216's amendment; [VIEW-12], [DATA-28].
- **Guard:** those two unit tests at the rule's owner.
- **Status:** fixed (c0e1aca1: the owner's answer, in ADR 216's amendment of 2026-11-21; the 2026-11-25 review, R-584)

#### R-513 ADR 216's guard is a hand-made list of entry points, and the write funnels it would sit on are shared with the exceptions; the existing owner of a step's yes/no writes isn't named
- **Severity:** debt (design)
- **Evidence:**
  - Decision 6: "one function … called wherever core writes a do date, a tag or `someday` … its unit tests walk each entry point". That is a list written by hand, which CLAUDE.md rule 4 says a guard derives from the catalogue.
  - **The narrow places every write passes through are shared with what decision 4 exempts**, so the rule can't sit in them:
    - `dateGroup` (`packages/core/src/date-group.ts:18`), the one writer of a date group (`date-group-write`), is also the series' advance (`date-group.ts:94`, `repeat-plan.ts:172`) and a repair (`repairs/instants.ts:29`).
    - `addTagRowTx` (`packages/core/src/task-tags.ts:53`) is also a tag's rename or merge (`packages/core/src/operations/tags.ts:30`, "a task that has it already gains nothing (a merge)"). Decision 4 doesn't list that as an exception, but it is not a decision about the task. Put at the narrow place, the rule would process every Inbox-flagged task carrying the renamed tag (decision 7's existing data) as a side effect.
  - **The existing owner isn't named.** Decision 1's write, a step deciding a task's own `inbox`, is what `SettledFlags`/`ruledFlags` already carry for a move (`packages/core/src/move-flags.ts:19-22`, `packages/core/src/ruled-flags.ts:12`; owners.md row "Drop and add rules"). "Where this lives" names `tasks.ts`, `task-tags.ts`, `task-values.ts` and `into-view.ts`. It doesn't name those, nor where creation now lives after unit 3 (`new-task-in-view.ts`, `quick-entry.ts`), nor the bulk tag path (`operations/task-lists.ts:55`, `changeTags`).
- **Canonical:**
  - **Where it sits:** the rule's one function is applied at the operation level, where the caller knows whether the change is a decision: the operations in `operations/tasks.ts`, `operations/task-lists.ts`, `into-view.ts`'s apply, `new-task-in-view.ts`, and the flag commands. It never sits in `dateGroup` or `addTagRowTx`.
  - **The move:** its write goes through `SettledFlags`, so a move writes `inbox` once (ADR 157).
  - **Decision 4:** adds the tag's rename or merge, and the undo's reapply (a redo writes what the command wrote, nothing more).
- **Steps:**
  - name the owners in ADR 216's "Where this lives";
  - add a row to `docs/owners.md`;
  - build the rule's test from the operation catalogue that `tests/sync/operations.test.ts` already enumerates (every exported operation). Each operation that can write a do date, a tag or `someday` is either driven on an Inbox-flagged task and asserted to process it, or exempt with a reason.
- **Spec or ADR:** ADR 216's "Where this lives" and decision 4.
- **Guard:** that catalogue-derived test, so a new operation that writes a do date and skips the rule fails until it is classified. A reviewer item doesn't replace it.
- **Status:** fixed (96b923a3: `tests/integration/decision-operations.test.ts`, every operation a case or a reason from `coreOperations`; the owners row; R-584)

#### R-514 `eslint-config-prettier` also turned off `no-unexpected-multiline`, a check for bugs rather than layout; and the layout rules went off at unit 1, before any format check is on
- **Severity:** minor
- **Evidence:**
  - Unit 1 put `prettier` (`eslint-config-prettier/flat`) last in `eslint.config.js:76-77`. Computed against the config without it, it turns off 13 rules that were on. Nine of them weren't off before unit 1, among them `no-unexpected-multiline` from `js.configs.recommended` (`eslint.config.js:19`).
  - That rule is in ESLint's "possible problems" group (an expression a newline silently joins). `eslint-config-prettier` lists it as a "special rule", off only because it can disagree with Prettier when Prettier is set to drop semicolons. `.prettierrc.json` keeps them.
  - ADR 215 decision 2 says it turns off "the lint rules that are about layout". This one isn't one, so it was a guard weakened in passing (rule 7).
  - The Vue layout rules (`vue/html-closing-bracket-newline`, `vue/html-quotes`, `vue/mustache-interpolation-spacing`, `vue/no-multi-spaces` and others) went off at 07e984c. `prettier --check` comes on only with the format commit (decision 3), so through units 2–4 and until then nothing checks template layout. That is low harm, since the format commit rewrites it all, but the replacement wasn't made in one step as decision 2 describes.
- **Canonical:** re-enable `no-unexpected-multiline` after `prettier` in `eslint.config.js`, with a comment (safe with semicolons on). Leave the layout rules off, now that the formatter owns them.
- **Steps:** one line in `eslint.config.js`. ADR 215's *As built* notes it, and when the layout rules went off.
- **Spec or ADR:** a line in ADR 215's *As built*.
- **Guard:** a test in `scripts/arch` that every rule `js.configs.recommended` turns on is on in the computed config for a `.ts` and a `.vue` file, except a named list with reasons. A reviewer item if that is judged too much.
- **Status:** fixed (dfffd29b, 14772acf: `no-unexpected-multiline` back on after Prettier; R-584)

#### R-515 Point 13 walks up to the group heading by hand, a fourth copy beside `groupAbove`; and B-145 names a function where it no longer lives
- **Severity:** minor
- **Evidence:**
  - **The heading walk.** `otherGroupAt` (`packages/ui/src/logic/drag.ts:139-151`):
    - reads the row's group from its key (`groupOfKey`, `:142`);
    - then walks up for the nearest `kind === 'group'` row to get its title and index (`:145-148`).

    The same walk is written in three other places:
    - `groupAbove` (`packages/ui/src/logic/rows.ts:197-204`, which stops at a section);
    - `firstOfGroup`'s `own` (`packages/ui/src/logic/group-cursor.ts:23`);
    - and, with a filter, `foldedGroupAbove` (`group-cursor.ts:37-43`, point 12).

    Each answers "the heading this row is drawn under" its own way.
  - **The stale pointer.** B-145 (`docs/backlog.md:54`) names "`store.ts`'s `startJob`". Unit 2 moved it to `apps/app/src/store-start.ts:30`. This is the only stale pointer in the script's check of the range's split files.
- **Canonical:**
  - `headingAbove(rows, index)` in `rows.ts` returns the group heading row the row is drawn under, or none past a section. `groupAbove` is that heading's `group`. `otherGroupAt` takes the heading from it (title and index). `firstOfGroup`'s `own` uses it.
  - Correct B-145's file.
- **Steps:** one unit in ui logic, its tests unchanged (`drag.test.ts`, `group-cursor.test.ts`); B-145's text.
- **Spec or ADR:** none.
- **Guard:** a reviewer item (the walk's form varies too much for a signature). For pointers, docs:check's owners check could also read the backlog's ``file's `name` `` form, but that's the author's call: one instance in the range.
- **Status:** fixed (dfffd29b, 14772acf: `headingAbove`, read by `groupAbove`, the drag and the group cursor; R-584)
