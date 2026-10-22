# Architecture review, 2026-10-20 (periodic, at Phase 4's exit, before Phase 5)

This review follows [prompt.md](prompt.md). It covers the code at 0c71825e.

Ids continue the 2026-10-16 review's numbering, so they stay unique across reviews: findings R-126 to R-212, questions Q68 to Q101.

**How it was done.** Five reviewers worked in parallel, all read-only:
1. `core`, `filter` and `storage` (C-ids);
2. `apps/app` and `store.ts` (A-ids);
3. `packages/ui` (U-ids);
4. tests and tooling: `tests/`, `scripts/`, the configs, `lefthook.yml`, `.claude/` (T-ids);
5. spec and ADR agreement, Phase 5 readiness, and `infra/` against ADRs 130, 135, 147 and 153 (S-ids).

Reviewers 4 and 5 delegated parts to read-only sub-reviewers (the e2e specs and `scripts/`; ADRs 128–156, the spec files, the phone audit) and re-read the claims they called confirmed or structural. Probes ran in the scratchpad, never in the repo: C's `p1.mts` (the multi-select delta) and `p2.mts` (`setInherited('toString')`); A's `tdz.probe.ts` (a change during start); U's `haschanges.ts` and `tints.ts`; S's `cr.probe.ts` (a task created in a view that misses it); T re-ran the guard's refusals and knip. Each finding says which were re-run.

They wrote 99 findings and 34 open questions. Merged and de-duplicated, that is **87 findings** and **34 questions**: 33 from the reviewers (Q-A1 and Q-U4 ask the same thing, Q69) and one added by the merge (Q101, whether the Phase 5 scope findings block Phase 4's exit). The merges:
- task property values written by key, from the picker and the panes (reviewers 2 and 3): R-127;
- the desktop-only layout, the missing size guard and the missing phone test project (reviewers 3, 5 and 4): R-204. U-3's other parts went to the findings that own them: its drag items to R-205, its double-click, hover and hit-size items to R-209;
- touch-only paths short of structural (reviewers 5 and 3): R-209;
- the page's lifecycle, storage and the export on the phone (reviewers 2 and 5): R-211;
- spec-worded text built outside core (reviewers 2 and 3): R-156;
- docs and comments that no longer describe the code, `docs/architecture.md`'s rows among them (reviewers 1, 3 and 5): R-186. S-17's local-keys row went to R-142, U-11's `TOAST_MS` row to R-186;
- device-local state with no catalogue or reader (reviewers 1 and 5): R-142;
- what the chaos tests check (reviewers 4 and 5): R-198;
- the owner's setup in code (reviewers 2 and 5): R-189.

Kept apart although near each other: S-26's `pointercancel` bug (R-205) and S-27's menu target (R-206) are concrete bugs, not the layout; U-4's `hasChanges` bug (R-129) is one instance of C-5's class (R-128), kept as its own finding because it is confirmed and user-visible; S-1 and S-2 (R-171, R-172) share `afterRules` but are two bugs; S-10 (R-181) and A-22 (R-212) both touch the relay and pause, for different reasons; A-9 and A-10 (R-144, R-145) are one unit of work but two problems.

The appendix maps every reviewer id to its R id.

## What was checked by hand

Checked by the author at 0c71825e:
- **R-126** (C-1), run: the reviewer's probe (`updateTask` on a task holding `[Laptop]` with `{ add: [Phone], remove: [Laptop] }`) leaves the property empty, not `[Phone]`; the tags in the same patch survive.
- **R-205**'s stale press (S-26), read: `TaskList.vue:221-226` ends a press only on `pointerup`; nothing listens for `pointercancel` there (App.vue's drag does, `:153-154`).
- The export's link: `download` is at `App.vue:133-140`; A-21's range is right, S-32's `:165-173` is not.
- Not yet checked by hand: the other structural findings and every finding called a bug; each is checked when its unit starts, and a finding that doesn't reproduce is closed so, with the reason.

**What the merge changed.**
- **Severity where merged findings disagreed:** A-1 (structural) and U-8 (debt) → structural (R-127): it is identity by value on the commonest property write, §4 rule 5, the rating R-113 got for the same problem in definitions. A-21 (minor) folded into A-20 and S-32 (debt) → debt (R-211). U-3 was structural for its layout seam and size guard; those carry R-204's rating. Its touch-path items, moved to R-209, keep S-30's debt, because the structural part was the seam, not the items.
- **Another:** U-3 says `App.vue:154` handles `pointercancel`; S-26 says `TaskList.vue:225` releases a press only on `pointerup`. Both can hold (the drag once started versus the press before it); R-205 cites both.
- **Labelled suspicion as the reviewers wrote them:** A-9's frequency in the real app, A-11's effect on each dialog, A-12's overwrite, A-14, A-20's watchdog, A-21, A-22, U-3's touch drag and HTML5 chip drag, U-8's remount, C's `tasks_v` cost (Q100), S-10, S-24, S-25's safe area, S-27, S-29, S-32's reconnect, Home Screen storage and export, T-4, T-10, T-17's `allowFail`, T-18's non-recursive read, T-3's widened `e2e-wait-literal`.
- **Work committed today.** R-186's `docs/progress.md:24` item (the chaos and race tests listed as to-do) and R-198 (the chaos tests' checks) concern `a8838d18` and `0c71825e`. They are real and kept.
- **A probe file.** Reviewers 3 and 4 saw an untracked `packages/core/src/zz-probe-r5c.ts` in the tree during the review (knip reports it, so `arch:check` fails while it is there). It is gone at the time of writing (`git status` clean).

Line numbers refer to 0c71825e.

Reviewed up to: `0c71825e`

Severity: **structural** = will spread or block Phase 5; **debt**; **minor**. **★** marks a finding to do, or decide, before Phase 5 starts: those a reviewer marked ★ or put in its "before Phase 5" list.

**[Phase 5 scope]** marks a finding that is really the phone work Phase 5 itself plans (`docs/phases.md` Phase 5: phone layouts, quick-add, swipe, long-press drag, [UI-24]–[UI-27], [UI-32], the storage-pressure check), as opposed to a defect in what Phase 4 built. **The owner decides whether these block Phase 4's exit (Q101).** The reviewers found them because the prompt's category 7 asks for Phase 5 readiness; most say "decide before Phase 5 starts", not "fix before Phase 4 ends".

Counts: **87 findings: 8 structural, 30 debt, 49 minor.** 24 are marked ★.

| | Findings | structural | debt | minor | ★ |
|---|---|---|---|---|---|
| Defects in what Phase 4 built | 79 | 2 (R-126, R-127) | 28 | 49 | 17 |
| **[Phase 5 scope]** | 8 (R-204–R-211) | 6 (R-204–R-208, R-210) | 2 (R-209, R-211) | 0 | 7 (all but R-209) |

Six of the eight structural findings are Phase 5 scope. The two that are Phase 4 defects, R-126 and R-127, are both data and identity bugs under sync, and both ★.

---

## 1. Summary: the most important structural problems

1. **A step's reads don't see its own earlier writes, and the agent's main write loses data because of it** (R-126). `Tx.written` exists so a read planning the next write lays the step's writes over storage (ADR 081), but only three helpers use it; `tagsOf`, `getTask`/`queryTasks`, `liveTask` and `descendantIds` read storage alone. `updateTask` applies a list delta as an add and then a remove; the remove reads the stored list, so `writeOptionRows` deletes the add. Confirmed by a probe: [AGENT-16]'s `{ add: [Phone], remove: [Laptop] }` on `[Laptop]` leaves the multi-select empty. Tags survive only by accident.

2. **Task property values are still addressed by key** (R-127). R-113 moved the definition commands to ids. Every value write still goes by key: the picker holds a key for as long as it is open, the detail and bulk panes key their lists and emit keys, `task.setProperty` takes `{ key }`. A rename from another device makes the write fail or remounts the field mid-typing; with two live properties sharing a key ([DATA-39]) the value lands on whichever owns the key at write time. The guard's scope is a hand list of two files.

3. **A view's rules can leave a task outside the view they put it in, and two other silent data rules** (R-171, R-172, R-173, R-174). A drop, *Move to…* or creating in a view moves the task first, the move clears its own flags, and `applyChangesTx` compares against the values from before the move, so it never writes them back; filter's prediction doesn't model the clearing, so the editor approves such rules ([DROP-01], [DROP-08], [INV-26]; confirmed by a probe). A typed multi-select option on a new subtask hides its inherited options ([DATA-31]). An import drops an unknown table without a word ([EXP-08]). And `task.setTags { tags }` keeps a whole-list write in the command layer, the shape §4 rule 2 forbids and the agent will reach for.

4. **The store starts outside its own queue, and lists its overlays three ways** (R-144, R-145, R-146, R-147). The first refresh runs outside the queue with `onChange` already wired; a probe shows a change arriving during start fails with `ReferenceError: Cannot access 'sync' before initialization`. The cause is about 20 forward-referencing lambdas closing cycles between the state modules. Esc's order, the queue's "dropped while open" list and App.vue's key scopes each list the overlays, and the sync dialogs and the editor's Discard question are in neither of the queue's lists. The view editor decides its repair from the last refresh, at the click.

5. **Storage's edges: a write that never settles, device-local state read by cast, a clock fixed at load** (R-141, R-142, R-203). On `MutateFailed` Evolu drops the callbacks, so `mutate` neither resolves nor rejects; the app hides it behind a 10 s watchdog, the Node replica has none. `LocalState.get<T>` is an unchecked cast, its keys spread over three packages, half the readers checking. The device clock's zone is read once, so a phone that changes zone keeps the old Today.

6. **Controls, key hints and "changed" each have several ways** (R-148, R-132, R-128, R-129). About 20 controls emit an event App.vue routes to a store action that only runs a command; "Save as view" has no command at all. Key hints write their keys in three forms where a declared keymap owns them. "Did it change?" is decided five ways in core, and the view editor's `hasChanges` compares JSON text, so putting an edit back still asks "Discard your changes?" (confirmed).

7. **Tests and tooling follow their owners less than product code does** (R-195, R-196, R-163, R-191, R-164–R-167). Rows "from another device" are still written through `Tx`, signed by this device, in four tests (R-102 half closed). Every sync test and the Phase 4 exit's chaos tests run on a hand copy of Evolu's relay, tied by nothing to the version `infra/relay` ships. The agent's guard is beaten by `--no-verif` or `sh -c` (re-run). The full run grew 3.8 → 9.1 min and the run log can't say why; R-90 and R-99 were closed only partly; eleven signatures have no catch or let-through test.

8. **[Phase 5 scope] The app is a desktop layout with desktop input, and nothing tests it as a phone** (R-204–R-210). A fixed three-column shell, fixed widths, no breakpoint, no safe area, about 99 px sizes outside `tokens.css` with no guard; two desktop Playwright projects. Touch breaks the list's press (a confirmed stale-press bug on `pointercancel`); a long-press probably opens the *selected* row's menu, which holds Delete; several tasks can't be selected by touch; focus after the queue probably won't raise iOS's keyboard. [UI-24]–[UI-27] predate a dozen ADRs and can't be built from without inventing behaviour.

9. **[Phase 5 scope] The page's lifetime on the phone has no owner** (R-211). Two `visibilitychange` listeners, nothing on `pagehide` or resume, no draft flushed when hidden, no reconnect on resume, a watchdog that counts frozen time as a storage fault, a blob export iOS may not save, and OQ-19 (Safari's 7-day rule, Home Screen storage) still open past its "decide in Phase 4".

10. **Docs that no longer describe the code** (R-186). The agent is "Phase 4's" in ten places; [SYNC-04] describes the config switch ADR 137 removed; four §1 rows name the wrong owner; `docs/progress.md` lists today's chaos and race tests as to-do.

---

## 2. Findings

### Category 1: duplicate sources of truth

#### R-126 ★ Reads inside a transaction ignore its own earlier writes, except in three helpers; `update_task`'s multi-select delta loses its add
- **Status:** done, 2026-10-20: `ListChange` is `{ add?, remove? } | { toggle }`, applied together by `listAfter` (an item in both is removed, as the two in turn did); `updateTask` hands each list its whole delta; `deltaChanges` gone; `tx.ts`'s header says which reads are tx-aware and why. Test: `[AGENT-16] … R-126` in `operations/tasks.test.ts` (failed before the fix: `context: null`). Swept: `applyChangesTx`, `editTaskInRow`, `completeTasks`, `renameTag`, `deleteTasks` decide each slot once from one read; `completeTasks` may write a descendant's `done` twice, the same value. The one other instance of the class, a move's cleared flags missed by the flag writes after it, is R-171 (its own unit with R-172). The guard, 2026-10-20 (Q68, ADR 157): `Tx` refuses a second, different write to one column in a step; `rekeyTwins`' write is a declared, provisional re-plan; `writeInForm` writes `task_prop` once (`clearOptionRows`).
- **Reviewers:** C-1.
- **Severity:** structural. A contract ambiguity in `Tx` that every operation composing two writes must get right, and it has already lost data on a spec'd path ([AGENT-16], the agent's main write, Phase 6).
- **Evidence:**
  - The contract: `packages/core/src/tx.ts:70-78`, `written(table)` is "what a read planning the next write must lay over the stored rows (ADR 081)".
  - Readers that honour it: `siblingsOf` (`packages/core/src/ordering.ts:85-103`), `liveOptions` (`packages/core/src/task-options.ts:22-34`), `clearPropValue` (`task-options.ts:53-59`).
  - Readers that read storage alone, called inside steps that wrote before them:
    - `tagsOf` (`packages/core/src/tasks.ts:151-157`), used by `setTagsTx` (`:159-165`) and `changeTags` (`operations/tasks.ts:186`);
    - `queryTasks`/`getTask` (`packages/core/src/query.ts:244-256`, `:327-330`), used by `changeOption` (`operations/tasks.ts:197`), `applyChangesTx` (`views.ts:269`), `editTaskInRow` (`operations/tasks.ts:286`);
    - `liveTask` (`tasks.ts:95-99`), used by `updateTaskTx`, `moveTaskTx`, `setFlagTx`, `deleteTaskTx`;
    - `descendantIds` (`query.ts:333-340`), used by `moveTaskTx`'s subtree check (`tasks.ts:203`) and `deleteTaskTx`.
  - The bug: `updateTask` (`packages/core/src/operations/tasks.ts:240-250`) applies a delta as one `changeOption` per part (`:247`, `deltaChanges` at `:221`). The add writes the new option's row; the remove reads the stored list without it (`:197-199`) and computes `stored − removed`; `writeOptionRows` (`task-options.ts:43-50`) diffs that against the tx-aware live rows, which include the add, and deletes it.
  - Probe `p1.mts` (run): a task on `[Laptop]` given `{ add: [Phone], remove: [Laptop] }` ends with `context: null`, not `[Phone]`. Tags in the same call come out right only because `setTagsTx` diffs against `tagsOf` (storage) and never sees the pending add.
  - Tests miss it: `operations/tasks.test.ts:275-288` sends only an add; `tests/sync/options.test.ts:34` has the agent add while the Mac removes, never both in one call.
- **Canonical:** an operation decides each slot's final value once and writes it once; reads inside a step see the stored state at the step's start, and no operation writes one slot twice. This matches what `afterRules` does for `applyChangesTx` (R-56). Concretely: `ListChange` becomes `{ add?: readonly string[]; remove?: readonly string[] } | { toggle: string }`; `listAfter` applies add and remove together; `updateTask` calls `changeOption`/`changeTags` once per list with the whole delta. The three tx-aware helpers stay for the one place several writes to one slot are planned on purpose (a new task's rules, `task-options.ts:20`, and block moves, ADR 081), and their doc says so. Not recommended: making every read tx-aware (`tx.query`), which is larger and still needs every SQL read routed through `Tx` (Q68).
- **Migration:**
  1. Widen `ListChange` and `listAfter` (`operations/tasks.ts:149-159`); `deltaChanges` goes.
  2. `updateTask` passes each delta whole; `u.tags === null` stays `{ set: [] }`.
  3. Sweep every operation that calls two `…Tx` writers on one slot in one call: `updateTask`, `applyChangesTx`, `editTaskInRow`, `completeTasks` (a task completed directly and as a descendant writes `completed_at` twice), `renameTag`. Record the sweep.
  4. Write in `tx.ts`'s header which reads are tx-aware and why.
- **Spec/ADR:** none; [AGENT-16] already says what should happen. A line in ADR 129's "Where this lives".
- **Guard:** a property test in `operations/tasks.test.ts`, `[AGENT-16]`: random `{ add, remove }` deltas on random tags and multi-select lists, compared with `listAfter` (fails today). A `Tx` debug assertion in `testCore`: a step that writes one `table:id:column` twice with different values throws, outside the declared exceptions (`taskPositionKey`'s re-key, `writeOptionRows`).
- **Lesson:** lesson 1 (ADR 081 fixed the readers its bug named: siblings and a new task's options) and lesson 11 (the [AGENT-16] sync test drives two devices' deltas, not one device's add and remove in one call).

#### R-127 ★ Task property values are written by key from the picker and the panes: R-113 closed only for definitions
- **Status:** done, 2026-10-20 (Q69; ADR 125 decision 5, ADR 138 amended): `task.setProperty { id }` (`PropertyArgs` by `PropId`), `P` opens with `propertyForP(...).id`, the picker holds the id, `PropertyField.id` and the panes key and emit by id; under them `changeOption` and the new `setPropertyValue` take the id, `setPropertyValueTx` writes by the property (keys resolved once where typed: quick entry, a view's rules, the agent's `props`; the row edit writes by the property it holds). A property the schema no longer shows is refused, not written elsewhere. The signature covers every command file (D3). Tests: core (a rename between pick and write; a twin key; a multi-select by id), the app's picker across a synced rename, `tests/sync/keys.test.ts` (a rename racing a value set by id).
- **Reviewers:** A-1, U-8.
- **Severity:** structural (A-1 structural, U-8 debt; the higher is taken: identity by value on the commonest property write, §4 rule 5, as R-113 was rated).
- **Evidence:**
  - Core's contract: `packages/core/src/commands/args.ts:21` `PropertyArgs = { key: string; value } | { key: string; toggle } | { key: string }`, used by `'task.setProperty'` (`:49`). `packages/core/src/commands/defaults.ts:258-272`: `task.setPriority` opens the picker with `keyForP(ctx)`; `task.setProperty` writes `updateSelection(ctx, …, { props: { [args.key]: args.value } })` or `changeOption(… key: args.key …)`.
  - The app holds a key across time: `apps/app/src/state/pickers.ts:153` (items carry `value: x.key`), `:252` (`state.picker = { kind: 'property-value', key: value, … }`), resolved later against whatever schema has loaded since (`:155`, `:255`, `s.properties.find((x) => x.key === p.key)`), written with `task.setProperty { key: prop.key }` (`:184`, `:193`).
  - The panes: `apps/app/src/state/panes.ts:48`, `:83` hand each property's `key` to the panes. `PropertyField.key: string`, no `id: PropId` (`packages/ui/src/components/PropertyEditor.vue:10-11`). Lists keyed by key: `DetailPane.vue:119`, `BulkPane.vue:66` (`v-for … :key="p.key"`); Settings → Properties is keyed by id (`PropertySettings.vue:111`). Emits: `DetailPane.vue:40`, `:120`, `BulkPane.vue:40`, `:71` send `p.key`; `apps/app/src/App.vue:406` (bulk) and `:416` (detail) run `task.setProperty { key, value }`; `PropertyEditor.vue:65` gives the picker `{ key: field.key }`. A field typed in (`useDraft`) saves later, on blur.
  - Effect under sync:
    - A rename arriving while the picker or a field is open makes the write fail ("There's no property …") and the typed value is lost, or the picker just closes (`App.vue:57`).
    - **Suspicion** (U-8, by reading): the rename changes the `v-for` key, Vue remounts the row, and the typed text is lost with no blur save, against [UI-53].
    - With two live properties sharing a key ([DATA-39], the race `tests/sync/keys.test.ts` builds), the value lands on whichever owns the key at write time.
  - The guard's scope was written by hand: `property-command-by-key` (`scripts/arch/signatures.ts:476`) looks only at `commands/properties.ts` and `commands/settings.ts`; `PropertyArgs` lives in `args.ts`.
  - The ADRs: ADR 138 (`docs/adr/138*.md:32`) chose the key so "a `P` moved while the picker is open doesn't send them to another property", which an id answers as well and survives a rename; ADR 125 decision 2 kept the key "where a key is what the person types", but in the panes no one types one.
- **Canonical:** a value is set on a property by its `PropId`, as definitions are (ADR 125): `task.setProperty { id, value | toggle }`; `task.setPriority` opens the picker with `propertyForP(schema).id`; the picker holds the id; `PropertyField` carries `id: PropId`, the lists are keyed by id, the panes emit the id. Keys stay only where a person or the agent types one: a filter, quick entry, the agent's `props` (`propertyByKey`).
- **Migration (one unit, lesson 2):**
  1. Core: `PropertyArgs` takes `id: PropId`; the command resolves it with `propertyById` against `ctx.schema()`; `updateSelection` and `changeOption` take the id, or the def. (U-8's alternative, `{ id } | { key }`, only if some key path can't resolve first.)
  2. `toastFor` gets an id: `Set ${key}`'s label reads the current name.
  3. The app: `PickerKind 'property-value'` carries `id`; `pickerProps`/`onPick` look it up by id; `panes.ts` adds `id`.
  4. ui: `PropertyField` gets `id`; `DetailPane`, `BulkPane`, `PropertyEditor` key and emit by id.
  5. Widen `property-command-by-key` to every file under `commands/` (and `args.ts`) and to ui's `components/**`.
- **Spec/ADR:** amendments to ADR 138 (its choice of the key for `task.setProperty`) and ADR 125 decision 2; a line in [CMD-07]/[PROP-23]. Proposed until the owner settles it (Q69).
- **Guard:** the type (`PropId` in `PropertyArgs` and `PropertyField`; a `string` key no longer compiles), plus the widened signature.
- **Tests:** core [DATA-39]: two live properties share a key, `task.setProperty { id: <higher> }` sets the one named. App: picker open on a property, a rename written elsewhere refreshes, a pick lands on that property (fails today with "There's no property"). A two-replica case in `tests/sync/`.
- **Lesson:** lesson 1 (the class fixed where R-113 named it); lesson 5 (identity by key; its guard didn't hold because the signature's scope lists two files and `PropertyArgs` lives in a third, and ui's `PropertyField` predates the brand and uses `string`); lesson 8 (a hand-listed scope).

#### R-128 Whether two values are the same is decided five ways in core (ADR 126 decision 4)
- **Status:** done, 2026-10-20: `changedOwnValues` (`own-values.ts`) is the one answer for both writers of own values (`applyChangesTx`'s `writeOwn`, `editTaskInRow`), by `sameJson`; `renameKeyInViews` compares by `sameJson` (still the value as read); the empty filter is `isAll` with no children; the app's quick filter uses `sameJson`. Guard: signature `json-equality` (its test lists the forms found). Test: `own-values.test.ts`.
- **Reviewers:** C-5.
- **Severity:** minor. No wrong result found in core; `Tx.changed` catches most spurious writes after the fact. (Its ui instance, `hasChanges`, is a confirmed bug: R-129.)
- **Evidence:**
  - `sameValue` (`packages/core/src/tx.ts:44-49`, canonical JSON for JSON columns);
  - `sameJson` (`packages/core/src/json.ts:13`), used by `applyChangesTx` (`views.ts:286`);
  - `editTaskInRow`'s `same` with `JSON.stringify` (`operations/tasks.ts:277`, used at `:290`, `:293`, `:296`; it sorts tags itself), doing `applyChangesTx`'s job with another comparison;
  - `renameKeyInViews` comparing `JSON.stringify` text (`operations/properties.ts:124-128`; a reasoned case: the value as read, not as stored);
  - `readQuickFilter`'s `JSON.stringify(parsed.filter) === '{"all":[]}'` (`packages/core/src/quick-filter.ts:20`).
  - Outside core: `apps/app/src/state/quick-filter.ts:48` and `packages/ui/src/logic/view-editor.ts:242` (R-129).
- **Canonical:** `sameJson` for values in code, `sameValue` for stored cells (it already delegates to `canonicalJson`). `editTaskInRow` and `applyChangesTx` share one "own values that differ" helper beside `ownValues`. The empty filter is `isAll(f) && f.all.length === 0` (`packages/filter/src/ast.ts`).
- **Migration:** add `changedOwnValues(own, next)` in `own-values.ts`, used by both writers (can land with R-126's sweep, same two writers); replace the two `JSON.stringify` comparisons and the string match.
- **Spec/ADR:** none.
- **Guard:** a signature `json-equality` (`JSON.stringify(` on either side of `===`/`!==`) outside `json.ts`, its tests listing the forms found here; it covers R-129's site too.
- **Lesson:** none names it; ADR 126 decision 4 had only the reviewer as a guard.

#### R-129 The view editor decides "changed" twice; `hasChanges` depends on key order (confirmed)
- **Status:** done, 2026-10-20: `hasChanges` is `draftChanges` (Save's diff, which `changedFields` lays the repair patch over) having a key, or text, a Builder row or a rule that doesn't read; `openedJson` gone. Test: `view-editor.test.ts` [UI-67] (failed before: a filter and a sort in another key order, edited and put back).
- **Reviewers:** U-4.
- **Severity:** debt.
- **Evidence:** `packages/ui/src/logic/view-editor.ts`: `:233` `openedJson = JSON.stringify(current.value)`; `:242` `hasChanges` compares `JSON.stringify(current.value) !== openedJson`; `:55-58` `changedFields` compares each field with `sameJson` (ADR 126). Probe `haschanges.ts` (run): a stored filter `{value:'work', op:'contains', field:'tags'}`; change the Builder value to `workx` and back: `hasChanges` is true, the draft's filter is `{"field":"tags","op":"contains","value":"work"}`, `changedFields` gives `{}`. So [UI-67] asks "Discard your changes?" and Save sends only the repair patch. Another key order comes from an import, an older version, later the agent; the built-in views are parsed from text, so they don't trigger it today.
- **Canonical:** one rule: `hasChanges` = `changedFields(opened, current)` has a key, or the text, a Builder row or a rule doesn't read yet. `changedFields` is the owner (ADR 138).
- **Migration:** build `hasChanges` from `changedFields`; drop `openedJson`; keep the clause for text that doesn't read. Touches B-19's module (`changedFields` moving to core).
- **Spec/ADR:** none ([UI-67] already says "changes").
- **Guard:** a `view-editor.test.ts` test, [UI-67]: an edit put back leaves no changes, for a stored filter and sort in another key order. Then R-128's `json-equality` signature (no other ui site today).
- **Lesson:** near lesson 4 and R-70 ("two 'changed' rules"); the `changed-brand` signature guards the *patch*, not the *question*.

#### R-130 Typed numbers are read by two rules: the value codec takes `0x10`, `1e3` and `.5`, the filter grammar refuses them
- **Status:** done, 2026-10-21 (Q70 a; ADR 071 decision 6; [PROP-20]): filter's `parseNumber` (the grammar's `Number` form) is the codec's number reader; `.5`, `+5`, `1e3`, `0x10` are not numbers. Swept the writing side too: `formatNumber` writes an exponent out in full (`1e-7` → `0.0000001`), for the codec and the filter formatter, which wrote `String(n)`, a form neither reads. Tests: `values.test.ts` (a property test: the codec reads a number exactly when `points = …` parses one), `literals.test.ts` (every double reads back from `formatNumber`).
- **Reviewers:** C-6.
- **Severity:** debt. One property's values read differently depending on where they are typed.
- **Evidence:** `packages/core/src/values.ts:35`: `number: (t) => (t !== '' && Number.isFinite(Number(t)) ? Number(t) : undefined)`, so `0x10` → 16, `0b101` → 5, `1e3` → 1000, `.5` → 0.5. The grammar: `packages/filter/src/grammar.peggy:123-124`, `"-"? [0-9]+ ("." [0-9]+)?`. Quick entry reads through the codec (`packages/core/src/quick-entry.ts:150`), so `/estimate 0x10` stores 16 while the filter `estimate = 0x10` doesn't parse.
- **Canonical:** filter owns literal syntax (`literals.ts`, R-03, ADR 071): it exports `parseNumber(text)`, the grammar's rule, called by the grammar's action and by `values.ts`.
- **Migration:** add `parseNumber` with a round-trip test against the grammar; `values.ts`' reader uses it.
- **Spec/ADR:** [PROP-20] says what a number is when typed (Q70).
- **Guard:** a property test in `values.test.ts`: for random strings, `parseValue({ type: 'number' }, s)` is defined exactly when the filter `n = s` parses.
- **Lesson:** lesson 3 (an owner callers couldn't reach: the grammar's number rule isn't exported).

#### R-131 The inherited fields are listed three times, and `inheritedFrom` means two things (R-73's rest)
- **Status:** done, 2026-10-21: `inheritedFieldsOf`/`inheritedFieldNames` (`inherited-fields.ts`) is the one list of the fields a subtask inherits, with `flags` for the yes/no ones; the projection's `carriedFields`, a new task's `passedDown` (`into-view.ts`, already renamed from the private `inheritedFrom`), the planner's `inheritedUnderOf`, a move's `inheritedFlags` (`tasks.ts`, which still reads the settings at its write, not a schema) and `rule-changes.ts`' `movedFlags` read it; `Schema.inherited` is `InheritableField[]`. Guard: `tasks-view.test.ts` (R-131): for every choice of inherited built-ins and properties, a child carries exactly those fields (fails with the projection's property half dropped).
- **Reviewers:** C-7.
- **Severity:** minor.
- **Evidence:**
  - Three lists of "the fields a subtask inherits": `carriedFields` (`packages/core/src/tasks-view.ts:74-81`, the projection); `views.ts:240` (`[...schema.inherited, ...schema.properties.filter((p) => p.inherited).map((p) => p.key)]`, a new subtask's planning row); `inheritedFlags` (`packages/core/src/tasks.ts:219-223`, which reads the settings again through `inheritedFields(ctx)` instead of `schema.inherited`).
  - Two functions with one name: `inheritedFrom(ctx, schema, parentId)` (`packages/core/src/views.ts:236`, private, a parent's effective values) and `inheritedFrom(task, schema)` (`packages/core/src/own-values.ts:47`, exported, the source ids, [UI-44]).
  - R-73's canonical ("the schema answers which properties inherit") was set aside in its status note.
- **Canonical:** one `inheritedFieldNames(schema)` in `own-values.ts`, read by the projection, the planning row and a move; the private function is renamed `parentEffectiveValues`.
- **Migration:** add the function; three callers use it; rename.
- **Spec/ADR:** none.
- **Guard:** a test that `inheritedFieldNames` equals the carried columns `tasksViewCtes` emits, for a schema with every combination.
- **Lesson:** lesson 1; R-73's status note declined the canonical.

#### R-132 Key hints write their keys by hand, in three forms, where a declared keymap owns the key
- **Status:** done, 2026-10-21 (ADR 165, D17): `useKeyHint` and `useKeyText` take a `ScopedKey` and show its first key; every hint R-132 lists names its declared key (`VIEW_EDITOR_KEYS`, `CHIP_KEYS`, `QUICK_FILTER_KEYS`, `ENTRY_ROW_KEYS`, `SYNC_DIALOG_KEYS` with its ways' keys, `QUESTION_KEYS`, `ADD_DEVICE_KEYS`, `SYNC_SETTINGS_KEYS`); `EntryField`'s spoken text names `FIELD_TINT_KEYS.remove`'s keys. Settings' and Help's × run `detail.close`, the command Esc runs (a `CommandButton`; no second declaration of Esc), and a control's command that brings the list back gives it the focus, as a key's does. `useKeyNotation` keeps the notation path for keys data declares and binds (`HelpText`, `ConfirmDialog`'s choice letters), signature `key-notation`.
- **Reviewers:** U-1.
- **Severity:** debt.
- **Evidence:** ADR 102 decision 6 makes the keymaps in `packages/core/src/commands/keymaps.ts` the source of every key that isn't a command, bound with `bindKeys`. The hints mostly write the key again:
  - A `'keys:…'` string: `ViewEditor.vue:265-266` (`'keys:Escape'`, `'keys:Mod+Enter'`; `VIEW_EDITOR_KEYS` bound at `:76`); `ChipChooser.vue:31` (`'keys:Alt+ArrowLeft'`, `'keys:Alt+ArrowRight'`, `'keys:Backspace'`; `CHIP_KEYS` at `:54`); `QuickFilterBar.vue:52` (`'keys:Escape'`; `QUICK_FILTER_KEYS.close` at `:31`); `HelpScreen.vue:22`, `SettingsScreen.vue:137` (Esc closes the screen; no keymap declares it, it is `apps/app/src/escape.ts`).
  - A literal passed to `keyText`: `TaskList.vue:389` (`'Enter'`, `'Shift+Enter'`: `ENTRY_ROW_KEYS.finish`, `.another`); `SyncDialog.vue:72` (`'Enter'`, `SYNC_DIALOG_KEYS.next`), `:135-136` (`'Mod+C'`, `'Mod+E'`: `.copy`, `.exportFirst`), `:35-36` (`key: '1'`, `'2'` in `WAYS`: `.first`, `.second`); `ConfirmDialog.vue:39` (`'Enter'`, `QUESTION_KEYS.choose`); `AddDeviceDialog.vue:49` (`'Enter'`); `EntryField.vue:125` (spoken "Backspace removes it", while `FIELD_TINT_KEYS.remove` is Backspace *or* Delete).
  - The `ESCAPE` constant: `ConfirmDialog.vue:40`, `SyncDialog.vue:73`, `AddDeviceDialog.vue:50`.
  - The keymap entry, the right way: `SettingsScreen.vue:90` (`SYNC_SETTINGS_KEYS.copyOwnerId.keys[0]`), `AddDeviceDialog.vue:51-52` (`ADD_DEVICE_KEYS.words`, `.copy`). `AddDeviceDialog` uses all three forms in four lines.
  - Effect: change a key in `VIEW_EDITOR_KEYS`, `CHIP_KEYS`, `ENTRY_ROW_KEYS` or `SYNC_DIALOG_KEYS` and its tooltip goes on showing the old one.
- **Canonical:** a hint names the declared key. `useKeyHint()` and `useKeyText()` take a `ScopedKey` (`hint('Save view', VIEW_EDITOR_KEYS.save)`) and show its first key. "Esc closes this screen" becomes a declared entry (say `SCREEN_KEYS.close`, which `escape.ts` acts on), so the shortcut sheet lists it. `HelpText`'s `{keys:…}` placeholders are data in core's help content and keep their own small decoder.
- **Migration:**
  1. `useKeyHint`/`useKeyText` parameters (`key-hints.ts:56`, `:66`) become `ScopedKey`.
  2. Fix each caller the compiler names.
  3. Add the screen-close entry to `keymaps.ts` and `SCOPED_KEYMAPS`.
  4. Remove the `keys:` branch of `keyOfFor` once only `HelpText` uses it, or give `HelpText` its own path.
- **Spec/ADR:** a one-line amendment to ADR 102 decision 6: a hint reads the declared key.
- **Guard:** the type (a string no longer compiles). `literal-key-glyph` (`scripts/arch/signatures.ts:386`) catches only glyphs (`⌘⇧⏎…`), not key names.
- **Lesson:** lesson 8: R-67 swept *decoding* `keys:` and `literal-key-glyph` the glyph form; nothing looked at key names passed as arguments.

#### R-133 The rule editor has its own "not a value" and date words (R-63 closed incompletely)
- **Status:** done, 2026-10-21 (Q71; D19): the rule editor says why a value isn't one in the readers' own words: `notAValueNote` for a number, a duration and a yes/no (now "Not yes or no", core's `notAValue`), `readConditionValue`'s error for a date or a status, core's new `notAnOption(text, label)` for an option, by the property's name; "Enter a value." is one constant, `ENTER_A_VALUE`, shared with the Builder. [PROP-20] says so. `RULE_ERRORS` and the hand-written date and status sentences went. Signature `value-words` catches the old forms ("Enter a number", "Enter a duration", "is not an option of", "Not yes or no" outside core); the filter's parser keeps its own option error (its reader's words). The rule value's placeholder ("today, end_of_week…") stays: an example, not a reader's error. Tests: `editor.test.ts` ([PROP-20], each type against `notAValueNote`, the option, status, empty), `values.test.ts`.
- **Reviewers:** U-5.
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/logic/editor.ts:66`: `RULE_ERRORS` holds `'Enter a number.'`, `` `Enter a duration: ${DURATION_EXAMPLE}` ``, `'Enter yes or no.'`; core's `notAValue` (`packages/core/src/values.ts:14-16`) says "Not a number", "Not a duration". [PROP-20]: a value is "read and shown the same way everywhere", add rules included. R-63 named `RULE_ERRORS`; the fix took only `DURATION_EXAMPLE`.
  - Date: `editor.ts:87` drops `readConditionValue`'s error and writes "Use a date (2026-10-01), today, tomorrow, end_of_week… or today+3d."; filter's validator says "needs a date (YYYY-MM-DD) or a relative date such as today or today+3d." (`packages/filter/src/validate.ts:69`).
  - Also by hand: `'Status is open or done.'` (`:90`); `` `"${text}" is not an option of ${f.name}.` `` (`:94`, naming the property's *key*, `f.name`); `'Enter a value.'` (`:80`, and `builder.ts:93`); the placeholder `"today, end_of_week…"` (`ViewEditor.vue:239`).
- **Canonical:** the readers' own words: `notAValue(type).text` for number, duration, yes/no; `readConditionValue`'s error for a date; "not an option" from core beside `findOption` (the picker has the same need). The rule editor keeps only "Enter a value." for an empty box, from one constant shared with `builder.ts`.
- **Migration:** replace `RULE_ERRORS` and the date sentence; name the property by its label (`f.label`); move the option sentence into core next to `notAValue`.
- **Spec/ADR:** none, unless the owner wants "Enter a …" kept for rules (Q71), then [DROP-06] states it.
- **Guard:** extend `value-words` (`signatures.ts:301`) to `Enter a (number|duration)` and `is not an option of`; a `[PROP-20]` test in `editor.test.ts` checks each type's rule error against `notAValue`.
- **Lesson:** lesson 1 (the class fixed only where named).

#### R-134 The view notice re-decides which view commands apply; the sidebar menu asks the registry
- **Status:** done, 2026-10-21: the notice lists its actions in its order ([VIEW-17]: a task gone forever leaves only Delete) as far as the registry offers them for the open view (`viewCommands()`, now the commands module's, which the sidebar menu reads too): Restore while the task is in the Trash and Unpin while the view is pinned come from the commands' own `when`, written nowhere else. `chrome.test.ts`'s [VIEW-17] test covers each state. Signature `command-id-list` catches a one-id list and a list written `as const` (not a type indexed by an id); its four reasoned exceptions are all lists of commands to show, proposed as a change to the rule (B-36).
- **Reviewers:** A-2.
- **Severity:** minor.
- **Evidence:** `apps/app/src/state/chrome.ts:80` builds the notice's actions by hand (`gone` → `view.delete`; `trash` → `view.restoreTask`; `v.pinned` → `view.unpin`; then `view.delete`), re-stating the commands' `when` (`packages/core/src/commands/trash.ts:28`, `ctx.branch?.state === 'trash'`; `commands/views.ts:50`, `ctx.view.pinned`). The sidebar menu asks the registry (`apps/app/src/store.ts:218`, `registry.available(context(…))` → `apps/app/src/state/menus.ts:41-44`). The signature `command-id-list` (`scripts/arch/signatures.ts:392-396`) matches a literal array only from two ids up, so `['view.restoreTask' as const]` and `['view.delete']` pass.
- **Canonical:** the notice lists, in its order, the commands `registry.available(context(onView(v)))` returns, as `viewMenu` does.
- **Migration:** give `createChrome` the `viewCommands` dependency `createMenus` has; filter an ordered id list through it.
- **Spec/ADR:** none.
- **Guard:** extend `command-id-list` to a one-element literal array (catch case in `arch.test.ts`); a chrome test that, for each branch state, the notice's ids equal the available ones.
- **Lesson:** lesson 8 (a signature built for one form).

#### R-135 The "Set property" picker shows the stored type name, not R-62's word list
- **Status:** done, 2026-10-21: the "Set a property" picker's hint is `typeLabel(type, 'hint')` ("yes / no", not "boolean"); `pickers.test.ts` checks it. Signature `type-word-list` also catches a stored type shown as it is (`hint: x.type`, `{{ p.type }}`); the built-in rows' field that already held a word was renamed `typeText`, so it reads as one.
- **Reviewers:** A-3.
- **Severity:** minor (user-visible: "boolean", "multi_select", "long_text").
- **Evidence:** `apps/app/src/state/pickers.ts:153`: `hint: x.type`. Everywhere else uses `typeLabel(type, 'hint')` (`packages/filter/src/fields.ts:31-49`): `packages/ui/src/components/PropertySettings.vue:112`, `ConditionRow.vue:36`, `packages/ui/src/logic/fields.ts:17`.
- **Canonical:** `typeLabel(x.type, 'hint')`.
- **Migration:** one line.
- **Spec/ADR:** none.
- **Guard:** `type-word-list` also matches a property's `.type` used as shown text (`hint:`/`label:` `\w+\.type\b`), with a catch case; or a `pickers.test.ts` case over `PROPERTY_TYPES`.
- **Lesson:** lesson 1: R-62's sweep covered ui's components, not the app's pickers.

#### R-136 A property is looked up by id or key six times in the app, because core's lookups throw and aren't exported
- **Status:** done, 2026-10-20: `findProperty` (by id, from plain text) and `findPropertyByKey` (`query.ts`, exported) tolerate a property gone; `propertyById`/`propertyByKey` throw, built on them. Moved: the app's pickers ×3, toast words, Settings → Properties ×3; core's rule-changes, row edit, `propertyForP`, row edit's write, the seed and the test helpers. ui's `PropertySettings.vue` searches its own display rows (not the schema's): left. Guard: signature `property-lookup`. Test: `property-ids.test.ts`.
- **Reviewers:** A-4.
- **Severity:** minor.
- **Evidence:** by key: `apps/app/src/state/pickers.ts:155`, `:255`, `apps/app/src/toast-words.ts:9`; by id: `apps/app/src/state/property-settings.ts:29`, `:41`, `:57`. Core's owners `propertyById`/`propertyByKey` (`packages/core/src/query.ts:167-178`, named in architecture §1 "Decoding rows") throw a `CoreError` and aren't in `packages/core/src/index.ts`; the app needs a "may be gone" lookup.
- **Canonical:** core exports one tolerant lookup beside them (`findProperty(schema, id)`, plus the key form for display); the throwing ones are built on it.
- **Migration:** add and export; replace the six; after R-127 the key form remains only in `toast-words.ts`.
- **Spec/ADR:** none.
- **Guard:** a signature for `.find((x) => x.(id|key) ===` over `properties` outside `query.ts`.
- **Lesson:** lesson 3 (an owner callers can't reach).

#### R-137 The quick filter's filters and "Save as view"'s new view are composed in the app
- **Status:** done, 2026-10-21: core's `narrowed`, `savedQuickView` (a `QuickViewStart`: name, filter, no drop rules, `NEW_VIEW.pinned`) and `tagFilter` in `packages/core/src/quick-filter.ts`, with [UI-59]/[UI-66] tests; `loading.ts` (and so `linger.ts`, through `shownFilter`) and `quick-filter.ts` call them; the app's draft no longer sets `pinned`. "Save as view" is the command `view.saveQuickFilter` (R-148's step 4): the bar's `CommandButton` and ⌘K, offered while the bar holds a filter (`CommandContext.quick`), opening the editor through `UiActions.openNewView`. Found on the way: `view.save` forced every new view pinned, ignoring the editor's switch ([VIEW-16] now says the switch decides; the default is core's `NEW_VIEW.pinned`). Swept: `{ all: [`, `{ field: '`, `{ any: [` in `apps/*/src` and `packages/ui/src` outside tests: only the builder's empty group remains (the builder's own model).
- **Reviewers:** A-5.
- **Severity:** debt (the phone would reimplement them: §2's test). Also a layering finding (category 2).
- **Evidence:**
  - "The view's filter narrowed by the quick filter" twice: `apps/app/src/state/loading.ts:36` (`{ all: [v.filter, state.quick.applied] }`) and `apps/app/src/state/quick-filter.ts:64`.
  - "Save as view" ([UI-59]: name "<view> · <typed text>", the view's display settings) assembled at `quick-filter.ts:64`, including `drop_rules: []` and `pinned: true`; the latter repeats core's "the app pins what it creates" (`packages/core/src/commands/views.ts:23`).
  - [UI-66]'s tag filter built by hand at `quick-filter.ts:76` (`{ field: 'tags', op: 'contains', value: tag }`), while core knows a tag's mentions (`viewsMentioningTag`).
- **Canonical:** core functions beside [UI-59]/[UI-66]'s other rules (`quickFilterNote`, `readQuickFilter` are core's already): `narrowed(view, applied)`, `savedQuickView(view, text, applied)` (a `ViewDraft` input), `tagFilter(tag)`.
- **Migration:** add them with unit tests named [UI-59]/[UI-66]; `loading.ts`, `linger.ts` (through `shownFilter`) and `quick-filter.ts` call them; drop `pinned: true` from the draft. Goes with R-148's "Save as view" command.
- **Spec/ADR:** none.
- **Guard:** the core unit tests; a reviewer item: "a filter literal (`{ field:`, `{ all:`) in the app".
- **Lesson:** none names it; §2's "would the phone risk a different answer?".

#### R-138 ★ The platform is detected twice in App.vue, once from a deprecated API
- **Status:** done, 2026-10-20: `App.vue` reads the browser once (`platformName`); the keys' platform is core's `keyPlatform(name)` (`device.ts`, [CMD-07] test over every `PlatformName`), and `KeyPlatform` types every caller that wrote `'mac' | 'other'` (registry, shortcut sheet, store, drag, ui's keymap and key hints; ui's `Platform` alias gone). Guard: signature `navigator-platform`.
- **Reviewers:** A-6 (and S-30's "the iPhone is classed `'mac'`", R-209).
- **Severity:** minor (★ for Phase 5: the phone is where the two diverge).
- **Evidence:** `apps/app/src/App.vue:35`: `/Mac|iPhone|iPad/.test(navigator.platform) ? 'mac' : 'other'`, which picks the key glyphs and keymaps (S-30 cites the same as `App.vue:39`). `App.vue:84`: core's `platformName(navigator.userAgent, navigator.maxTouchPoints)` (`packages/core/src/device.ts:29-35`), which tells an iPad from a Mac and labels the device.
- **Canonical:** read the browser once with `platformName`; the key platform is a core function of it (`keyPlatform(name): 'mac' | 'other'`), unit-tested over `PlatformName`.
- **Migration:** add `keyPlatform`; App.vue derives both from one call. R-209's input mode (`keyboard`/`touch`) builds on it.
- **Spec/ADR:** none ([CMD-07] already says glyphs follow the platform).
- **Guard:** the `PlatformName` type; a signature against `navigator.platform`.
- **Lesson:** none.

#### R-139 `PropertyEdit` is declared again, narrower, in the app
- **Status:** done, 2026-10-21: the app's copy went with R-148 (`property-settings.ts`'s wrapper actions); the property panel types its edit by the command's own argument (`CommandArgs['property.update']['edit']`, `PropertySettings.vue`). Swept: `PropertyEdit` and `showAsChip?:` in `apps/` and `packages/ui`: none left.
- **Reviewers:** A-7.
- **Severity:** minor.
- **Evidence:** `apps/app/src/state/property-settings.ts:26` declares `{ name?, options?, showAsChip? }`. Core's `PropertyEdit` (`packages/core/src/operations/properties.ts:133-140`) also has `inherited`, and is what `'property.update'` takes (`commands/args.ts:116`); it isn't exported from core's index.
- **Canonical:** the app uses `ArgsFor<'property.update'>['edit']`, or core exports `PropertyEdit`.
- **Migration:** one line.
- **Spec/ADR:** none.
- **Guard:** the type.
- **Lesson:** lesson 3.

#### R-140 "Something was created" has two event shapes, and the app infers which kind by membership
- **Status:** done, 2026-10-21: `{ type: 'created', kind: 'task' | 'view', id }` (`CommandEvent`; a task's carries its `note`); `task.new` sends `task`, `view.save` and `task.pinAsView` send `view`; `showCreated` opens a view by its kind, loaded yet or not, and the entry row follows only a task (`followCreated`); the toast reads a task's note. Tests: `commands.test.ts` (New view, Pin as view), `inbox.test.ts` (a task), the events' order.
- **Reviewers:** A-8.
- **Severity:** minor.
- **Evidence:** `{ type: 'created', id }` is sent for tasks (`packages/core/src/commands/defaults.ts:84`, `:330`) and views (`commands/views.ts:24`); properties have `property-created` (`commands/registry.ts:112-114`). `apps/app/src/state/commands.ts:120` decides it was a view with `state.views.some((v) => v.id === created.id)`, which depends on the refresh having loaded it; otherwise the view's id goes down the task path (`lingerIfElsewhere`, `loadRows`).
- **Canonical:** the event says what was made (`{ type: 'created', kind: 'task' | 'view', id }`, or `view-created` beside `property-created`).
- **Migration:** core sends the kind; `showCreated` switches on it.
- **Spec/ADR:** none.
- **Guard:** the type (an exhaustive switch).
- **Lesson:** §3 "Tell whether something changed: a counter or an identity".

### Category 2: layering and boundaries

R-137, R-147 and R-156 are also layering findings: decisions or spec words sitting in the app or ui.

#### R-141 The Evolu adapter's `mutate` and `localState.set` never settle when Evolu fails to store the write
- **Status:** done, 2026-10-20 (Q72 a; [UI-73], [AGENT-17]; ADR 052 amended): the Evolu adapter keeps its pending writes; an error in Evolu's error store (which takes errors of every kind) sends a barrier read through Evolu's queue, and the writes from before it still waiting when it is answered are rejected with `StorageWriteError`; while Evolu refuses the database, every write is rejected at once (`pendingWrites`, `WriteHealth` from `openEvolu`); the app shows it as the runtime banner, with no toast, no field error and no undo step (`runNow`, `commandJob`, the queue's report); the watchdog stays. B-17's class, `ChangeTooBigError`, replaces the plain error of the size check on both adapters; B-17 keeps its words. Tests: `tests/integration/evolu-write-failure.test.ts` (real Evolu, SQLite failing on demand: the write rejects, it hung before), `evolu/adapter.test.ts` (a failed write rejects; an unrelated error rejects nothing; a refusal rejects all), `contract.test.ts` (the size class, naming the row), `store.test.ts` (the banner, no toast, no undo step), `runner.test.ts` (a form's field doesn't take it).
- **Reviewers:** C-2.
- **Severity:** debt. The phone's storage limits make it likelier in Phase 5, and the agent's Node replica has no compensation.
- **Evidence:**
  - `packages/storage/src/evolu/adapter.ts:69-90`: the promise resolves only in the last op's `onComplete`; `:98-101`: `localState.set` likewise.
  - Evolu drops those callbacks on a failed write: `node_modules/@evolu/common/dist/src/local-first/Evolu.js:427-432` (`OnMutateFailed`: "The tab reports the failure, and these callbacks never run"); `Shared.js:1600-1617` (including a replay that failed although the write was stored).
  - So the promise neither resolves nor rejects, against `StorageAdapter.mutate`'s contract (`packages/storage/src/adapter.ts:97-98`).
  - The app compensates instead of the adapter: `apps/app/src/runner.ts:10-15`, `:36-40` (`StuckJobError` after `QUEUE_WATCHDOG_MS`); `apps/app/src/store.ts:128-129` (reported as a `runtime` fault).
  - `openEvoluNode` (`packages/storage/src/evolu/node.ts:123-126`) gives the agent (Phase 6) and the sync tests the same adapter, with no watchdog.
- **Canonical:** the adapter owns the failure. Each `mutate` keeps a pending entry; `forwardFaults`' store subscription (`packages/storage/src/evolu/faults.ts:22-27`, wired in `open.ts:46`), or Evolu's error store directly, rejects pending writes with a storage error class when an error arrives while they wait. `localState.set` likewise. The watchdog stays as a last resort for a hang the adapter can't see (and R-211 makes it count visible time only).
- **Migration:**
  1. Add `StorageWriteError` beside `UnknownColumnError` (`adapter.ts`), with B-17's class.
  2. Keep a pending set in `createEvoluStorage`; reject it from the error subscription.
  3. A contract test with a fault injected (`contract.test.ts`: a write whose SQLite step fails).
- **Spec/ADR:** [UI-73] already says a runtime fault shows the banner; an ADR 052 amendment on who settles a failed write. What the person sees for a write Evolu may in fact have stored is Q72.
- **Guard:** the contract test; `StorageAdapter.mutate`'s doc names the rejection.
- **Lesson:** none.

#### R-142 ★ Device-local state has no catalogue and no readers: `LocalState.get` is an unchecked cast, its keys live in three packages
- **Status:** done, 2026-10-20 (ADR 160; D6): `LocalState.get` returns `unknown`; each local value is a `LocalValue` (key, scope, reader) beside its owner (`SYNC`, `OLD_RELAY`, `OLD_PAUSED` in `relay.ts`, `DEVICE_LABEL`, `THEME`, `ASK_TO_KEEP`; `COLLAPSED`, `LAST_VIEW` in `local-state.ts`), listed in `LOCAL_STATE`, read only by `readLocal` and written by `writeLocal`; a join carries the `'device'` values through their readers (`carryDeviceState`, replacing `DEVICE_STATE_KEYS`); ui's theme reads through core's. A reserved label an older version kept now reads as the platform's. Keys keep their stored names. Swept: every `localState.get/set` in `packages/`, `apps/` (the type checker listed them); the three hand-written JSON-object checks (`relay.ts`, `views.ts`'s `isMap`, `import.ts`'s `isRow`) are filter's `isRecord`. Guard: the `unknown` type; `stored-readers.test.ts` asks every value of `LOCAL_STATE` to take any JSON without throwing and to read back what it read. §1's row names the catalogue.
- **Reviewers:** C-3, S-17 (its "State on one device only" row).
- **Severity:** debt. Phase 5 readiness: on the web, a waiting service-worker version and an open tab read and write one `_ui` table.
- **Evidence:**
  - The interface: `packages/storage/src/adapter.ts:102-105`, `get: <T>(key: string) => Promise<T | undefined>`, a cast each caller chooses; the Evolu implementation `JSON.parse`s and casts (`packages/storage/src/evolu/adapter.ts:94-97`).
  - Keys and readers:

    | Key | Where | How it is read |
    |---|---|---|
    | `relay` | `packages/core/src/relay.ts:8`, `:39-42` | checked |
    | `syncPaused` | `relay.ts:59`, `:62-64` | checked |
    | `askToKeepData` | `packages/core/src/keeping.ts:49`, `:55-58` | checked |
    | `device_label` | `packages/core/src/device.ts:9`, `:49-51` | cast; a reserved label stored by an older version is used as is |
    | the theme | `packages/core/src/commands/theme.ts:4`; read in `packages/ui/src/logic/theme.ts:35` | cast |
    | `collapsed` | literal in `apps/app/src/store.ts:92`, `state/loading.ts:94`, `state/selection.ts:87` | cast to `string[]`, then spread |
    | `lastView` | literal in `apps/app/src/state/loading.ts:141` | cast |

  - Key names mix `snake_case` and `camelCase`. Only `DEVICE_STATE_KEYS` (`device.ts:16`), the hand list of keys a join carries, lists any of them.
  - §1's row "State on one device only" (`docs/architecture.md:49`) names no catalogue and has guard "—"; `stored-readers.test.ts` covers synced tables only.
- **Canonical:** one catalogue of local keys in core (`LOCAL_STATE`, like `SETTINGS` in `settings.ts:27-31`): each key with its reader (returns the value or `undefined`, never throws) and its scope (`'device' | 'account'`, S-17's shape), from which `DEVICE_STATE_KEYS` is derived and the app takes its two keys. `LocalState.get` returns `unknown`, so a cast at the call site no longer compiles; every reader goes through `readLocal(local, key)`.
- **Migration:**
  1. `get` becomes `(key) => Promise<unknown>`; the type checker lists every caller.
  2. `LOCAL_STATE` with the seven readers (the theme's and the app's two move to core, beside `DEVICE_STATE_KEYS`).
  3. Each caller uses `readLocal`.
  4. Extend `stored-readers.test.ts` to local keys: each reader takes any JSON without throwing.
  5. §1's row names the catalogue (R-186).
- **Spec/ADR:** none ([DATA-13] stands); the owner row.
- **Guard:** the `unknown` type; the reader test derived from `LOCAL_STATE`.
- **Lesson:** lesson 6 ("per value, not per table"): its guard covers synced values only, so device-local values were never asked.
- **Related:** before any Phase 5 local state (a phone layout preference would add an eighth cast) and before R-211's draft-saving adds local keys. R-181 (relay and pause as one value) and R-212 (two windows) read the same keys.

#### R-143 `UiActions` has become the app's platform port
- **Status:** done, 2026-10-21 (D20): `DeviceActions` (sync's start, join, pause and removal, keeping, the update's reload and hide, the theme, the label) beside `UiActions` (navigation, pickers, panes, questions: Set up sync… and Add a device open dialogs, so they stay there), `CommandContext.device`, `device(ctx)` in `kit.ts`; the app builds both (`store.ts`; `sync.ts` and `updates.ts` give `device`); `commandContext` records both. Test: `commands.test.ts` (R-143: a theme set without the device's actions is refused). With it, review notes F1, F2 of 07c878b: `Tx.write` takes a `MutationOp`; `mutate` resolves to nothing (`MutationResult`'s ids only echoed the ops').
- **Reviewers:** C-11.
- **Severity:** minor (naming and shape).
- **Evidence:** `packages/core/src/commands/registry.ts:38-104`: 35 members, documented as "Actions only the UI can perform (moving the selection, opening pickers…)". Twelve are device effects: `startSync`, `pauseSync`, `removeSync`, `joinAccount`, `askRemoveSync`, `protectData`, `reloadToUpdate`, `hideUpdate`, `setTheme`, `renameDevice`, `openAddDevice`, `openSyncSetup`. Their commands are pass-throughs (`packages/core/src/commands/sync.ts:8-40`, `data.ts:19`, `settings.ts:40`, `:48`). The rule-bearing parts are core functions the app calls (`setRelay`, `renameDevice`, `joinPlan`), so the decisions are in the right layer; the interface's name and doc no longer say what it is.
- **Canonical:** split into `UiActions` (navigation, pickers, questions) and `DeviceActions` (sync, keeping, updates, theme, label), both optional on `CommandContext`. The agent gets neither; the phone's app gets both.
- **Migration:** type-only; `ui(ctx)` gains a `device(ctx)` sibling in `kit.ts`.
- **Spec/ADR:** none.
- **Guard:** the types.
- **Lesson:** none.

### Category 3: one canonical way per job

#### R-144 ★ The first refresh runs outside the queue, a change during start fails with a ReferenceError, and `refresh` carries a guard only for this
- **Status:** done, 2026-10-20 (ADR 159, with R-145): start-up is the queue's first job (`enqueueOrThrow`, whose error App.vue shows), queued once every module is built; it subscribes the change signal after `startAccount`'s writes; the new day, the dev hold and the new version's notice are subscribed after it is queued; `refresh` lost its coalescing. Test: `store.test.ts`'s R-144 probe (a change from elsewhere during start: no toast, both tasks shown; it failed with the `ReferenceError` before). `runner.test.ts` for `enqueueOrThrow`.
- **Reviewers:** A-9.
- **Severity:** debt (confirmed at the store level; how often in the real app is a **suspicion**).
- **Evidence:**
  - The change signal is wired at `apps/app/src/store.ts:135` (`o.storage.onChange(changes.changed)`); the account is already connected (`apps/app/src/storage.ts:22` connects before the store exists). The store then still awaits `thisDevice(…)` (`store.ts:279`, `keeping.start()`) and runs its first `refresh()` outside the queue (`:285`).
  - A change in that window posts "Show the changes" (`apps/app/src/changes.ts:46-50`); its refresh reaches `reloadScreen` (`store.ts:109-115`), which calls `sync.reload()` while `sync` is in its temporal dead zone.
  - Probe `tdz.probe.ts` (run): `createTestStore` with `keeping.read` writing a task through another core, then yielding one macrotask → toast "Couldn't finish "Show the changes"." and `ReferenceError: Cannot access 'sync' before initialization`. Without the yield, nothing fails. In the browser `keeping.read` is `navigator.storage.persisted()` plus `permissions.query`; on the Mac one LocalState read. Whether a relay's first batch lands in that window is a suspicion.
  - `refresh`'s coalescing (`apps/app/src/state/loading.ts:154-183`, `refreshing` and `again`) exists only for this: inside the queue no refresh can overlap another (`changes.catchUp` and `watchDay`'s `post(refresh)` are both jobs). A defensive check for a case the design forbids (rule 6), kept alive by the one exception to ADR 053.
- **Canonical:** nothing reads or writes before the store is fully built, and start is the queue's first job: build every module synchronously; then `await enqueue(start)`, where `start` runs `startAccount`, `keeping.start` and the first refresh, rethrowing so App.vue still shows [UI-73]'s "couldn't open"; only then subscribe `onChange` and `watchDay`. `refresh` loses `refreshing`/`again`.
- **Migration (with R-145, one unit):**
  1. Split `thisDevice`'s async `keeping.start()` out of construction.
  2. A runner job that rethrows for the start (`enqueue` reports and swallows today).
  3. Move `storage.onChange`, `watchDay` and `exposeQueue` after it.
  4. Delete the coalescing.
- **Spec/ADR:** a line in ADR 057 / ADR 053 decision 5: start-up is a job.
- **Guard:** a store test from the probe (a change written during start gives no toast and shows both tasks; fails today); `no-use-before-define` (`variables: true`) on `store.ts` (R-145) would have flagged the TDZ.
- **Lesson:** lesson 10 (async work read late).

#### R-145 ★ The state modules form cycles that `store.ts` closes with about 20 forward-referencing lambdas, and the refresh's screen steps are a hand list
- **Status:** done, 2026-10-20 (ADR 159; D5): the store builds each module after what it calls (46 forward references → 0, `@typescript-eslint/no-use-before-define` on `store.ts`); `selectIn`/`keyIn` (`state/selection.ts`) and `viewTarget` (`target.ts`) moved down to cut three cycles; commands reach the modules above them through `connect` alone (the UI actions and four hooks); `thisDevice` is gone (keeping and updates before Settings, sync after). Each module adds its own refresh step (`onRefresh`: the Trash, lingering, tags, the editor, the picker, Settings, sync); `reloadScreen` is gone.
- **Reviewers:** A-10.
- **Severity:** debt.
- **Evidence:**
  - Forward references: `apps/app/src/store.ts:99` (`post`), `:105` (`selectNow`, `pruneLingering`, and `reloadScreen`, reading `editorChange`, `loadPickerLists`, `loadTags`, `settings`, `sync`, all defined later), `:150`, `:189-192` (`settings.propertyCreated`, `paneShown`, `quickFocus`, `lingers`, `matchedInView`, `lingerIfLeft`, `lingerIfElsewhere`, `followCreated`, `openView`, `selectNow`), `:198`, `:208`, `:237`, `:264`, `:275`; `uiFor` spreads `paneActions` and `syncUi`, defined later (`:156`, `:185`).
  - Real cycles: loading ↔ selection (`selectNow` / `navigable`, `loadOutline`); loading ↔ linger (`pruneLingering` / `loadOutline`, `shownFilter`); commands ↔ entry (`followCreated` / `runNow`, `on`); commands ↔ settings (`propertyCreated` / `run`). Any of these called during construction throws (R-144 is the first case).
  - The refresh's steps beyond the list are listed by hand in `store.ts:109-115`; a module that shows loaded data must remember to be added; `keeping` deliberately isn't, and nothing says so where it is defined.
  - The baseline holds `createAppStore` over the function size limit (`scripts/arch/baseline.json`: `max-lines-per-function` / `apps/app/src/store.ts` 80).
- **Canonical:** layered construction with no forward reference: runner → loading (which exposes `onRefresh(step)`, so it depends on nothing above it) → selection → linger → screens and editor → commands → the rest. Each module registers its own refresh step. A dependency that must point upward (commands needing linger's `lingers`) is passed as a module object built earlier.
- **Migration:**
  1. `onRefresh` in `createLoading`; `reloadScreen`'s five lines move into the modules.
  2. Reorder the store's construction.
  3. Replace each lambda with the direct reference.
  4. Turn on `no-use-before-define` for `apps/app/src/store.ts`.
- **Spec/ADR:** a sentence in ADR 112.
- **Guard:** ESLint `no-use-before-define` (`variables: true`, `functions: false`) on `store.ts`; `max-lines-per-function` falls with it.
- **Lesson:** none names it; R-144 is its cost.

#### R-146 "What is open over the list" is listed three ways that disagree; keys queued before a sync dialog or question run behind it
- **Status:** done, 2026-10-20 (Q73 a; [CMD-28] names every modal dialog a question; ADR 102 amended): `OVERLAYS` (`apps/app/src/state/overlays.ts`), innermost first, each with whether it is open, how a queued Esc closes it, whether it takes typed keys and the layer App.vue holds; `closeInnermost`, `runsAtItsTurn` and App.vue's holds read it. The editor's Discard question, the remove-sync question, *Add a device* and the sync dialog joined; a picker and a question now close before the screen they are over. A screen's own Esc or Close, queued, closes a question or picker opened over it since (`closeScreenAtItsTurn`). Tests: `overlays.test.ts`, built from the list (each overlay: a queued key dropped or run as it says, a queued Esc closes only it); `editor.test.ts` (⌘1 then the editor's Esc: the question closes, the changes stay). The editor's ⌘Enter queued behind ⌘1 is R-147's (its save becomes a job).
- **Reviewers:** A-11.
- **Severity:** debt (by reading; the effect on each dialog is a **suspicion**, not run).
- **Evidence:**
  - Esc's order: `apps/app/src/escape.ts:21-30` (`closeInnermost`: screen, `ask`, `picker`, `editingId`, `entry`, `detailOpen`, `helpPane`, selection).
  - Whether a queued key is dropped: `escape.ts:45-51` (`runsAtItsTurn`: `picker`, `editingId`, `entry`, `ask`, `quick`).
  - What holds the keys at press: `apps/app/src/App.vue:52-65` (drag, `ask`, `sync.dialog`, picker, row editor). The remove-sync question (`App.vue:451-458`), Add a device (`:459-464`) and the sync dialog (`:465-471`) hold them through their own `useKeymap` (`packages/ui/src/components/ConfirmDialog.vue:46`, `AddDeviceDialog.vue:37`, `SyncDialog.vue:57`).
  - `state.sync.dialog`, `sync.removeAsk`, `sync.addDevice` and `editor.leaving` are in neither of the queue's lists; the sync dialog is opened inside a job (`apps/app/src/state/sync.ts:81-84`).
  - Effect: a key pressed before one opened runs at its turn as a list or Settings shortcut behind it; a queued Esc hits `closeInnermost`'s first branch and closes Settings behind the still-open sync dialog. [CMD-28] says a key typed before "a question" opened is dropped.
- **Canonical:** one ordered list of overlays in the app (`state/overlays.ts`: each with `open(state)`, `close(state)`, and whether it takes typed keys), from which `closeInnermost`, `runsAtItsTurn` and App.vue's `holdScope` registrations are derived.
- **Migration:** the list → `escape.ts` reads it → App.vue registers its scopes from it (the components' own keymaps stay for their keys) → test each overlay.
- **Spec/ADR:** [CMD-28] names the dialogs if the owner agrees they count as "a question" (Q73).
- **Guard:** a test built from the list: for every overlay, a key queued before it opens is dropped and an Esc closes it.
- **Lesson:** lesson 7 (a second path around the rule); lesson 8 (a list by hand).

#### R-147 The view editor's save decides its repair from the last refresh's view, at the click, outside the queue
- **Status:** done, 2026-10-20 (Q74 a; ADR 126 amended): `updateView` lays `viewRepairPatch` of the view as stored when it writes, under the patch, for every saver; `changedFields(opened, draft)` is only the diff; the editor's Save is a job (`runThenNow` inside it) that decides at its turn and does nothing while a question or picker opened over the editor since the press (B-30). B-19's move of `changedFields` to core stays B-19's. Tests: core (a save of the name repairs unreadable chips; a sort repaired elsewhere isn't rewritten), `tests/sync/views.test.ts` (the phone's repair survives the Mac's later rename), the store (a repair elsewhere just before Save; ⌘1 then ⌘Enter saves nothing).
- **Reviewers:** A-12.
- **Severity:** debt (the overwrite is a **suspicion**).
- **Evidence:**
  - `apps/app/src/state/editor.ts:150-157`: `saveView` runs at the click (`App.vue:247`), reads `stored` from `state.views` (the last refresh) and builds the patch with `changedFields(ed.session.opened, draft, stored)` before `runThen` queues it.
  - `packages/ui/src/logic/view-editor.ts:55-58` lays `viewRepairPatch(stored)` (`packages/core/src/views.ts:429-439`: sort, group_by, chip_props, drop_rules, filter, layout_opts when unreadable or invalid) under the person's changes.
  - A view a synced change has just repaired, or rewritten in another form, is "repaired" again from the stale copy; the patch writes columns the person never touched (§4 rule 1). B-19 already notes `changedFields` decides a stored value from ui.
- **Canonical:** core's `updateView` lays `viewRepairPatch` of the row as stored now, inside its transaction, under the patch. `changedFields` returns only the diff, which is what `Changed<T>` promises.
- **Migration:** `updateView` reads the stored view in its `tx` and merges the repair → `changedFields` drops `stored` → move `changedFields` to core per B-19 in the same unit, or leave B-19 for the move only.
- **Spec/ADR:** an amendment to ADR 126 (where the repair is decided); proposed (Q74).
- **Guard:** a core test: an unreadable sort repaired elsewhere between opening and saving isn't rewritten; a two-replica case in `tests/sync/views.test.ts`.
- **Lesson:** lesson 4 (an editor saves what it opened with, here for the repair).

#### R-148 ★ A control that runs a command still takes three paths, and "Save as view" has no command (R-81 closed incompletely)
- **Status:** done, 2026-10-21 (ADR 164, D15): step 4 done with R-137 (`view.saveQuickFilter`). Steps 1–3 and 5 done for Settings and the sync dialog: `CommandButton` takes `view`; `CommandSwitch` runs `on`/`off` (the pin switch, sync on this device); the week start and theme selects, the file choosers and the property panel run their commands through `useCommand().run`; Settings' "New view" and "Edit view…" are `view.new` and `view.edit` on the selected view (the editor returns to Settings when the command runs there, and opens a view that isn't open first); Export, Show tasks, Export first and New property are `CommandButton`s. The store actions that only ran a command are gone, guarded by signature `command-wrapper-action` (12 of 12 in the old code; a block body that only awaits a run is its named blind spot); the remove-sync question's answer keeps its action (a `ConfirmDialog`'s choices are values), with a reasoned exception. Then `App.vue`'s (ADR 164 decision 6): `ControlRun.tasks` names the tasks a control acts on, which the runner makes the target (the list's `target`, by keys); the detail and several-tasks panes run `task.rename`, `task.setNotes`, `task.setProperty` and `task.setFlag` on the tasks they were typed for; the tag chips and the detail pane's tag links run `tag.show`; the list runs `detail.open` and `task.rename` for its gestures; the quick filter bar's ↓ runs `selection.down`. `command-wrapper-action` also reads the app's components for a handler that runs a command it names; none is left (a menu's `(id) => store.run(id)` hands over a chosen id).
- **Reviewers:** U-2.
- **Severity:** debt; structural for the fixed point "every user action has a command" in one case.
- **Evidence:** the canonical path is `CommandButton` or `ConfirmButton` (ADR 101, ADR 132 decision 4). These controls emit an event that `App.vue` sends to a store action that only runs a command:
  - Settings, General: `SettingsScreen.vue:160` (week start) → `App.vue:262` → `settings.actions.weekStart` → `d.runThen('settings.setWeekStart')` (`apps/app/src/state/settings.ts:123`); the next control, `:167` (theme) → `App.vue:263` runs `store.run('settings.setTheme')` directly. Two neighbouring selects, two paths.
  - Settings, Data: `SettingsScreen.vue:205` "Export all data as JSON" → `App.vue:264` → `d.run('data.export')` (`settings.ts:126`).
  - Settings, Sync: `SettingsScreen.vue:236` (switch) → `App.vue:283` → `d.run('sync.resume' | 'sync.pause')` (`apps/app/src/state/sync.ts:125`).
  - Settings, Views: `ViewSettings.vue:48` (Restore) → `d.run('view.restoreBuiltins')` (a `CommandButton` since R-156); `:58` (pin switch) → `d.runControl('view.pin' | 'view.unpin', { view })` (`settings.ts:63-64`); `:42` ("New view") and `:62` ("Edit view…") enqueue their own jobs named after `view.new`/`view.edit` (`settings.ts:58-62`) and don't run those commands. In the same panel Reset and Delete are `ConfirmButton`s with `:view` (`ViewSettings.vue:67`, `:71`).
  - Settings, Tags: `TagSettings.vue:65` (Show tasks) → `d.run('tag.show')` (`apps/app/src/state/tag-list.ts:67`); Delete is a `ConfirmButton` (`:87`). Tag links in `DetailPane.vue:103` → `App.vue:373` `store.run('tag.show')`.
  - Settings, Properties: `PropertySettings.vue:114` (create), `:122` (built-in inherited), `:187`, `:192` (`property.update`), `:196` (`property.setP`) → store actions → commands.
  - Quick filter: "Save as view" (`QuickFilterBar.vue:51` → `App.vue:349` → `apps/app/src/state/quick-filter.ts:60-65`) is an enqueued job with **no command**: not in the palette, no key, against CLAUDE.md's "Every user action has a command and a keyboard path".
  - Why the components can't use the canonical path: `CommandButton` has no `view` prop (`CommandButton.vue:9-21`), though `ControlRun.view` exists for this (`key-hints.ts:25-26`) and `ConfirmButton` has it (`:20-21`); `Switch` (`Switch.vue`) can only emit.
- **Canonical:** every control that runs one command names it. `CommandButton` gains `view`; a command-running `Switch` (or `CommandButton`'s `args` for a switch) covers pin and sync on; a select passes its value as `args` (week start, theme); Settings' "New view" and "Edit view…" run `view.new`/`view.edit` on the view (ADR 104's "as if that view were open"), the return to Settings decided by the screen the command starts from, not a second job; "Save as view" becomes a command.
- **Migration:**
  1. `CommandButton` takes `view`.
  2. A command-running switch.
  3. Move each listed control; delete the store actions that only wrap `d.run`.
  4. A command for "Save as view", spec first (with R-137's `savedQuickView`).
  5. `view.edit`'s return to Settings needs a look at `openViewEditor({ returnTo })`.
- **Spec/ADR:** [UI-59] (a command for "Save as view", Q75); one line in ADR 101's scope on switches and selects.
- **Guard:** R-81 proposed one and closed with "No signature (D9)", which is why the class stayed. Proposed: a signature `command-wrapper-action` over `apps/app/src/state/**` for an action whose body is only `d.run(…)`/`d.runControl(…)` (`/:\s*\([^)]*\)\s*=>\s*d\.run(?:Control|Then)?\(/`), and over `App.vue` for `@[a-z-]+="[^"]*store!?\.run\(`.
- **Lesson:** lesson 1 (only the named instances fixed) and lesson 7 (a second path around the rule).
- **Why ★:** reviewer 3: the phone wants every action as a command a tap or a menu can name.

#### R-149 "Is this a field that can be inherited?" is tested three ways, one of which accepts `toString`
- **Status:** done, 2026-10-21: filter's `isInheritableField` (by `INHERITABLE_FIELDS`, beside `isDateField`/`isFlagField`); `setInherited` refuses through it (the agent, an import), `codecOf` and `inheritedFields` read `INHERITABLE_FIELDS`, `DEFAULT_INHERITED` is `Record<InheritableField, boolean>`, `inheritedKey` and `settings.setInherited`'s `field` take an `InheritableField`, Settings → Properties' rows by the guard. Tests: `fields.test.ts` (every built-in, and `toString`, `constructor`, `__proto__`, `hasOwnProperty`), `import-checks.test.ts` (`toString` and `constructor` refused).
- **Reviewers:** C-8.
- **Severity:** minor (a confirmed bug with no product effect: a junk setting row).
- **Evidence:** `packages/core/src/operations/settings.ts:20` uses `field in DEFAULT_INHERITED`, true for prototype keys (`DEFAULT_INHERITED` is a plain object from `Object.fromEntries`, `settings.ts:94-96`); `settings.ts:41` uses `Object.keys(DEFAULT_INHERITED).find(…)`; `settings.ts:40` uses `Object.hasOwn(SETTINGS, key)`. Probe `p2.mts` (run): `setInherited({ field: 'toString', inherited: true })` is accepted and stores `inherited:toString`; `settingProblem` finds no codec for it, so nothing refuses it. Reachable by the agent and an import.
- **Canonical:** filter's `INHERITABLE_FIELDS` (`packages/filter/src/fields.ts`), already the projection's list, through an `isInheritableField` guard; `DEFAULT_INHERITED` becomes a `Record<InheritableField, boolean>`.
- **Migration:** add the guard; use it in both places in `settings.ts` and in `operations/settings.ts`.
- **Spec/ADR:** none.
- **Guard:** the type (`setInherited`'s `field: InheritableField` for the app; the guard for the agent); a test with `toString` and `constructor`.
- **Lesson:** lesson 8 (a check built for one form).

#### R-150 Three kinds of write op that both adapters treat as one; `insert` has no product caller
- **Status:** done, 2026-10-21: `MutationOp` is `update` and `upsert`; both adapters write `op.id`, which core always makes; `undo-rows.ts`' dead branch and `ChangeTooBigError`'s null id gone; the contract tests create a row by an upsert of a new id (`create`).
- **Reviewers:** C-9.
- **Severity:** minor (a dead variant and an unreachable branch).
- **Evidence:** `MutationOp` has `insert`, `update`, `upsert` (`packages/storage/src/adapter.ts:15-21`). The stand-in makes every op an upsert (`packages/storage/src/sqlite-adapter.ts:74-79`); the Evolu adapter sends `insert` as `e.upsert` (`packages/storage/src/evolu/adapter.ts:81-84`). Core never emits `insert`: `Tx.insert` writes `type: 'upsert'` (`packages/core/src/tx.ts:97`); undo writes `update` or `upsert` (`undo-rows.ts:115`, `:139`). The `op.type === 'insert'` branch in `undo-rows.ts:93` is unreachable. `insert` appears only in `packages/storage/src/contract.test.ts:37`, `:73`, `:120`, `:126`.
- **Canonical:** two kinds: `upsert` (may create) and `update` (an existing row's columns, refused by `Tx` when the row doesn't exist, R-120). Remove `insert`.
- **Migration:** drop the variant; the contract tests write `upsert`; delete the dead branch.
- **Spec/ADR:** none.
- **Guard:** the type.
- **Lesson:** none.

#### R-151 Small second copies of rules that have an owner
- **Status:** done, 2026-10-21: `restoreTask` asks `liveTaskOrNull` (`tasks.ts`; `liveTask` throws through it); `unreadableText` (`json.ts`, beside `parsedJson`) words an unreadable JSON value for both of `views.ts`' places and for the import's check (`import-checks.ts`, a third copy). With it, review note F1 of 554772b: a toast's value is the codec's text (`ToastWords.valueText`, was `labelOf`), so a rule's duration toasts `1h 30m`, a yes/no `yes`; test `apps/app/src/toast-words.test.ts`.
- **Reviewers:** C-12.
- **Severity:** minor.
- **Evidence and canonical:**
  - "Is this task live?" as SQL in `restoreTask` (`packages/core/src/operations/trash.ts:15-17`), beside `liveTask` (`tasks.ts:95-99`, R-61's one): use a non-throwing `liveTaskOrNull`, or the schema's `taskState`.
  - A view JSON column's problem text written twice: `packages/core/src/views.ts:79` and `:413`: one `unreadableText(column)`.
- **Migration:** mechanical.
- **Spec/ADR:** none.
- **Guard:** jscpd covers neither (both short); reviewer.
- **Lesson:** lesson 3.

#### R-152 `view.editFilter` opens the editor on the live `state.viewId`; `view.edit` passes its pinned view
- **Status:** done, 2026-10-20: `view.editFilter` runs `ui(ctx).openViewEditor(ctx.view.id, 'text')`; `editFilter` left `UiActions` (the type is the guard). Test: `commands.test.ts`, `/` on its pinned view.
- **Reviewers:** A-13.
- **Severity:** minor.
- **Evidence:** `apps/app/src/store.ts:168`: `editFilter: () => openViewEditor(state.viewId, { tab: 'text' })`. The command (`packages/core/src/commands/defaults.ts:307`) calls `ui(ctx).editFilter()`, while `view.edit` passes `ctx.view?.id` (`commands/views.ts:8`). A palette pick runs on the target pinned when the palette opened (ADR 055); §3 forbids reading the open view inside a job.
- **Canonical:** `view.editFilter` runs `ui(ctx).openViewEditor(ctx.view.id, 'text')`; `editFilter` leaves `UiActions`.
- **Migration:** two lines and the `UiActions` member.
- **Spec/ADR:** none.
- **Guard:** the `UiActions` type loses the member.
- **Lesson:** lesson 10.

#### R-153 A drag's start ends the entry row outside the queue, so a queued submit drops the typed title
- **Status:** done, 2026-10-20: the drag no longer ends the entry row: the press that starts it already does, through `entry.end` (queued, keeping the title). The drag is a gesture at once (drawn, holding the keys, ended at the release or Esc), and which tasks it drags is decided in its turn (`startDrag` posts the decision): the selection the clicks queued before it left (a ⌘-click just before counts); the drop is a job after it, at the point released, checked against the decided targets. `DragDeps` holds no `entry` and runs commands with `runNow`. Tests: `entry.test.ts` (the queue held: the press's end, then the drag, keeps the title; a ⌘-click then a drag drags both), `drag.test.ts` (the queue held: the drag starts and ends at once and its drop on a view lands; a row gone by its turn drags nothing).
- **Reviewers:** A-14.
- **Severity:** minor (**suspicion**, by reading).
- **Evidence:** `apps/app/src/drag.ts:62` sets `state.entry = null` synchronously at the drag's start. `entry.submit`'s job returns when it finds no entry (`apps/app/src/state/entry.ts:102-104`), as does `entry.end`'s submit (`:152-156`), which a click elsewhere queues to keep a typed title ([CMD-27]). With the queue busy (a synced refresh), a drag started right after Enter or a blur loses the title. Every other way the entry row ends runs inside a job (`screens.ts:26`, `escape.ts:26`, `entry.ts:153-155`).
- **Canonical:** the drag ends the entry through `entry.end()` (queued), like a click elsewhere.
- **Migration:** `startDrag` calls an injected `endEntry`.
- **Spec/ADR:** none.
- **Guard:** a store test holding the queue: submit, start a drag, release; the task exists.
- **Lesson:** lesson 10.

#### R-154 The list's click and drag rules live in `TaskList.vue`, on bare `setTimeout`, with two "plain click" rules
- **Status:** done, 2026-10-21 (Q76 a; [UI-69] says ⌥ makes no difference): `packages/ui/src/logic/click-intent.ts` (`createClickIntent`, on injected `Timers`) owns press → select / wait / edit / drag with one `plainClick` (no ⇧, ⌘ or Ctrl); `TaskList.vue` binds it. Unit tests on fake timers (`click-intent.test.ts`); signature `timer-in-component` (no `setTimeout` in ui's components). With R-205's `pointercancel` fix (same code).
- **Reviewers:** U-9.
- **Severity:** minor. Do it before Phase 5's tap and long-press work ([UI-26]), which extends it (R-205, R-209).
- **Evidence:** `TaskList.vue:150-216` holds the [UI-55] wait for a second click, the [UI-69] click-to-edit wait, and the drag threshold, on bare `setTimeout` (`:200`, `:209`), where every other ui timer is injected through `Timers` (`timing.ts:45-51`; `toast.ts`, `createTodayTick`, `update-check.ts`). "A plain click" is written twice and differently: `:176` excludes Alt, `:206` doesn't, so an Alt-click on a selected task of several waits to narrow the selection, but an Alt-click on a title never opens the editor. These rules are tested only end to end through `?dblclick=`.
- **Canonical:** a `click-intent.ts` module in `packages/ui/src/logic` with injected `Timers`, owning the press → select / wait / edit / drag decision, unit-tested with `fakeTimers`; `TaskList` binds it; Phase 5's tap and long-press extend it.
- **Migration:** extract; keep `doubleClickMs` as its option; one modifier rule (Q76).
- **Spec/ADR:** none.
- **Guard:** a signature for `setTimeout(` in `packages/ui/src/components/**` (no other site today).
- **Lesson:** none.

### Category 4: accretion

#### R-155 The task commands are inline in `createDefaultRegistry`; quick entry's parser is one 220-line function
- **Status:** done, 2026-10-21: the commands: `commands/tasks.ts` (the task commands, `moveToTargets`, `DATE_FIELD_COMMANDS`) and `commands/navigation.ts` (the UI-only ones, `JUMP_NUMBERS`), each a few `add…` groups; `createDefaultRegistry` only calls them in palette order (the registry's 97 commands compared before and after: the same order, titles, keys and flags); `registry.ts`' disable has its reason. Quick entry: three exported stages over one `Scan` (`scan`, then `markers`, `endPieces`, `assemble`), their helpers module functions (`readValue`, `slashField`, `markerAt`, `piecesFrom`, `pieceEndingAt`, `timeBefore`, `acceptor`, `setValue`); checked equal to the old parser on 30,000 random texts (a throwaway property test, not kept), and each stage tested (`quick-entry.test.ts`, R-155).
- **Reviewers:** C-10.
- **Severity:** debt. Both are baselined size debt that grows with each command or quick-entry rule; the phone's work will add to both.
- **Evidence:**
  - `packages/core/src/commands/defaults.ts:70-361`: `createDefaultRegistry` registers about 20 task and selection commands inline (about 290 lines). Every other area has its own module added with one call (`addFlagCommands`, `addTagCommands`, `addViewCommands`, `addSettingsCommands`, `addDataCommands`, `addHistoryCommands`, `addTrashAndHelp`, `addPropertyCommands`; `:316-359`). Baseline: `max-lines-per-function` 187 for `defaults.ts`.
  - `packages/core/src/quick-entry.ts:105-321`: `parseQuickEntry`, with nested `readValue`, `slashField`, `pieceEndingAt`, `timeBefore`, `accept` closures. Baseline: `max-lines-per-function` 142, `complexity` 36.
  - Also baselined: an `eslint-disable` without a reason, `packages/core/src/commands/registry.ts:184` (`suppression-without-reason` 1).
- **Canonical:** `commands/tasks.ts` with `addTaskCommands(add)` (`newTask`, `saveRowEdit`, the date commands); `createDefaultRegistry` only calls the `add…` modules in palette order (a comment there says the order is why some sit where they do). Quick entry as three pure stages, each tested: `markers(tokens)`, `endPieces(tokens, markers)`, `assemble(pieces)`; the tokenizer and `readValue` become module functions over a `QuickEntryContext`. `registry.ts:184` gets a reason.
- **Migration:** move-only for the commands (palette order pinned by `commands.test.ts`); quick entry one stage at a time under the [CMD-36]–[CMD-43] tests. Do the command split before the phone adds touch commands.
- **Spec/ADR:** none.
- **Guard:** the baseline counts fall to zero for these files and stay there.
- **Lesson:** none.

#### R-156 Spec-worded sentences, and the export's file name, are built in the app and in components (§3 "Spec-worded text")
- **Status:** done, 2026-10-20 (Q77 c; D4): core words [UI-05]'s footer (`taskFooterText`), [VIEW-17]'s notice and problem (`branchNoticeText`), the export's name (`exportFileName`, from `EXPORT_FORMAT`), [DROP-08]'s sentence (`ViewRuleCheck.status`) and [PROP-22]'s (`FLAGGED_KEY_TEXT`); ui's `paneText` words every pane placeholder, properties' too ("Add …", "Mixed"; `FlagSelect` takes its field); `tagLinkTitle` the [UI-66] tooltip (a tag chip's `label`); `summaryLead` "Creates"/"Saves", before core's `NO_TITLE_TEXT`; [VIEW-17]'s notice names its actions by id. A `CommandButton` takes its command's title unless it says otherwise (`TITLE_OF`; `icon` for an icon-only one): eleven copies of a title gone, and Settings → Views' Restore is a `CommandButton` (its store action and events gone, part of R-148). Guard: `tests/integration/spec-words.test.ts` (a spec sentence written in a component or the app fails unless listed as a label, with why; the list can't go stale). Left, by D4: empty-list lines and a control's description stay in their component; the drag hint ([UI-19]) isn't spec-worded; the rule editor's "Enter a value." is R-133's.
- **Reviewers:** A-18, U-6.
- **Severity:** minor (both).
- **Evidence:**
  - In the app (A-18):
    - [UI-05]'s footer "Created 27 Sep · updated by Hermes 2h ago" is assembled at `apps/app/src/state/panes.ts:73`; core owns only its middle (`updatedByText`).
    - The [VIEW-17] notice adds its period in the app (`apps/app/src/state/chrome.ts:79`).
    - The export's file name is made by a regex on the display name (`apps/app/src/state/commands.ts:115`), though `STORAGE_NAME` exists (`packages/core/src/app-info.ts:9`).
  - In ui's components (U-6):
    - [DROP-08]'s status sentences in `ViewEditor.vue:248` ("Tasks can’t be added or dropped here (nothing can be inferred). Add a rule…"; the spec quotes "nothing can be inferred", `docs/spec/views.md:64`; core's `viewRuleCheck`, `packages/core/src/rule-check.ts`, owns the check but not the sentence) and `:253` ("A new task already matches this view.", "A task changed by these rules will match this view.").
    - [PROP-22]'s exact words as a component constant: `PropertySettings.vue:24` (`RESERVED_KEY`), next to `EditableProperty.problem`, which core words.
    - "Mixed" ([UI-51]) five times: `BulkPane.vue:56`, `FlagSelect.vue:20`, `DateFieldRow.vue:32`, `PropertyEditor.vue:67`, `:82`.
    - "Add …" three times: `logic/fields.ts:10` (`paneText`), `PropertyEditor.vue:69`, `:82`.
    - "Needs a title" ([CMD-36], [UI-68]) in `QuickEntrySummary.vue:16`.
    - A scan of the spec's quoted phrases (192 of 8–80 characters) finds 45 verbatim in `.vue` files; most are labels, which §3 probably doesn't mean (Q77); the messages above are not labels.
- **Canonical:** a sentence that reports a state comes from that state's owner, in core: `taskFooterText(task, clockWords)`, the [VIEW-17] notice's whole sentence, `exportFileName(today)` beside the export command; `viewRuleCheck` returns its sentence (or `ruleCheckText(check)`); [PROP-22]'s words beside `keyProblem`. ui's `paneText` (`logic/fields.ts`) words every pane placeholder, built-ins and properties alike (`paneText(field | property)` with `empty` and `mixed`).
- **Migration:** move them, with unit tests named [UI-05]/[VIEW-17]/[EXP-01]/[DROP-08]/[PROP-22]; bind the placeholders through `paneText`. The "Mixed" and "Add …" placeholders touch `PropertyEditor`, `DetailPane`, `BulkPane`, as R-127 does: one unit.
- **Spec/ADR:** none; Q77 asks whether §3 covers labels.
- **Guard:** a test built from the spec: each quoted sentence (ending in `.` or more than four words) found verbatim in `packages/ui/src/components/**` fails unless listed as a label; a reviewer item for template literals with spec words in `apps/*/src/state`.
- **Lesson:** none.

#### R-157 The plain button look is drawn six times at four heights (R-64 closed incompletely)
- **Status:** done, 2026-10-21 (Q78 a, after the owner's render): `.button` in `app.css` at `--control-h` (36px) and `.button-small` at `--control-h-small` (30px, the Trash's buttons and Settings → Properties' two rows of answers), both tokens in `tokens.css`; ADR 132's list names them. The seven rules are gone (ViewEditor, ViewSettings, TagSettings, ConfirmButton, SettingsScreen, TrashScreen, PropertySettings); what stays in a component is a place (`ViewSettings`' `.edit`) or a weight (`TagSettings`' `.strong`). `ConfirmButton` draws `.button` and keeps only its danger and armed looks. ViewNotice's actions (28px) are `.button-small` too (review F2 of 62e6871). A disabled button is faded (`opacity: 0.5`), the default's accent kept (review F1). Snapshots: the view editor's Cancel and Save view (40 → 36px), Settings → Data and Sync (34 → 36px), the Trash's buttons (26 and 30 → 30px, on the pane's colour, their text one step larger), the view notice's actions (28 → 30px), Properties' answers (on the pane's colour, as every plain button is), a disabled Save view and Rename.
- **Reviewers:** U-7.
- **Severity:** minor (debt in the jscpd baseline).
- **Evidence:** `app.css` has `button.button-primary` (`:151`) and `button.button-danger` (`:185`) but no plain `.button`; components use `class="button"` 14 times and each draws it:

  | Where | Height | Padding |
  |---|---|---|
  | `ViewEditor.vue:641-649` | 40px | 20px |
  | `ViewSettings.vue:140-151` | 36px | 16px |
  | `TagSettings.vue:149-162` | 36px | 16px |
  | `ConfirmButton.vue:47-56` | 36px | 16px |
  | `SettingsScreen.vue:337-346` | 34px | 12px |
  | `TrashScreen.vue:93-104` (`.empty-button`, `.act`) | 30px | 12px |

  `scripts/arch/baseline.json` holds `dup/jscpd` `ui/src/components/TagSettings.vue:css: 13` and `ViewSettings.vue:css: 13`. `design.test.ts:64-92`'s fingerprint test compares components only with `app.css`'s classes, and by its own comment a copy that changed one declaration passes.
- **Canonical:** ADR 132 decision 1: one `.button` in `app.css`, height from a token (`--control-h`, and `--control-h-small` if the Trash's row buttons stay small); `ConfirmButton`'s plain state uses it.
- **Migration:** one class; delete the six rules; strict snapshots change only where the owner picks one height (Q78). Part of R-204's size work (it moves six counted sizes into a token).
- **Spec/ADR:** a line in ADR 132's list.
- **Guard:** jscpd's baseline falls to 0 for the two files; `.button` in `app.css` puts it under the fingerprint test.
- **Lesson:** lesson 1.

#### R-158 `ViewEditor.vue` is the one file over the size limit, and holds most of ui's stylelint baseline
- **Status:** done, 2026-10-21 (D18): `ViewLayout.vue` and `DropRulesEditor.vue`, each binding the session as `ChipChooser` does; `ViewEditor.vue` 658 → 470 lines, under the limit. Each owns its styles; the two looks they share with the editor became shared classes in `app.css`, `.segmented` (the tabs, "Show as") and `.add-button`. The moved rules' stylelint entries were fixed in the move (their order, one `.rule .x`). The Sort field kept its space below, which came from the editor header's `.top` rule leaking into `.field top`; it is written out now. Every ViewEditor story compared strictly: unchanged. Baseline 29 → 26 violations, 619 → 555 lines over.
- **Reviewers:** U-10.
- **Severity:** minor.
- **Evidence:** `scripts/arch/baseline.json`: `eslint/max-lines` `ViewEditor.vue: 68`, the only over-limit file in the repo (§6: 500 per `.vue`; the file is 662 lines); also `stylelint/no-descending-specificity: 2`, `no-duplicate-selectors: 1`, `declaration-property-value-keyword-no-deprecated: 1`. Other ui entries: `TaskList.vue` (3 + 1 + 1 vendor prefix), `TaskRow.vue` (2 + 1), `SidebarLink.vue` (1), `EntryField.vue` and `HelpPage.vue` (vendor prefix). The Builder's rows and the chips were split out (`ConditionRow`, `ChipChooser`); the Layout section (`:162-203`) and the rules section (`:222-256`) weren't.
- **Canonical:** rule 11, split, don't compress: `ViewLayout.vue` and `DropRulesEditor.vue`, each binding the session as `ChipChooser` does.
- **Migration:** extract both; fix the stylelint entries while moving their rules; ratchet. Easiest straight after R-132 (both change `ViewEditor.vue`).
- **Spec/ADR:** none.
- **Guard:** the existing ratchet.
- **Lesson:** none.

#### R-159 Small accretion in ui
- **Status:** done, 2026-10-21: the stale `c:<parent>` comment gone; `rowEditTitle` (`quick-entry.ts`) is the one title rule, for `rowEditOf` and EntryField's summary; Settings → Properties' built-ins are the catalogue's `inSettings` fields (`SETTINGS_FIELDS`), `LISTED` gone; `menuItemFor` (`logic/menu.ts`) builds a menu item for the store and the stories (`stories/menu-items.ts`: `storyItem`, `storyKey`), so no story writes a key or a label; `dateLook` (`format.ts`) decides the do date's star and the deadline's red for the panes and the chips; `groupLabel` (core's `grouping.ts`, which builds its refusal from it too) names a grouping for the picker, the pill and the refusal. Guards: `builtin-field-list` catches the common words in a run of three or beside a catalogue list; `literal-key-glyph` reads the stories too. Tests in `format.test.ts`, `menu.test.ts`, `quick-entry.test.ts`, `arch.test.ts`.
- **Reviewers:** U-11 (its `TOAST_MS` row is in R-186).
- **Severity:** minor.
- **Evidence and fix, each:**
  - `TaskList.vue:25`: the comment names a row key `c:<parent>` that nothing makes any more (no `'c:` in ui or the app). Remove it.
  - `EntryField.vue:120` repeats `rowEditOf`'s title rule (`quick-entry.ts:192`: `draft === saved ? saved : parsed.title`) for the summary line. Return the title from `rowEditOf`, or a `rowEditTitle` beside it, used by both (R-70's "worked out once").
  - `logic/fields.ts:13` `LISTED = ['title', 'notes', 'status', …DATE_FIELDS, 'tags', …FLAG_FIELDS]` is a hand list of the built-ins Settings → Properties shows, under a header that says "never from a list kept here". `builtin-field-list` doesn't see it because `COMMON_WORD_FIELDS` (`signatures.ts:39`) removes `title`, `notes`, `status`, `tags` from its pattern. Fix: a catalogue flag (`inSettings`) beside `inBuilder` and `sortRank` in `packages/filter/src/fields.ts`. Lesson 8.
  - Stories write menu keys and labels by hand: `ContextMenu.story.vue:8-11` (`'⇧N'`, `'M'`, `'⌫'`), `TrashScreen.story.vue:7`: R-108's class for menus. Fix: build them from `createDefaultRegistry()` as `stories/setup.ts:7` does. (`literal-key-glyph`'s `COMPONENTS` scope leaves stories out.)
  - `DateFieldRow.vue:34-35` decides by field name that the do date shows a star and the deadline is red; `format.ts:110` decides the deadline's red tone for chips again. Fix: one `dateLook(field)` in `format.ts`.
  - `format.ts:128` (" · by top-level task") and `editor.ts:44` ("Top-level task") name one grouping twice. Fix: one name from `groupOptions`.
- **Guard:** the two signature gaps named above (`builtin-field-list`'s common-word hole; `literal-key-glyph`'s scope).
- **Lesson:** lesson 8 (the `LISTED` gap).

#### R-160 The store's surface: members only tests read, and a writable `schema`
- **Status:** done, 2026-10-21: the members only tests read sit under `store.testing` (`view`, `justShifted`, the editor opened as a job), guarded by signature `store-testing-in-product`; `on` stays on the surface, the way tests name a target. `settings.selectedPropertyKey` is gone (tests read the id, `selectedKeyOf` in `state/testing.ts`); `schema` is returned `computed`; `toList` clears the editor once. The store's drag wrappers moved to `drag.ts` (`dragControls`) on the way, and the signatures over test code to `scripts/arch/test-signatures.ts` (with `scopes.ts`), at `signatures.ts`'s size limit.
- **Reviewers:** A-15.
- **Severity:** minor (R-86's class, carried).
- **Evidence:** product code never reads these members: `view` (`apps/app/src/state/chrome.test.ts:17`, `commands.test.ts:53`); `justShifted` (tests only); the queued `openViewEditor` (`editor.test.ts:72-182`); `settings.selectedPropertyKey` (`property-settings.test.ts:20-57`, `settings.test.ts:13-17`; these tests pin the selection by key, not by the id the panel holds). `schema` is returned as a writable `ShallowRef` (`apps/app/src/store.ts:287`), though R-19 makes `state` read-only outside the store. `toList` clears `state.editor` a second time after `leaveList` (`apps/app/src/state/screens.ts:25`, `:43`).
- **Canonical:** tests read the selected property's id from `state.settings.selectedProperty`; the other members leave the surface, or a test-only accessor in `state/testing.ts` exposes them; `schema` returned `computed`/`readonly`; drop the duplicate assignment.
- **Migration:** mechanical; the type checker.
- **Spec/ADR:** none.
- **Guard:** none cheap (knip can't see object members); a reviewer item.
- **Lesson:** none.

#### R-161 A pick is a stringly `kind:arg` protocol written in two packages and parsed twice
- **Status:** done, 2026-10-21 (D16): `PickValue` (`packages/ui/src/logic/picker.ts`), one kind per thing a picker picks; `PickerItem<V>` is a choice with its `pick` or a note (no pick, shown disabled); the combobox keys items by `itemKey` (never read back) and emits the item's pick; the calendar picks `{ kind: 'date' }` itself. The app's `PickOf` gives each picker its kinds: each builder lists only those (`satisfies`), `onPick` reads the value as the open picker's kinds in one place and hands it to that picker's handler (`byPicker`, typed by `PickOf`: a picker without its handler doesn't compile), which switches on `kind` (`valueOf` for a property's value). No `split(':')`, no `JSON.parse` of a pick; `registry.paletteIdOf` went (the palette's pick carries its typed id). Swept: `split(':')`, `JSON.parse(arg`, `'kind:'` string prefixes in `apps/` and `packages/ui`: none left (a quick-entry tint's `tag:` id is an identity, not a pick).
- **Reviewers:** A-16.
- **Severity:** minor.
- **Evidence:** produced in ui: `packages/ui/src/logic/tags.ts:11-15` (`tag:`, `add:${JSON.stringify(…)}`, `invalid`), `packages/ui/src/logic/fields.ts:26-28` (`set:`, `invalid`); in the app: `apps/app/src/state/pickers.ts:80-153` (`cmd:`, `view:`, `task:`, `group:`, `new:`, `opt:`, `top`, `clear`, bare dates, keys, tags, themes). Parsed by `value.split(':')` twice (`pickers.ts:235-236`, `:179-180`), with `JSON.parse` of a string (`:249`).
- **Canonical:** `PickerItem<V>` with a typed value union per picker kind; `onPick(value: V)`.
- **Migration:** type the items per kind; the switch narrows.
- **Spec/ADR:** none.
- **Guard:** the type.
- **Lesson:** none.

#### R-162 A task's built-in columns are cast at each read in the app
- **Status:** done, 2026-10-21: `DecodedTask` (`packages/core/src/query.ts`), what `decodeTaskRow`, `queryTasks` and `getTask` return, types the built-in columns once (each the catalogue stores as text, filter's `TEXT_STORED_FIELDS`, is text or null, the title text; tags a list of text; read tolerantly); the app's rows are `DecodedTask`; `liveTask` reads `parent_id` once; `rowChips` and `ownValues` take a part of one. Every `.parent_id as`, `.tags as`, `.do_date as`, `.due_date as`, `.deadline as`, `.notes as` cast in apps and packages is gone (`query.ts`' own outline decoder aside). The lint guard is B-40: it reports about 20 older assertions first.
- **Reviewers:** A-17.
- **Severity:** minor.
- **Evidence:** `apps/app/src/state/panes.ts:70-71` (`notes`, `do_date`, `due_date`, `deadline`, `tags`); `pickers.ts:53`, `:144`; `state/commands.ts:124` and `state/entry.ts:50` (`parent_id as string | null | undefined`). `TaskRow` is `Record<string, unknown> & { id; ancestor_ids?; status }` (`packages/filter/src/evaluate.ts:13`).
- **Canonical:** core's decode (`decodeTaskRow`) returns a type with the built-in columns typed; property values stay `unknown` by key.
- **Migration:** the type in core; delete the casts.
- **Spec/ADR:** none.
- **Guard:** the type; `@typescript-eslint/no-unnecessary-type-assertion` catches the leftovers.
- **Lesson:** none.

**In the tooling** (reviewer 4's categories 3 and 4):

#### R-163 ★ The agent's guard is beaten by a prefix of `--no-verify` or by a nested shell, has two shell parsers, and still refuses another repo's hooks path (B-14)
- **Status:** done, 2026-10-20 (B-14 closed): every rule reads a line through one parser, `commands()`, walked with nested scripts (`sh|bash|zsh -c`, a here-string, `echo … | sh`, `eval`) and the directory each command runs in, a `cd` holding until its subshell ends (`walk`); a program past shell keywords (`if`, `while`, `!`, `{`), runners and their options (`env -i`, `nice -n 5`, `stdbuf -oL`, `timeout 60`), `\git` as git; a `cd` holds in its own subshell only. Refused: `--no-verify` as any prefix git takes (`--no-v` on); `git commit -n` in a cluster, a value letter's value skipped (`-mnice`, `-mm` are messages); `core.hooksPath` set by `git config` (`set`, `--add`, `--global`), `git -c`, `--config-env`, `GIT_CONFIG_KEY_n`, `GIT_CONFIG_PARAMETERS`, in this repository (the hook's `cwd`, `cd`, `-C`, `--git-dir`, `GIT_DIR`; not `--work-tree`) and to anything but its own `.git/hooks`; `LEFTHOOK=0` and `LEFTHOOK_EXCLUDE`; `lefthook uninstall`; a write or removal under `.git/hooks` (a redirection, `rm`, `mv`, `cp`/`cp -t`, `tee`, `find -delete`, the editing tools); inline code (`node -e`, `python3 -c`) writing the baseline or the hooks. Not covered (it guards against an agent's slip, not an attacker): a `lefthook-local.yml` that skips hooks, a script run from a file, a runner it doesn't list (`chrt 10 git …`, `gtimeout 60 git …`), `env -S "…"`, `printf … | sh`, a heredoc piped into `sh`, `find` deleting from a directory above the hooks (`find .git -name pre-commit -delete`). Tests: `guard.test.ts`, each form refused and let through (another repository's hooks path, B-14).
- **Reviewers:** T-14.
- **Severity:** debt. It guards against an agent's slip, not an attacker, but rule 7 rests on it.
- **Evidence** (re-run with `node` against `guard.mjs`):
  - `refusal('git commit --no-verif -m x')` and `refusal('git push --no-verif')` return null; git accepts a unique prefix of a long option, and the audit made a commit past a failing hook this way in a scratch repo.
  - `refusal('sh -c "git commit -n -m x"')` returns null: `unquoted()` (`scripts/review/guard.mjs:8-13`) blanks the quoted body.
  - Also not refused (from the audit): a baseline write by `node -e "…writeFileSync('scripts/arch/baseline.json'…)"`, `npx lefthook uninstall`, `rm -rf .git/hooks`.
  - Two parsers in one file: `unquoted()` with a split on `&&|\|\||;|\|` (`:16-24`, used by `refusal` and `startsTestTool`), and `commands()` (`:72-104`, a proper word splitter, used only by `searchRefusal`).
  - B-14: `:30`'s `core\.hooksPath\s+[^\s&|;]` refuses any repository (re-run: blocked in a scratch repo).
  - `guard.test.ts` has none of these forms.
- **Canonical:** one parser, `commands()`, for every rule; a `sh|bash|zsh -c` body re-parsed as a command line; `--no-v…` matched as any prefix of `--no-verify` git would accept (`--no-v` and longer); `core.hooksPath` refused only when the repo is this one (no `-C`, or `-C` resolving here) and the value isn't lefthook's; `lefthook uninstall` and a write to `.git/hooks` refused.
- **Migration:** move `refusal`, `skipsHooks`, `startsTestTool` onto `commands()` → add the forms → close B-14 in the same commit.
- **Spec/ADR:** none (ADR 046, 114, 118).
- **Guard:** `guard.test.ts` cases for each form, refused and let through (another repo's hooks path).
- **Lesson:** lesson 8 (a guard built for one form); lesson 15.

#### R-164 About eleven signatures have no catch or let-through test
- **Status:** done, 2026-10-20 (D10): `scripts/arch/signatures.test.ts`, one row per signature (76: a file in its scope, a form it catches, the nearest form it lets through), held to the catalogue both ways; the 12 without a test have rows from the corpus' real forms. The detailed tests in `arch.test.ts` stay, for the further forms.
- **Reviewers:** T-15.
- **Severity:** debt.
- **Evidence** (re-run: `grep -c <id> scripts/arch/arch.test.ts` = 0): `locale-date-format`, `clock-new-date`, `raw-sql-string-search`, `order-key-generation`, `iso-date-regex`, `month-names`, `literal-property-key`, `literal-key-glyph`, `store-state-assignment`, `e2e-platform`, `e2e-app-handle`. Lesson 8's guard is "each signature's tests name what it must catch and let through".
- **Canonical:** a table in `arch.test.ts` keyed by `SIGNATURES[].id`, one catch line and one let-through line each, plus a test that every id has a row: the list derived from the catalogue (rule 4).
- **Migration:** add the table, starting with the eleven; fold the existing per-signature cases into it. Before R-167 (whose guard reads signature scopes).
- **Spec/ADR:** none.
- **Guard:** the "every id has a row" test.
- **Lesson:** lesson 8: its guard is a habit that wasn't checked.

#### R-165 Entry points still hold untested rules (R-90 closed only partly)
- **Status:** done, 2026-10-20: `scripts/test-impact/full-run.ts` holds the full run's rules (`installNeeded`, `browserNeeds`, `fullRunEnv` with `FULL_RUN_PORTS`, `mapDecision`, `fullRunReport`: escapes, WebKit only, both FLAKY rules), which `verify-commit.ts` only wires (`full-run.test.ts`); the report's arithmetic beside `fastTrends` (`tierSummary` with `ENDS`, `choiceShare`, `testCount`, `lastFullPerMachine`; the report's output unchanged, diffed); `arch/check.ts`'s rules in `baseline.ts` (`parseBaseline`, `belowBaseline`, the file names) and `allowance.ts` (`freshRaises`); `spec-check`'s mode in `spec-check/lib.ts` (`diffMode`); `review/check.ts`'s in `review/lib.ts` (`coveringHeads` covers an empty range, `remoteAheadProblem`). Guard: the reviewer (§2's "an entry point only wires").
- **Reviewers:** T-16.
- **Severity:** debt.
- **Evidence** (from the scripts audit):
  - `scripts/verify-commit.ts`: `:62-67` reinstalls only when the lock hash changed; `:80-83` decides which steps need browsers; `:86` the environment, with ports `1520` and `4667` written in place; `:100-101` discard or promote the coverage map (ADR 048's rule); `:119-123` the FLAKY rule, with a hand-built `project|id` key.
  - `scripts/test-report.ts`: `:32-35` last 5 runs against first 5, an unnamed 5; `:51-53` the per-run arithmetic (R-191); `:81-83` "the last full run per machine".
  - `scripts/arch/check.ts`: `:33` merge-conflict detection; `:53-54` which raises are new; `:99-107` "below the baseline fails unless ratcheting".
  - `scripts/spec-check.ts:33-58`: the mode choice (message file, CI, staged) and `SPEC_CHECK_BASE || 'HEAD~1'`.
  - `scripts/review/check.ts:16-30`: the fallback range and the "remote has commits" rule.
  - §2: "an entry point only wires; every rule lives in a tested module beside it".
- **Canonical:** `fullRunReport(record, runs, …)` in `scripts/test-impact/analysis.ts` (the map decision, FLAKY, escapes, as lines); the report's arithmetic beside `fastTrends`; `check.ts`'s rules in `scripts/arch/baseline.ts`; `spec-check`'s mode in `spec-check/lib.ts`; `review/check.ts`'s in `review/lib.ts`.
- **Migration:** one entry point per unit, `verify-commit.ts` first (its rules decide escapes and the map); after R-166's `testKey`.
- **Spec/ADR:** none.
- **Guard:** none can see "a rule in an entry point" mechanically; a reviewer item, or optionally a size limit on `scripts/*.ts` entry points.
- **Lesson:** lesson 15.

#### R-166 Small git and test-key helpers are written several times, and one swallows git's errors (suspicion)
- **Status:** done, 2026-10-20: `isAncestor`, `commitExists` and `treeExists` in `scripts/lib/git.ts` read git's exit status (0 yes, 1 no, anything else throws; they peel, and a commit git no longer holds is no one's ancestor), replacing the three `--is-ancestor` and three `rev-parse --verify` questions; `testKey` (nine hand-built keys), `resultsFromFile` (a step that passed without its report throws), `tracesFromFile` and `VISUAL_TEST_DIR` in `runlog.ts` and `traces.ts` (the e2e folder is `paths.ts`'s `E2E_DIR`); signatures `git-question-outside-lib` and `test-key-by-hand` (`arch.test.ts`), `git.test.ts` for the helpers. `scripts/review/store.ts`'s two `rev-parse --verify` read a sha, not a yes/no, and stay.
- **Reviewers:** T-17.
- **Severity:** debt.
- **Evidence:**
  - "Is A an ancestor of B" three times as `git(['merge-base','--is-ancestor',…],{allowFail:true}) !== null`: `scripts/verify-commit.ts:43`, `scripts/test-impact/gather.ts:88`, `scripts/deploy-web.ts:20`.
  - "Does this commit exist" twice: `scripts/spec-check.ts:35,44`, `gather.ts:80`.
  - **Suspicion:** `git()`'s `allowFail` (`scripts/lib/git.ts:26`) returns null on any failure, so exit 128 (a bad object, a broken repo) reads as "not an ancestor": a catch-to-fallback.
  - The test key `${project}|${id}` built by hand in nine places: `traces.ts:15,31`, `analysis.ts:67,82,114,121`, `verify-commit.ts:120,122`, `test-report.ts:49,50`; `traces.ts:15` makes it and `:31` reads it, so a drift silently loses traces.
  - "Read a report, or no results" four times: `verify-fast.ts:60,74`, `verify-commit.ts:89,90`; a missing report is silently `[]`; the `'tests/visual'` literal twice.
- **Canonical:** `isAncestor` and `commitExists` in `scripts/lib/git.ts` (read the exit status, throw on 128); `testKey(result)` beside `testId` in `scripts/test-impact/runlog.ts`; `resultsFromFile(path, testDir)` there too, saying when a report is missing.
- **Migration:** add the three → replace the sites.
- **Spec/ADR:** none.
- **Guard:** a signature `merge-base-outside-lib` (as `name-only-outside-lib`); unit tests for each helper.
- **Lesson:** lesson 15, and lesson 1 (R-98's sweep covered `--name-only`, not the class "a git question asked inline").

#### R-167 Path classes are still hand-written outside `scripts/lib/paths.ts` (R-99 closed only partly)
- **Status:** done, 2026-10-20: `paths.ts` exports `TEST_FILES`, `STORIES`, `E2E_SPEC_GLOB`, `E2E_HELPER_GLOB`, `E2E_CODE`, `PACKAGE_TESTS` (and `pathKind`'s e2e rows are built from them); `fixture-date-literal` reads `TEST_CODE` (so `arbitraries.ts` too), `test-name-apostrophe` `TEST_FILES`, `E2E_SPECS`/`E2E_HELPERS`, `command-context-by-hand`, `dev-hook-by-cast` and `test-storage` the exports; `gather.ts` reads specs and helpers by the globs (a support subfolder now counts); `strict-snapshots.ts` reads `STORIES`; spec-check's "a test changed" is `isSpecTest`; `eslint.arch.config.js`'s two hand lists; `isTestFile` and `isE2eSpec` are matchers of the globs, and `E2E_DIR` the folder (`runlog.ts`, `e2e-only.ts`). Guard: `paths.test.ts` checks every signature scope, every script, and the integration and sync tests.
- **Reviewers:** T-18.
- **Severity:** debt.
- **Evidence:**
  - `scripts/arch/signatures.ts:471` (`fixture-date-literal`) has a hand scope (`'**/*.test.ts','tests/**/*.ts','packages/*/src/testing.ts','apps/*/src/**/testing.ts','packages/ui/src/stories/**/*.vue'`) that misses `packages/*/src/arbitraries.ts`, which `TEST_SUPPORT` holds (`paths.ts:20`).
  - `signatures.ts:511` (`test-name-apostrophe`): another hand list.
  - `signatures.ts:28,32` (`E2E_SPECS`, `E2E_HELPERS`) restate `pathKind`'s `e2e-test` and `e2e-helper` (`paths.ts:82-83`).
  - `scripts/test-impact/gather.ts:130-134` reads `tests/e2e/support` non-recursively, while `paths.ts:83` is recursive (**suspicion**: a support subfolder's module would be a helper the chooser never maps; none exists today).
  - `scripts/test-impact/strict-snapshots.ts:49,72-75` restates `STORIES` (`paths.ts:14`).
  - `scripts/spec-check/lib.ts:186-187` (`checkDiff`) counts "a test changed" with `isTestFile`, true of `scripts/**/*.test.ts` and `tests/e2e/support/*.ts`, though §2 says a `scripts/` test's spec ID counts for nothing (`TEST_GLOBS`, `paths.ts:53`).
  - `tests/integration/fixture.test.ts:110` (R-199).
- **Canonical:** `scripts/lib/paths.ts` exports the globs (`TEST_CODE`, `E2E_SPEC_GLOB`, `E2E_HELPER_GLOB`, `STORY_GLOBS`, `TEST_GLOBS`, and a matcher); every signature scope and script builds from them.
- **Migration:** export → replace the six sites → extend `paths.test.ts`'s "configs don't write the list out" check to `signatures.ts` scopes. After R-164.
- **Spec/ADR:** none (ADR 123).
- **Guard:** that extended `paths.test.ts` check.
- **Lesson:** lessons 1 and 3: R-99's sweep searched the configs, not signature scopes or `spec-check`.

#### R-168 "What a docs/spec-only change runs" is two lists
- **Status:** done, 2026-10-20: `DOCS_CHECKS` and `SPEC_STEPS` in `scripts/test-impact/analysis.ts`, read by `choose.ts`'s docs steps and `fullRunSteps('unit')`.
- **Reviewers:** T-19.
- **Severity:** minor.
- **Evidence:** `scripts/test-impact/choose.ts:359-360` (`docsSteps`: `docs:check`, `spec:check`, `test`, `arch:spec`) and `scripts/test-impact/analysis.ts:152` (`fullRunSteps('unit')`: the same four, in another order). R-101 had to add `arch:spec` to both.
- **Canonical:** one exported `DOCS_STEPS` in `analysis.ts`.
- **Migration:** as above.
- **Spec/ADR:** none.
- **Guard:** the shared constant.
- **Lesson:** none.

#### R-169 `catch-to-fallback` sees one form, and not `scripts/`
- **Status:** done, 2026-10-20 (D8): no `catch {` signature (all 11 are reasoned tolerant parses); `catch-to-fallback` widened to `scripts/**/*.{ts,mjs}` (`arch.test.ts`); `record.ts`'s bare `new URL` catch given its reason.
- **Reviewers:** T-20.
- **Severity:** minor.
- **Evidence:** `scripts/arch/signatures.ts:389` matches `.catch(arrow)` only, scoped to `PRODUCT`. `try { … } catch { return … }` fallbacks in scripts, each with a comment and probably reasoned, unchecked: `scripts/test-impact/record.ts:25`, `:54`; `browsers.ts:37`; `coverage.ts:90`; `tier-lock.ts:36`.
- **Canonical:** the signature covers the `catch {` / `catch (e) { return` forms, in scripts too, with an `arch-exception` for each reasoned one (§7).
- **Migration:** list the forms in the corpus first (lesson 8), then widen, then mark the five.
- **Spec/ADR:** none.
- **Guard:** the widened signature's tests.
- **Lesson:** lesson 8.

#### R-170 Small duplicates and dead code in scripts
- **Status:** done, 2026-10-20: `DAY_MS` (`stats.ts`, read by `periodic.ts`); `REPO_ROOT` in `scripts/lib/paths.ts` for the nine scripts and nine tests that computed it and `signatures.ts`'s repair list (spec-check keeps the working directory as its one root: it runs on any checkout) (`guard.mjs` keeps its own: plain JavaScript, loaded by the hook without a TypeScript loader); `arg` (`scripts/lib/argv.ts`) for `spec-check.ts` and `arch/check.ts`; `readSources`/`readPaths` and `SourceFile` in `paths.ts` for `spec-check.ts` and `arch/collect.ts` (three loaders); `AREAS` held to the spec files' front matter by a test (D9: written out, so importing it reads no file; `specAreas`, one front-matter parser with spec-check); `workingTree` and `generateKeyboardDoc` no longer exported; knip reads `scripts/**/*.mjs` and the hook's entry; `[CMD-05]`'s test moved to `tests/integration/keyboard-doc.test.ts` (core imports no script). `postcss-html` stays: `stylelint.arch.config.js` loads it by name, which knip can't see (a reasoned `ignoreDependencies`).
- **Reviewers:** T-21.
- **Severity:** minor.
- **Evidence:**
  - Day constant: `scripts/arch/periodic.ts:19` repeats `86_400_000`, which `scripts/lib/stats.ts:13` holds.
  - Repo root computed four ways: `runlog.ts:61`, `record.ts:17`, `verify-fast.ts:22`, `verify-commit.ts:36`.
  - `arg()` twice: `spec-check.ts:28`, `arch/check.ts:27`.
  - Glob-and-read sources twice: `spec-check.ts:21-26`, `arch/collect.ts:129-130`.
  - `scripts/lib/spec-ids.ts:4` (`AREAS`) is a hand list of the spec files' `areas:`, with no test.
  - Unused export `workingTree` (`scripts/test-impact/gather.ts:60`), held in the baseline (`unused/exports`; knip, re-run).
  - knip's root `project` (`knip.jsonc`) is `scripts/**/*.ts` and `tests/**/*.ts`, so `guard.mjs` and `guard-hook.mjs` are never checked.
  - Layer crossing: `packages/core/src/commands/commands.test.ts:174` imports `scripts/docs-gen/keyboard`.
  - Unused dependency `postcss-html` (baseline `unused/devDependencies`; knip, re-run).
- **Canonical:** `scripts/lib/` owners (`DAY_MS`, `REPO_ROOT`, `arg`, `readSources`); `AREAS` derived from the spec's front matter; drop the export; `*.mjs` in knip's project.
- **Migration:** one sweep unit; then `arch:ratchet`.
- **Spec/ADR:** none.
- **Guard:** knip for the export (already counted); jscpd can't see one-liners, so the reviewer for the rest.
- **Lesson:** none.

### Category 5: spec, ADR and code agreement

#### R-171 ★ A drop, *Move to…* or a task created in a view can leave the task outside that view
- **Status:** done, 2026-10-20 (ADR 158): the planner knows what a child of each task inherits (`InvertContext.inheritedUnder`, `inherited-under.ts`); `applyChanges` makes a parent change first and shows a field left without an own value as the parent passes it down; the inverter plans again on the moved task; `afterRules` works from the values the move leaves (`moved`), and the move writes the yes/no values the rules settle, once (`moveTaskTx`'s `flags`, ADR 157). The writers moved to `into-view.ts`. Tests: `into-view.test.ts` (the two probes, failing before), the move property test in `rule-changes.test.ts`, filter's `invert.test.ts`. Also D1 (a clear predicted exactly) and D2 (writers read `tasks_v`).
- **Reviewers:** S-1.
- **Severity:** debt (a user-visible bug in a core promise; fix before Phase 5's daily use, whose exit is "without data loss").
- **Evidence:**
  - Spec: [DROP-01], [DROP-08] (`docs/spec/views.md:57`, `:64`): the rules make the task match. [INV-24], [INV-26] (`docs/spec/filters.md:120`, `:122`). [TREE-15] (`docs/spec/hierarchy.md:16`): a move clears the task's own inherited yes/no values.
  - Code: `applyChangesTx` moves first (`packages/core/src/views.ts:273`); the move clears own inbox, someday and inherited yes/no values (`rebasedFlags`, `packages/core/src/tasks.ts:207-209`, `:245-252`); the flags are then written only where `was[f] !== now[f]` (`views.ts:276-277`), with `was` read *before* the move (`:271`), so an own value equal to the one the rule wants is never put back. Creating a task in a view has the same flaw (`views.ts:361-387`).
  - The editor's check and `isDropTarget` both use filter's `applyChanges`, which doesn't model the clearing, so the view is offered and its rules approved.
  - Probes: `cr.probe.ts` (re-run by reviewer 5): a view `under:X & !inbox` with X in the Inbox; a task created there ends under X, inherits inbox yes, and doesn't match (`matches=false`). The sub-reviewer's drop probe: a view `under:X & inbox`, X with own inbox no, task A with own inbox yes; the drop reports `changed`, and A no longer matches.
- **Canonical:** `afterRules` (`packages/core/src/rule-changes.ts`), core's one interpreter of a change list, returns the task's own values *after the move* (applying `rebasedFlags` inside it); `applyChangesTx` and `createTaskInViewTx` diff against that. Filter's `applyChanges` gets the same rule (a parent change clears own flags that inherit), so the prediction and the write agree.
- **Migration:**
  1. A filter-level `clearsOnMove(field)` derived from `BUILTIN_FIELDS`' inheritance (filter owns the field catalogue).
  2. Use it in `applyChanges` and in `rebasedFlags`.
  3. `afterRules` computes the post-move own values.
  4. Delete the `was` snapshot (`views.ts:274`).
  One unit with R-172 (both in `afterRules`), one sweep: every path that writes a task's own values after a move or a creation.
- **Spec/ADR:** none; it restores [DROP-01]. A sentence in [INV-26]: a move made by a rule keeps the flag values the rule sets.
- **Guard:** extend the property test in `rule-changes.test.ts` to random rules that include a parent change, on views built from the catalogue, asserting `matches` after the write (must fail today).
- **Lesson:** lesson 7: the move and the flag writer each enforce their own rule; nothing checks what they do together.

#### R-172 ★ A typed multi-select option on a new subtask hides the options it inherited
- **Status:** done, 2026-10-20 (ADR 158): every new task's values go through `newTaskValues`, typed options as `add` changes over what it inherits where it ends up. Tests: `into-view.test.ts` (outside a view, in a view, quick entry; failing before).
- **Reviewers:** S-2.
- **Severity:** debt (a silent data rule).
- **Evidence:** [DATA-31] (`docs/spec/data-model.md:59`): adding an option "by any path" writes the shown options plus the new one. The add-rule path does this (`packages/core/src/rule-changes.ts:46-49`). Quick entry passes typed values through as they are (`packages/core/src/quick-entry.ts:324-334` → `operations/tasks.ts:57-58` → `tasks.ts:118`); in a view, `typedOwn` starts from `input.props` with no inherited list (`views.ts:377`). The sub-reviewer's probe (not re-run; confirmed by reading): parent [Laptop], subtask typed with [Phone], result [Phone] only.
- **Canonical:** `inheritedLists` plus the typed add, in one place: creating a task goes through `afterRules`, treating typed options as `add` changes, as rules already are.
- **Migration:** route `createTask`'s typed multi-select values through `afterRules` (or a shared `listAfter` adding to `inheritedLists`); delete the raw pass-through. With R-171.
- **Spec/ADR:** none.
- **Guard:** a `[DATA-31]` unit test for each creation path (no view, in a view, quick entry), built from the operations' coverage list.
- **Lesson:** lesson 1: R-56 unified rules but left typed values outside.

#### R-173 ★ Import drops a table it doesn't know, silently
- **Status:** done, 2026-10-20: `exportFile` refuses a `tables` key not in `SYNCED_TABLES` with [EXP-08]'s newer-version words naming them (`unknownTables`, beside the column message in `export.ts`), and a table that isn't a list of rows as no export. Tests: `export.test.ts` (failed before: the import resolved). Swept: every reader of a file's tables goes through `exportFile`; a row listed twice is [EXP-09]'s (ADR 157's review).
- **Reviewers:** S-3.
- **Severity:** debt (the export is the backup).
- **Evidence:** [EXP-08] (`docs/spec/data-model.md:162`): "Nothing is dropped silently." `exportFile` checks only the format, the version and that `tables` is an object (`packages/core/src/operations/import.ts:41-50`); `importProblems` and the writes walk only `SYNCED_TABLES` (`import.ts:89`, `:96`); `checkMutation` sees columns, not tables (`packages/storage/src/schema.ts:110`). The sub-reviewer's probe (not re-run; confirmed by reading): an extra `tables.task_link` imported with "Imported 1 task and 7 views".
- **Canonical:** `exportFile` refuses any key of `tables` not in `SYNCED_TABLES`, with [EXP-08]'s message naming the tables.
- **Migration:** a one-line check in `exportFile`, its words in `problems.ts`.
- **Spec/ADR:** [EXP-08] gains "or a table" beside "a column".
- **Guard:** a test that adds a table to a real export and expects the refusal.
- **Lesson:** lesson 6 (a check written for one form: columns, not tables).

#### R-174 ★ `task.setTags { tags }` writes a whole list, the read-modify-write §4 rule 2 forbids
- **Status:** done, 2026-10-20: `task.setTags` takes `{ toggle }` or `{ add }` only, `changeTags` a `ListChange`; `ListChange` is a delta or a toggle, never both (`never` members), with a type test of both refusals; `updateTask`'s `tags: null` removes the tags the task has here (ADR 129). Tests that set whole lists now add or toggle. With review notes F1–F3 of `91f175e`: the exclusive union, `rule-changes.ts`'s `listAfter` renamed `listAfterRule`, one `ListDelta`. Swept: no other whole-list write of tags or options (a multi-select's `value` through `updateTask` is refused, `listDelta`).
- **Reviewers:** S-21.
- **Severity:** debt (Phase 6's agent is the caller it invites).
- **Evidence:** `CommandArgs['task.setTags']` includes `{ tags: readonly string[] }` (`packages/core/src/commands/args.ts:47`), mapped to `changeTags`' `set` (`packages/core/src/commands/defaults.ts:252-253`; `operations/tasks.ts:172-190`). No product caller uses it: the pickers send `toggle` and `add` (`apps/app/src/state/pickers.ts:248-249`); only tests do (`commands.test.ts:766`, `inbox.test.ts:121`, `:126`). The agent's path already refuses whole lists (`listDelta`, `operations/tasks.ts:224-231`).
- **Canonical:** delete the `set` form from the args type and from `changeTags`; a test that needs a whole list writes it through `writtenElsewhere` or through toggles.
- **Migration:** as above. Touches `changeTags` and `ListChange`, as R-126 does: do them together (R-126 keeps `u.tags === null` as `{ set: [] }`; decide its form in the same unit).
- **Spec/ADR:** none ([CMD-25], [CMD-34] describe toggle and add only).
- **Guard:** the args type: once `set` is gone, no caller compiles with it.
- **Lesson:** lesson 2 (a contract changed in one layer: the agent's went to deltas, the command's kept the whole list).

#### R-175 [CMD-08] and [CMD-11] say "as the list draws them"; the code uses stored order
- **Status:** done, 2026-10-21: ADR 166 (Q79): a command's target pins the list's rows as drawn; `movingBlock`, `moveTasks`, `dropTasks`, `indentTasks` and `outdentTasks` order the block by them, and indent goes under `drawnNeighbour` (`packages/core/src/drawn.ts`); with no list (the agent), stored order. Tests: `drawn.test.ts`, `tasks.test.ts` (the drawn order), `commands.test.ts` (Tab in the Inbox); D23.
- **Reviewers:** S-4.
- **Severity:** minor.
- **Evidence:** spec `docs/spec/commands.md:66`, `:72`; [TREE-06] at `docs/spec/hierarchy.md:21`. `movingBlock` orders by `order_key` (`packages/core/src/ordering.ts:154-173`), though its doc comment says "as the list draws them"; `indentTasks` takes the previous sibling by `order_key` (`packages/core/src/operations/tasks.ts:305-312`); the commands pass no sort (`packages/core/src/commands/defaults.ts:155`, `:222`, `:345`). In a field-sorted view (Inbox by created date, Upcoming, Logbook), Tab can indent under a task drawn below.
- **Canonical:** decide (Q79): the spec says "stored sibling order", or the operations take the drawn order from the view's `sortingOf`.
- **Migration:** after Q79.
- **Spec/ADR:** a spec edit either way.
- **Guard:** a `[CMD-08]` test on a field-sorted view.
- **Lesson:** none.

#### R-176 *Reset view to default* is offered for a built-in this version doesn't know
- **Status:** done, 2026-10-21: `builtinSeedOf` (`views.ts`) is the one question; `view.reset`'s `when` asks it, and `resetView` refuses an unknown built-in as "made by a newer version" ([VIEW-02]). Test: `commands.test.ts` (R-176).
- **Reviewers:** S-5.
- **Severity:** minor.
- **Evidence:** [VIEW-02] (`docs/spec/views.md:13`). The command's `when` is `is_builtin` (`packages/core/src/commands/views.ts:37`); the operation throws "Only built-in views can be reset" for an unknown seed (`packages/core/src/operations/views.ts:116-117`), the wrong words for a view from a newer version.
- **Canonical:** the `when` asks core whether a seed is known (`builtinViewId` or the seed table), so the refusal can't be reached from the UI; the refusal says "made by a newer version".
- **Migration:** as above.
- **Spec/ADR:** none.
- **Guard:** a command test with an unknown built-in.
- **Lesson:** none.

#### R-177 Write checks in core with no spec rule; one checked only in the command
- **Status:** done, 2026-10-21: spec lines [PROP-26] (an option tasks hold), [DATA-11] (a property's name and option labels, a second key), [VIEW-19] (a view's name), [DATA-44] (sidebar groups), [CMD-08] (outdent's refusal); [CMD-09]'s manual sort is `moveAmongSiblings`' own refusal (`manualSort`, as `dropTasks` takes it). Guard: `packages/core/src/operations/refusals.test.ts` derives every refusal text and write check of `operations/` and needs a spec ID for each (or a reason it is none), and a test file naming the ID that expects the text; it found seven refusals no test expected in full, now tested (D22).
- **Reviewers:** S-6.
- **Severity:** minor (the last item matters for Phase 6).
- **Evidence:**
  - Removing an option still set on tasks is refused (`packages/core/src/operations/properties.ts:155-159`); no spec line covers it ([DATA-12] covers removal only on another device).
  - "A view needs a name." (`operations/views.ts:23`), "A group needs a name." (`:28`), a property's name and option labels (`operations/properties.ts:40`, `:45`) appear only inside [EXP-09]'s list; sidebar groups have no spec IDs (`docs/spec/data-model.md:135-137`).
  - Outdent refuses a mixed selection including a top-level task (`operations/tasks.ts:323`); [CMD-08] describes that refusal only for indent.
  - `moveAmongSiblings` (`operations/tasks.ts:113`) checks neither manual sort nor one task; only the command's `when` does (`defaults.ts:172`, [CMD-09]): lesson 7's shape, waiting for the agent.
- **Canonical:** every `…Problem` and every refusal has a spec line; the [CMD-09] preconditions move into the operation (architecture §1: "every domain rule and every write check lives here").
- **Migration:** spec lines, then the [CMD-09] move.
- **Spec/ADR:** IDs for the four rules; sidebar groups get IDs.
- **Guard:** a test built from the catalogue of exported `…Problem` functions and `CoreError` texts in `operations/`, each named by a spec-ID test (cheap: `stored-readers.test.ts` already lists the checks).
- **Lesson:** lesson 7 (the [CMD-09] item).

#### R-178 *Move to…* lists only open tasks, including the selection's own subtasks
- **Status:** done, 2026-10-21: `moveToTargets` leaves out the selection's branches (`descendantIds`), [CMD-11] says "the open tasks outside the selection's branches". Test: the [CMD-11] test with a selected task's subtask.
- **Reviewers:** S-7.
- **Severity:** minor.
- **Evidence:** [CMD-11] (`docs/spec/commands.md:72`) says it "lists tasks". `defaults.ts:50-52` filters `status = open` and excludes only the selected ids; their descendants are listed, and picking one fails [TREE-03] (`packages/core/src/tasks.ts:203-204`).
- **Canonical:** core's `destinationsOf` (or a sibling) excludes the selection's subtrees (`walkDown`); the spec says "open tasks outside the selection's branches".
- **Migration:** as above.
- **Spec/ADR:** the [CMD-11] wording.
- **Guard:** a `[CMD-11]` test that picks a descendant.
- **Lesson:** none.

#### R-179 Spec text that disagrees with the code or with itself
- **Status:** done, 2026-10-21: Upcoming's row says "do ↑" (Anytime's and Someday's "manual"); the home time zone sentences say phase 6; `data-model.md` names `isDeleted`, `updatedAt` and every table's `creation_undone`, held to `SCHEMA` by `tests/integration/data-model-tables.test.ts`; [TREE-01] (Q80): up to 256 tasks above a task, a deeper move, indent, new subtask or import refused (`depthProblem`, `tooDeep`, `tree.ts`), D21. Tests: `tree.test.ts`, `import-checks.test.ts` ([TREE-01]).
- **Reviewers:** S-8.
- **Severity:** minor.
- **Evidence:**
  - Upcoming's row (`docs/spec/views.md:27`) omits its sort by do date, ascending (`packages/core/src/views.ts:97`, `:108`), though [VIEW-08] says the seed matches the table.
  - [TREE-01] says depth is unlimited (`docs/spec/hierarchy.md:12`); [TREE-08] (`:28`) and `MAX_DEPTH = 256` (`packages/core/src/tree.ts:11`) cap it (Q80).
  - [DATA-03], [DROP-02], [FILT-09] (`data-model.md:14`, `views.md:58`, `filters.md:92`) describe the home time zone as current; it is Phase 6's ([DATA-42]), and `home_time_zone` is in no code.
  - `data-model.md:4`, `:38`, `:50`, `:63`, `:74`, `:89`, `:104` name `is_deleted` and `updated_at`; the columns are `isDeleted`, `updatedAt` (`packages/storage/src/schema.ts:10`, `:132-134`). The table listings omit `creation_undone` (`schema.ts:43-99`).
- **Canonical:** the spec says what the code does; the home-time-zone sentences carry `(phase 6)`.
- **Migration:** one spec edit (Q80 for [TREE-01]).
- **Spec/ADR:** the edits.
- **Guard:** a test comparing `data-model.md`'s column tables with `SCHEMA` (both catalogues), like the projection test.
- **Lesson:** none.

#### R-180 A rule's completion has two owners of the "open subtasks?" question
- **Status:** done, 2026-10-21: Q81 (a): `completionQuestion` (`tasks.ts`) is the one question, asked by `completeTasks` and by the drop's `completionChoice`; ADR 131 decision 1's text says so. Test: `tasks.test.ts` (`completionQuestion`), and the [TREE-11] drop and complete tests.
- **Reviewers:** S-9.
- **Severity:** minor.
- **Evidence:** ADR 131 decision 1 (`docs/adr/131-a-drop-that-completes-asks.md:13`) says a rule's done and open go through `completeTasks` and `reopenTasks`; the drop calls `completeTaskTx` and `reopenTaskTx` (`packages/core/src/views.ts:291-293`). The question is computed twice: in `completeTasks` (`packages/core/src/operations/tasks.ts:74-77`) and in `completionChoice` (`views.ts:340-350`); both call `openSubtasksBelow`, so they agree today.
- **Canonical:** one `completionQuestion(ctx, openIds, selected)` in core, used by both; or correct the ADR's text to name the Tx writers and the shared helper (Q81).
- **Migration:** after Q81.
- **Spec/ADR:** ADR 131's text, if that is the answer.
- **Guard:** the shared helper.
- **Lesson:** lesson 3: R-95 is closed, but its fix left two copies of the question.

#### R-181 The sync pause outlives the relay: Remove sync's write order, and joining an account used before
- **Status:** done, 2026-10-20 (Q82 a; ADR 160 decisions 3–4; [UI-23]): the relay and the pause are one local value, `sync`: `{ relay, paused } | null`, read by `readSync` (`relay.ts`); *Start* and *Join* write it unpaused (`setRelay`), the pause writes it with its relay (`setSyncPaused`), *Remove* writes `null` in one write. The old `relay` and `syncPaused` keys are read only while `sync` was never written. Tests: `relay.test.ts` (one value; removing forgets both; the old keys, then never again; the reader's property test), `storage.test.ts` (a joined account paused here before opens unpaused through the relay given), `sync.test.ts`.
- **Reviewers:** S-10.
- **Severity:** minor (**suspicion**; no test covers either case).
- **Evidence:**
  - `removeSync` clears the pause before the relay (`apps/app/src/state/sync.ts:162-163`), its comment saying "first: a relay kept without a pause is a device that syncs, as it was", which holds only for a device that wasn't paused. If the app dies between the two writes, it reopens unpaused with the relay and connects (`apps/app/src/storage.ts:22`), against [UI-79] and ADR 145 ("a pause lasts until resumed"). The order was chosen because *Start syncing* doesn't clear a leftover pause.
  - `joinAccount` carries only `DEVICE_STATE_KEYS` and sets the relay (`storage.ts:55-59`; `packages/core/src/device.ts:16`); an account this device used before (its database stays, B-21) reopens with its old pause.
- **Canonical:** the relay and the pause are one local value, `{ relay, paused } | null`, read by one reader in `packages/core/src/relay.ts`; no order of two writes exists; *Start*/*Join* write it whole. (R-212's `connectionFor(relay, paused)` reads it.)
- **Migration:** after Q82; within R-142's catalogue.
- **Spec/ADR:** [UI-23] and [UI-78] say a join or start begins unpaused.
- **Guard:** the type (one key); a store test for join after a pause.
- **Lesson:** none.

#### R-182 *Syncing* and *Synced* differ by colour alone
- **Status:** done, 2026-10-21: Q83: *Syncing* is a ring with a dot in it (`SYNC_DOT_SHAPE`, `packages/ui/src/logic/sync-dot.ts`; `SyncDot.vue`); [UI-76] and ADR 143 decision 1 say so. Tests: `sync-dot.test.ts` (the states shown without words have distinct shapes); the sidebar story's snapshots of each state.
- **Reviewers:** S-11.
- **Severity:** minor.
- **Evidence:** ADR 143 (`docs/adr/143-how-the-sync-status-shows.md:15`) and [UI-76] (`docs/spec/ui.md:104`): colour is never the only cue. `packages/ui/src/components/SyncDot.vue:27-33` draws both as filled dots; neither has short words (`packages/core/src/sync-status.ts:52-54`); the words exist only as the tooltip and the accessible name.
- **Canonical:** a shape difference (a hollow or animated ring for *Syncing*), or the spec says "beside the tooltip and accessible name": the owner's call (Q83).
- **Migration:** after Q83.
- **Spec/ADR:** [UI-76], if the second.
- **Guard:** none given (the shape is Q83's).
- **Lesson:** none.

#### R-183 A build's default relay is specified and not built
- **Status:** done, 2026-10-21: [SYNC-19] and [UI-23] say no build names a default yet (typed or pasted); ADR 137 decision 2 and ADR 139 point to decision 12 and B-38, which keeps the capability.
- **Reviewers:** S-12.
- **Severity:** minor.
- **Evidence:** [SYNC-19] (`docs/spec/sync-security.md:23`), [UI-23] (`docs/spec/ui.md:93`), ADR 137 decision 2 (`:24`) and ADR 139 (`:17`) say "A build may name a default, offered when sync is turned on". No code does it: the dialog's field starts empty (`packages/ui/src/components/SyncDialog.vue:39`). ADR 137 decision 12 says the release build has none until a hosted relay exists; B-13 covers only the subscription.
- **Canonical:** the spec says so ("none yet; B-13"), or the capability is built. Promising an option no code has invites a later session to invent its config (lesson 14).
- **Migration:** a spec edit; a B-13 line (R-185).
- **Spec/ADR:** the edit.
- **Guard:** none given; a reviewer item.
- **Lesson:** lesson 14.

#### R-184 [SYNC-22] promises revalidation of the page and the manifest; only `sw.js` gets it
- **Status:** done, 2026-10-21: `REVALIDATED_PATHS` (`scripts/lib/csp.ts`: `/`, `/index.html`, `MANIFEST_PATH`, `SERVICE_WORKER_PATH`) each get `no-cache` in `_headers`; the build names the manifest by `MANIFEST_PATH`; ADR 147 and `infra/web/README.md` corrected. Test: `web-headers.test.ts`, built from the list.
- **Reviewers:** S-13.
- **Severity:** minor (a rule enforced for one path).
- **Evidence:** [SYNC-22] (`docs/spec/sync-security.md:50`): "the page, the manifest and the service worker are checked again on every load". `headersFile` sets `no-cache` only for `/sw.js` (`scripts/lib/csp.ts:55-57`); its comment records a zone's browser-cache setting once gave `sw.js` 4 hours, and the same setting can apply to `index.html` and `manifest.webmanifest`. The test pins only `sw.js` (`tests/integration/web-headers.test.ts:33`). ADR 147 (`docs/adr/147-the-web-app-on-cloudflare-pages.md:20`) still says the worker gets Pages' default; `infra/web/README.md:14` says `workbox-*.js` is revalidated too.
- **Canonical:** `headersFile` names the paths the spec names (`/`, `/index.html`, `/manifest.webmanifest`, `/sw.js`) from one list; the ADR and the README corrected.
- **Migration:** as above.
- **Spec/ADR:** ADR 147's text.
- **Guard:** the existing test, built from that list.
- **Lesson:** none.

#### R-185 Deferred decisions outside the backlog
- **Status:** done, 2026-10-21: B-37 (ADR 142 decision 2, asking Evolu for close codes) and B-38 (a build's default relay, R-183's spec edit to come).
- **Reviewers:** S-14.
- **Severity:** minor (process; lesson 13).
- **Evidence:** ADR 142 decision 2 (ask Evolu to keep close codes, `docs/adr/142-a-refused-relay-reads-as-unreachable.md:16`) is only in `docs/progress.md:26`. The default relay (R-183) is in no entry.
- **Canonical:** a backlog entry each (CLAUDE.md rule 10).
- **Migration:** a two-line backlog edit; can go with R-186.
- **Spec/ADR:** none.
- **Guard:** reviewer item; `deferralProblem` only sees `review-deferred:` lines.
- **Lesson:** lesson 13.

#### R-186 ★ Docs, ADR text and comments that no longer describe the code
- **Status:** done, 2026-10-21. `architecture.md` (Q84): `docs:check` holds each §1 entry point to a file its row names (`scripts/docs-check/owners.ts`, ADR 133 decision 5), which found 17 more names in rows that didn't name their file (`TOAST_MS`, `inTx`, `formatKeys`, `StorageWriteError`, `testDir`, …): each row now names it; `inTx` moved beside `Tx` (`tx.ts`, 60 importers); §4 rule 7 says the suffix comes from the row's id; the phrase row and `phrase-store` name `joinAccount`; the sync row names `sync-status.ts` and storage's `readSyncStatus`; `StoredGroupBy` is `unknown`, read by `groupingOf` and `storedGroupField` (`grouping.test.ts`). The rest: the agent is Phase 6's in ADR 128, ADR 035, `agent-api.md` ([AGENT-09]), `phases.md`, `ci.yml` and five code comments; `run_view` on Today's id; `sql_where`; ADRs 137 and 147 name `csp.ts`, 147 [SYNC-22] for the headers and says how Workbox is held (the lockfile, not a pin), 141 and 146 how the QR code is drawn; [SYNC-04] reads "no relay set, or sync paused" (its tests' names follow; the pause test asserts no connection); `phases.md`'s layout, `prompt.md`'s cruiser config, `product.md`'s web line, `ui.md`'s screens and [UI-77]'s Relay note; OQ-19 split into what ADRs 139, 148 and Q97 settled and what stays open. `progress.md` is rewritten at the session's end.
- **Reviewers:** C-13, S-15, S-16, S-17, S-18, U-11 (its `TOAST_MS` row).
- **Severity:** minor (all).
- **Evidence:**
  - **`docs/architecture.md`:**
    - §4 rule 7 (`:170`): "new keys from `keyBetween`, which adds jitter". The suffix is derived from the row's id (FNV-1a, `packages/core/src/ordering.ts:27-37`, `:44-52`), deterministic, which is what lets a repair write the same key on every device (C-13).
    - §1's sort/grouping row (`:68`): "(stored shapes are `unknown`)". `StoredSort` is `unknown` (`packages/core/src/sorting.ts:13`); `StoredGroupBy` is a shaped type (`packages/core/src/grouping.ts:7`) that `decodeView` fills with any JSON (`views.ts:208`); `groupingOf` tolerates any value by optional chaining, but the type says otherwise (C-13).
    - "Transactions and undo" (`:44`) names `packages/core/src/tx.ts` for `inTx`, which is in `packages/core/src/tasks.ts:353` (S-17).
    - "This device's recovery phrase" (`:53`) and signature `phrase-store` (`scripts/arch/signatures.ts:384`) say the phrase is read and kept only by `openStorage`; `joinAccount` keeps it too (`apps/app/src/storage.ts:64`) (S-17).
    - "Sync on this device" (`:54`) omits `apps/app/src/state/sync-status.ts` and storage's `readSyncStatus` (S-17).
    - "State on one device only" (`:49`): R-142.
    - `:75` gives `TOAST_MS` as an entry point of `toast.ts`; it is in `timing.ts:42` (U-11).
    - S-17's script found every other row's names in its files, and every guard named in §1 exists (`test-helpers-only-in-tests` is in `.dependency-cruiser.arch.mjs:35`).
  - **The agent still "Phase 4's" in ten places** (ADR 136 moved it to Phase 6, `docs/adr/136-phones-before-the-agent.md:18`, `:21`): `docs/adr/128-the-home-time-zone.md:3`; `docs/adr/035-times-of-day-and-timezones.md:3`; `docs/spec/agent-api.md:8`, `:47` ([AGENT-09] "Phase 4 exit check"); `docs/phases.md:90`; `.github/workflows/ci.yml:44`; comments at `packages/core/src/operations/tasks.ts:2`, `packages/core/src/app-info.ts:11`, `:15`, `packages/core/src/tx.ts:58`, `packages/storage/src/evolu/adapter.ts:2`, `packages/storage/src/evolu/node.ts:1` (S-15).
  - **Other stale ADR and spec text** (S-15):
    - `run_view("Today")` by name (`docs/spec/agent-api.md:47`, `docs/phases.md:69`, ADR 136 `:18`) against ADR 129's `run_view(view_id, …)` (`:16`; `agent-api.md:22`).
    - `read_only_sql` still named at `docs/open-questions.md:76`; ADR 129 decision 6 renamed it `sql_where`.
    - ADRs 137 (`:41`, `:44`) and 147 (`:17`, `:30`) put the policy in `scripts/lib/tauri-config.ts`; it is `scripts/lib/csp.ts:15`, `:34`.
    - ADR 147 `:33` cites [SYNC-14] for the headers, which are [SYNC-22].
    - ADRs 141 (`:14`) and 146 (`:22`) say uqr's SVG string is shown as markup; `packages/ui/src/logic/qr.ts:1-3`, `:18-21` draws its own path from `encode`.
    - ADR 147 `:22`, `:43` say Workbox is "pinned exactly"; `workbox-build` comes only through vite-plugin-pwa's `^7.4.1` peer range (`apps/app/package.json:25-26`); only the lockfile holds it.
  - **[SYNC-04]** (S-16): `docs/spec/sync-security.md:17` ("With sync disabled by config…") and `:8` ("Until Phase 4 the macOS app runs local-only: sync is disabled by config") describe the model ADR 137 removed. The code cites [SYNC-04] for "no relay set" (`apps/app/src/storage.ts:22`; `packages/storage/src/evolu/open.ts:27`); tests are worded "with sync disabled" (`tests/integration/evolu-adapter.test.ts:55`, `tests/e2e/layout.spec.ts:149`).
  - **Planning docs** (S-18):
    - `docs/progress.md:24` still lists the chaos test, the race tests and "B-24's budget beside it" as Phase 4's to-do. Commits `a8838d18` and `0c71825e` (today) did the first two; ADR 156 decision 5 moved the budget to Phase 5.
    - `docs/phases.md:9-27`'s layout names `tests/fixtures/` (none; the fixtures are `packages/core/src/seed/`), omits `infra/web/` and `tests/sync|chaos|integration`, and says the cruiser config is `.dependency-cruiser.cjs` while `docs/reviews/prompt.md` says `.js`.
    - `docs/product.md:20` says "Windows, Android and web come later or never" with the web app live. `docs/spec/ui.md:74` lists an "Onboarding" screen ADR 139 dropped. [UI-77] (`ui.md:105`) leaves out the Relay row's note "This device syncs through it. Each device keeps its own relay." (`packages/ui/src/components/SettingsScreen.vue:244`).
    - OQ-19 (`docs/open-questions.md:156-163`) is "open (decide in Phase 4, before onboarding)"; ADR 148 settled persistence, but the 7-day rule and the install hint are undecided (R-211).
- **Canonical:** one docs unit, so Phase 5 starts from docs that describe the code:
  - each line corrected; [SYNC-04] reads "With no relay set ([SYNC-19]), or sync paused ([UI-78]), …" and the intro's history goes; the tests' wording follows;
  - `architecture.md` says "a suffix from the row's id"; move `inTx` beside `Tx` or correct the row; name `joinAccount` in the phrase row and in `phrase-store`; add the sync rows' files;
  - `StoredGroupBy = unknown`, `groupingOf` reading it as `sortingOf` reads a sort (the type checker names the readers: `renameKeyInViews`, `operations/properties.ts:120`, reads `v.group_by?.by`);
  - pin `workbox-build` in `apps/app/package.json`, or correct ADR 147;
  - OQ-19 split into what ADR 148 settled and what Phase 5 must decide.
- **Migration:** one unit (the `StoredGroupBy` type change may be its own commit); R-185's backlog lines can go with it; R-142's §1 row lands with R-142.
- **Spec/ADR:** the edits above (no behaviour change).
- **Guard:** the `StoredGroupBy` type. `docs:check`'s path rule catches a missing file, but `tauri-config.ts` exists, so it can't. A §1 check in `docs:check` (each row's entry points exist in the files it names; the reviewer's run found four mismatches) needs the owner's yes (rule 11; Q84); without it, a reviewer item.
- **Lesson:** none.

#### R-187 [CMD-02] is manual although it can be checked; two IDs only end to end
- **Status:** done, 2026-10-21: [CMD-02] is tested, not manual: the dependency rule `ui-and-app-change-data-by-command` (`.dependency-cruiser.cjs`) and `tests/integration/import-rules.test.ts` (it runs the cruiser on probes, and holds core's index to passing on only `…Problem` checks from `operations/`); [CMD-06] has a registry test (`packages/core/src/commands/keyboard-reach.test.ts`); [PROP-04] is named by `builtinPropertyRows`' test (`packages/ui/src/logic/fields.test.ts`).
- **Reviewers:** S-20.
- **Severity:** minor.
- **Evidence:** [CMD-02] (`docs/spec/commands.md:15`) says the UI changes data only through commands, "enforced by lint/dependency rules", and is marked manual; no dependency-cruiser rule forbids `apps/app` or `packages/ui` importing `operations/` or calling `.mutate(` (`.dependency-cruiser.cjs`; `core-write-in-ui` covers only `inTx` and `…Tx` names, §3). [CMD-06] is tested only in `tests/e2e/keyboard.spec.ts`, [PROP-04] only in `tests/e2e/settings.spec.ts`, against §2's "every spec rule has a unit test at the layer that owns it". Of the 219 IDs in the six spec files these are the only two.
- **Canonical:** a cruiser rule forbidding `@cinnabar/core`'s `operations/` from ui and the app, with [CMD-02] tested in `tests/integration/` by running it; a registry unit test for [CMD-06] (every command has a key or the palette); a core test for [PROP-04]'s list from `BUILTIN_FIELDS`.
- **Migration:** as above; [CMD-02] loses "manual".
- **Spec/ADR:** [CMD-02]'s marker.
- **Guard:** the cruiser rule.
- **Lesson:** none.

**Infra against its ADRs.** `infra/relay` matches ADR 135 decisions 1–6 and ADR 153 (the unit's sandbox, `IPAddressAllow=localhost`, the 0700 state directory, root-only settings and tunnel credentials through `LoadCredential`; `upgradeCheck` and `relayGate` sharing `admits`, `infra/relay/settings.ts:42-62`; complete refusals and `/version`, `refusals.ts:36-58`; the relay's `@evolu/common` held to the app's by `tests/integration/relay-settings.test.ts:41-53`). `deploy:web` refuses another branch, a dirty tree or an unpushed HEAD (`scripts/lib/deploy-web.ts:22-28`), as [SYNC-14] says.

#### R-188 Node is pinned in five places, and two already differ
- **Status:** done, 2026-10-21: `tests/integration/node-version.test.ts` holds `.node-version`, both `engines` ranges and `stage.sh`'s `NODE_VERSION` to `.nvmrc`; the relay's range is now `>=24.21.0`. `stage.sh` keeps its own pin beside its hashes: it runs from a folder copied to the server without the repo (D24).
- **Reviewers:** S-22.
- **Severity:** minor.
- **Evidence:** `.nvmrc` 24.21.0, `.node-version` 24.21.0, `package.json:8` `>=24.21.0 <25`, `infra/relay/stage.sh:9` 24.21.0; `infra/relay/package.json` engines `>=24.20.0`. No test holds them together.
- **Canonical:** `.nvmrc` is the source; `stage.sh` reads its version from it (the hashes stay beside it); a test checks the `engines` ranges and `.node-version` against it.
- **Migration:** as above.
- **Spec/ADR:** none.
- **Guard:** that test.
- **Lesson:** none.

#### R-189 The owner's setup is in code and in a plan doc, against the open-source fixed point
- **Status:** done, 2026-10-21: Q85: the dev server's allowed hosts are `CINNABAR_DEV_HOSTS` (`scripts/lib/dev-hosts.ts`), none by default; the owner's `.ts.net` is in `docs/progress.md`; `phases.md` says `app.<domain>`.
- **Reviewers:** A-19, S-23.
- **Severity:** minor (both).
- **Evidence:** `apps/app/vite.config.ts:55-60`: `allowedHosts: ['.ts.net']`, with a comment about "the VPS" serving "the owner's iPad over Tailscale". `docs/phases.md:58` names `app.cinnabar.app`. CLAUDE.md allows the owner's names only in `progress.md`, `process.md` and the ADRs' context. Otherwise clean: no owner id, address or machine in `infra/`, code or specs (`git grep` for the domain, owner id, VPS address and tailnet).
- **Canonical:** the dev server's allowed hosts from an environment variable (`CINNABAR_DEV_HOSTS`), empty by default, the owner's value documented in `docs/process.md` (Q85); `phases.md` says `app.<domain>`.
- **Migration:** one line, the doc lines.
- **Spec/ADR:** none.
- **Guard:** a reviewer item.
- **Lesson:** none.

#### R-190 (suspicion) `deploy:web`'s "build" protocol is whatever `@evolu/common` resolves from `infra/relay/`
- **Status:** done, 2026-10-21: real since the root's `postinstall` installs `infra/relay`. `evoluVersion` takes the protocol; the relay passes its own, the deploy the app's (`appProtocol`, resolved from `packages/storage`, `scripts/lib/deploy-web.ts`). Test: `deploy-web.test.ts`.
- **Reviewers:** S-24.
- **Severity:** minor (**suspicion**).
- **Evidence:** `scripts/deploy-web.ts:36` calls `evoluVersion` (`infra/relay/version.ts:3`), whose `protocolVersion` import resolves from `infra/relay/`; it reports the app's protocol only while `infra/relay/node_modules` doesn't exist, true today. The relay's README says to run `npm install --package-lock-only` there, not `npm ci`; `stage.sh` installs into `app/`. A checkout that once ran `npm ci` in `infra/relay` would compare the relay with itself.
- **Canonical:** the deploy reads the app's protocol from `packages/storage`'s resolution (`createRequire` from `packages/storage/package.json`); `version.ts` takes `protocolVersion` as an argument.
- **Migration:** as above.
- **Spec/ADR:** none.
- **Guard:** none given.
- **Lesson:** none.

### Category 6: tests as a mirror of the architecture

#### R-191 ★ The full run's growth can't be explained from its own record, and `test:report`'s "per run" figure is not per test
- **Status:** done, 2026-10-20: `verify-commit.ts` times each step and records `steps: { name, seconds }[]` on the run (`RunRecord.steps`, optional: older runs have none); `analysis.ts` has `e2eCost` (each test's own time: count, sum, median; never-started and skipped left out) and `stepTrends` (each step's median, first five timed runs against the last five); `test:report` prints both in place of the wall-time-over-results figure. First reading: 537 tests, 22.4 min summed, median 2.3 s, against 332, 9.9 min, 1.7 s at the period's start. Tests: `analysis.test.ts`. ADR 045 is superseded by ADR 134, which has no budget either: no ADR line.
- **Reviewers:** T-1.
- **Severity:** debt (the owner's question this review was asked couldn't be answered from the tooling).
- **Evidence (measured):**
  - Full runs on the Mac, from `runs.jsonl` (1,171 runs): 10-01 `5e95494` 3.9 min, 332 e2e results; 10-19 `4a56da2` 12.4 min, 538 results (dev server); 10-20 `a8838d1` 9.1 min, 546 results (built app).
  - From the logs (`~/cinnabar-verify/verify-*.log`):

    | step | 10-01 | HEAD |
    |---|---|---|
    | e2e | 2.6 min | 4.9 min (8.3 min on 10-19, dev server) |
    | unit tests | 3.3 s | 8.3 s (347 → 1,735 tests) |
    | `test:evolu` (with the chaos test) | absent | 41 s |
    | `test:perf` | absent | 4 s |
    | `arch:check` | absent | not timed |
    | the app's build | absent | not timed |
    | visual | 49 s | 21 s, plus the Histoire build |

  - E2E summed per-test time 596 s → 1,118 s: the 316 runs matched by title 566 → 660 s (×1.17); the 230 new runs (115 tests × 2 browsers) 458 s, 339 s of it in spec files added this month (settings 48 s, queue 34, view-editor 33, sync-status 29, screen-keys 24, …). On 10-19's dev-server run the matched tests were ×1.93 slower, which `E2E_BUILT` (c7730869) removed: the "10.1 min" peak was the dev server.
  - Duplicated or misplaced e2e tests are about 5–8% of e2e time (R-192), fixed real-time waits about 7% (R-193). The rest of the growth is new steps.
  - Why the tooling can't answer: `RunRecord` (`scripts/test-impact/runlog.ts:18-41`) has `seconds` for the whole run, no step times; `verify-commit.ts:87` spawns each step without timing it. `test-report.ts:51-53` prints `seconds / results.length` as "s per run": the whole run's wall time, every step included, over the e2e result count. It mixes "more tests", "slower tests" and "new steps", and says 1.00 s against a real mean of 2.05 s per e2e test.
- **Canonical:** `verify-commit.ts`'s step loop records `{ step, seconds }` per step (an optional field, like `budget`); the report gives per-step trends and an e2e figure from `results[].duration` (summed and median). No new gate: it fixes a figure that misleads (rule 11's measured failure is this review's question).
- **Migration:**
  1. `steps?: { name: string; seconds: number }[]` on `RunRecord`, set by the loop.
  2. The per-test arithmetic into `analysis.ts` as `e2eCost(run)`, with a test.
  3. The report prints per-step medians, first five against last five.
- **Spec/ADR:** none; a line in ADR 045 ("no total budget", still holds).
- **Guard:** `analysis.test.ts` for `e2eCost`; `runlog.test.ts` for a record with steps.
- **Lesson:** lesson 15.
- **Why ★:** reviewer 4: needed before acting on R-192–R-194, so their savings can be measured.

#### R-192 E2E tests that list cases unit tests already cover, and flows tested twice
- **Status:** done, 2026-10-20 (Q88 option 1): `list-cursor.spec.ts` deleted, the three checks the owner asked for (2026-10-01 Q15, Q16) each one assertion in its screen's spec: ↓ selects the next property, with the focus (`settings.spec.ts`), deleting a tag selects the next (`tags.spec.ts`), after deleting a view the panel and the list agree (`settings-views.spec.ts`); the Trash's restore was already in `trash.spec.ts`, Esc then ⇧↓ in `selection.test.ts`; the tag picker's prefix and refused-word tests folded into one; `screen-keys.spec.ts`'s ⌘⏎ test dropped (`view-editor.spec.ts:10` is it, and more); cut to their unit tests: `flags.spec.ts`'s "As parent (yes)" (`panes.test.ts`), `complete-subtasks.spec.ts`'s several-selected question (`commands.test.ts`, `task-words.test.ts`), `inbox.spec.ts`'s undo during a countdown and leaving the view (`linger.test.ts`). Kept, as checks only a browser makes: `queue.spec.ts:69` (the property field's own draft, another component than the notes'), `entry-placement.spec.ts`'s three levels (it records every drawn frame), `inbox.spec.ts`'s pauses while a field has the focus, and `sync-status.spec.ts`'s one flow per feature. Guard: the reviewer item in `commit-review.md`.
- **Reviewers:** T-2.
- **Severity:** debt: about 5–8% of e2e time, and against §2's rule ("an end-to-end test proves the wiring") a pattern that grows with every feature.
- **Evidence** (from the e2e audit; `list-cursor.spec.ts`'s titles re-checked):
  - `tests/e2e/list-cursor.spec.ts`, all 5 tests (10 runs, 18.8 s): they re-check the "next, else previous" rule `packages/ui/src/logic/list-cursor.test.ts:7-38` covers, and its wiring in `apps/app/src/state/settings.test.ts:38,51`, `property-settings.test.ts:27`, `screens.test.ts:28`, `selection.test.ts:13`. Each also repeats another spec: `:61` ↔ `settings-views.spec.ts:70`; `:75` ↔ `trash.spec.ts:62`; `:19` ↔ `settings.spec.ts:46`; `:45` ↔ `tags.spec.ts:197`. The title at `:61` says "(the app's state: settings.test.ts)".
  - Cases enumerated end to end, each with unit tests: `tags.spec.ts:39,:54,:68` ↔ `packages/ui/src/logic/tags.test.ts:8,17,24`, `packages/core/src/tags.test.ts:42,56,64`; `sync-status.spec.ts:72,:105,:32` ↔ `apps/app/src/state/sync.test.ts:122,130,137,155,89`; `inbox.spec.ts:65,:104,:128,:148` ↔ `apps/app/src/state/linger.test.ts:34,85,96,51`; `complete-subtasks.spec.ts:15,:44` ↔ `state/commands.test.ts:157`, `commands/task-words.test.ts:5`; `entry-placement.spec.ts:74,:86,:100` ↔ `packages/core/src/placement.test.ts:11,15,28`; `flags.spec.ts:65` ↔ `state/panes.test.ts:52-80`.
  - The same flow twice: `screen-keys.spec.ts:138` is a subset of `view-editor.spec.ts:10`; `queue.spec.ts:49` and `:69` are one flow on two fields; the last part of `screen-keys.spec.ts:100` ≈ `leave-screen.spec.ts:30`.
  - Shape: of 273 e2e tests, about 258 name only spec IDs that also have a unit test, as intended; the excess is the enumerations and repeated flows. About 40 touch no keyboard, focus, layout or clipboard (≈5% of e2e; Q89).
- **Canonical:** one e2e test per wiring path (key, click, palette) that shows the result once; the cases live in the unit test at the owning layer (`ui/src/logic`, `apps/app/src/state`, core).
- **Migration:**
  1. Delete `list-cursor.spec.ts`, moving its focus check (`:30`) into `settings.spec.ts`.
  2. Fold two of the three tag-picker tests into one.
  3. Drop `screen-keys.spec.ts:138` and `queue.spec.ts:69`.
  4. Cut each enumeration to one wiring case, after checking the unit test names every case the e2e test had.
  Saves about 35 s summed, and 30–40 s more for the enumerations. After R-191 and R-193; needs Q88.
- **Spec/ADR:** none.
- **Guard:** a reviewer item in `docs/reviews/commit-review.md`: "an e2e test that checks more than one case of a rule: is each case in a unit test, and can this be one case?" (no check can tell a case from wiring). Optional: `test:report` lists e2e tests whose every spec ID is cited by three or more unit tests, as candidates.
- **Lesson:** none names it; §2's rule without a guard.

#### R-193 Real-time waits dominate the slowest e2e tests; four specs build the app's URL by hand (R-106 closed only partly)
- **Status:** done, 2026-10-20 (D7): `?lostGrace=` (`devTimings`, `syncShown`'s `lostGraceMs`) shortens the lost connection's wait, so `sync-status.spec.ts` waits 0.5 s, not 5; `enterInPlace` stops once the task is drawn and the order holds for 20 frames (1.5 s at most); `inbox.spec.ts`'s "nothing leaves" sleep checks that no drawn row is marked `leaving` (the other went with its test, R-192); `openApp(page, { linger, dblclick, lostGrace, empty })` is the one way to put hooks in the URL (the four specs and `keyboardOnlyEmpty`, whose `hooks` option `test.use` sets, use it). Kept: `linger-repeat`'s four rounds (the owner's sequence, in its title), `edit-in-row`'s waits for a second click (each a real wait past the shortened one), and the waits that outlast a paused countdown. Guard: signature `e2e-app-url`; `e2e-wait-literal` not widened (D7: in the corpus a product constant reaches a spec only through a `timing.ts` helper, five sleeps, each a wait no hook shortens).
- **Reviewers:** T-3.
- **Severity:** debt (about 7% of e2e time; and the URL written by hand again).
- **Evidence:**
  - `sync-status.spec.ts:45` waits `pastLostGrace()` = `LOST_GRACE_MS` (5 s, `packages/core/src/sync-status.ts:6`) + 1 s of real time, 6.5 s per browser; no `?lostGrace=` hook and no `page.clock`, though `toast.spec.ts:50` shows `page.clock` works; `tests/e2e/support/timing.ts:33` holds it.
  - `entry-placement.spec.ts:12`: `WATCH_MS = 1500` (re-run), recorded per `enterInPlace` (7 calls): about 21 s of the file's 35 s summed.
  - `linger-repeat.spec.ts:12,28`: four real countdowns of `lingerMs(1200)`, the slowest test in the suite (8.8 s).
  - `inbox.spec.ts:22,77,113,141`: `waitForTimeout(LINGER*2)`; those at `:22` and `:113` only check that nothing happens.
  - `edit-in-row.spec.ts:58-90`: eight `waitForTimeout(pastDoubleClick(100))`, two-thirds of each the 200 ms `AFTER` margin (`support/timing.ts:21`).
  - R-106's one opener is bypassed: `openApp(page, { linger })` exists (`tests/e2e/support/fixtures.ts:67-69`), yet `broken-view.spec.ts:12` (`page.goto(`${APP}&linger=…`)`), `quick-filter.spec.ts:85`, `linger-repeat.spec.ts:29`, `:46` build the URL themselves. `e2e-landmark` guards landmarks, not URLs.
- **Canonical:** every product wait an e2e test must outlast is shortened by a dev URL hook (as `?linger=` and `?dblclick=` are) or driven by `page.clock`; a test never sleeps a product constant. "Watch until settled" polls for a stable state, with no fixed window. `openApp(page, options)` is the one way to put hooks in the URL.
- **Migration:** `page.clock` (or a hook) in `sync-status.spec.ts`; `enterInPlace` stops once N frames are unchanged; two rounds in `linger-repeat`; `openApp` in the four specs.
- **Spec/ADR:** none (the dev URL hooks are listed in CLAUDE.md).
- **Guard:** widen `e2e-wait-literal` to a product constant passed through a wait helper (`pastLostGrace`/`LOST_GRACE_MS` in a timeout; **suspicion**: check its corpus first, lesson 8); a signature `e2e-app-url`: `` `${APP}& `` or `` `${EMPTY_APP}& `` in specs, allowed in `tests/e2e/support/**`.
- **Lesson:** lesson 10 (waits); R-106's guard covered landmarks, not the URL.

#### R-194 (suspicion) Every e2e test pays for the fixture's 25 transactions and, in Chromium, for coverage recording
- **Status:** done, 2026-10-20 (ADR 161; B-09): measured both. Coverage recording costs about 48 s wall and 190 s summed per Chromium run (40%; off 126/127 s, on 179/170 s, 261 tests, the built app), so the full run records the map only once it is `RECORD_MAP_AT` (10) commits old (`fullRunSteps(plan, mapAge)`, `analysis.test.ts`). The fixture seed costs about 0.6 s per open in Chromium and 0.15 s in WebKit; batching it can't be one step as core is written (a child of a task made in the step fails `liveTask`; siblings would reorder), so B-09 is widened to `seedFixture` with the numbers and the design question.
- **Reviewers:** T-4.
- **Severity:** debt (**suspicion**; measure before acting).
- **Evidence:** matched tests' WebKit medians rose 0.97 → 1.46 s on 10-02; `palette.spec`'s "nothing typed" 0.81 → 1.40 s. `seedFixture` (`packages/core/src/seed/fixture.ts:38-43`) writes each of 25 tasks in its own `inTx` (`seed/build.ts:117`) on every `?seed=fixture` load: B-09's pattern, which the backlog names only for `seedLarge`. Chromium runs cost about 0.6 s more than WebKit per test in the full run (637 s against 482 s summed); only Chromium records JS coverage there (`tests/e2e/support/fixtures.ts:39-46`, `TEST_IMPACT_RECORD` on every full run, `verify-commit.ts:86`), growing with every test (≈155 s summed, ≈40 s wall).
- **Canonical:** the seed writes one transaction (B-09, widened to `seedFixture`); the coverage map is recorded when due (it is trusted for 20 commits, `MAX_MAP_AGE`), not every full run: the owner's decision, since a fresher map chooses better (Q86).
- **Migration:** trace `goto` → first row in WebKit at HEAD and before `a3376fd6`; if the seed shows, batch it (B-09); time one full run with recording off, then decide. After R-191.
- **Spec/ADR:** an ADR 042 amendment if coverage is recorded less often.
- **Guard:** R-191's per-step and per-test trends.
- **Lesson:** none.

#### R-195 ★ Rows "as another device left them" are still written through `Tx`, signed by this device (R-102 closed only partly)
- **Status:** done, 2026-10-20: the four sites write as sync would, through `writtenElsewhere` (signed by another device, straight to storage): `ordering.test.ts`'s `withKeys`, `tasks.test.ts`'s twins, `trash.test.ts`'s mixed row, `tests/sync/order.test.ts`'s twins. Guard: `test-storage` also catches `tx.update|insert|upsert|upsertKnown(` in tests, `tx.test.ts` and `undo-rows.test.ts` allowed (they test `Tx`); one reasoned exception, `ordering.test.ts`'s step-own insert that `siblingsOf` must see. Cases caught and let through in `arch.test.ts`.
- **Reviewers:** T-5.
- **Severity:** debt.
- **Evidence:** `packages/core/src/ordering.test.ts:69-76` (`withKeys`, documented as "written the way another device's sync would leave them") writes through `inTx(t.ctx, tx.update(...))`. Also by `tx.update`: `packages/core/src/tasks.test.ts:463-466` (twins); `packages/core/src/trash.test.ts:136` ("as two devices left it before ADR 082"); `tests/sync/order.test.ts:43-46` ("twins, as two devices without ADR 081's suffix made them"). `Tx` signs every write with `ctx.device` (`docs/architecture.md` §1), so these rows say *this* device wrote them, against ADR 120's `writtenElsewhere` (`packages/core/src/testing.ts:175-184`, signed `OTHER_DEVICE`) and §2 ("write a row only as it arrives from elsewhere"). The signature `test-storage` (`scripts/arch/signatures.ts:464`) matches only `storage.query|mutate`. `undo-rows.test.ts`'s `tx.insert` and `tx.test.ts` test `Tx` itself and are legitimate.
- **Canonical:** `writtenElsewhere(t, 'task', id, { order_key: 'a5' })` (or `storedAs`), so the signer and the path match a synced row.
- **Migration:** rewrite the four sites; re-run them, and lesson 9's revert check where they back a repair.
- **Spec/ADR:** none (ADR 120).
- **Guard:** widen `test-storage` to `\btx\.(update|insert|upsert|upsertKnown)\(` in test files, with `tx.test.ts` and `undo-rows.test.ts` allowed; catch and let-through cases in `arch.test.ts`.
- **Lesson:** lesson 8: the R-102 guard was built for one form (`storage.mutate`) and missed `Tx`; lesson 1's sweep was by name.

#### R-196 ★ Every sync test runs through an adapted copy of Evolu's relay; nothing ties it to the relay that ships
- **Status:** done, 2026-10-20 (Q87 a; ADR 162; D12): `startTestRelay` runs `@evolu/nodejs`'s `createRelay` with its own dependencies, loaded from `infra/relay`'s install (the root's refuses: the optional `typescript >= 7` peer), behind `tests/sync/relay-proxy.ts` (hold and release; cut and restore for the browser chaos test, whose proxy goes); the copy's 124 lines are gone. The root's `postinstall` installs `infra/relay`; the full run reinstalls when either lockfile changes; `relay-settings.test.ts` holds the install to the pins.
- **Reviewers:** T-8.
- **Severity:** debt (a Phase 4 exit claim rests on it, and it can drift at every Evolu upgrade).
- **Evidence:** `tests/sync/relay.ts:1-6`, "Adapted from @evolu/nodejs's createRelay": `applyProtocolMessageAsRelay`, the subscribe and broadcast wiring, `hold()`. The relay that ships is `createRelay` from `@evolu/nodejs` 4.3.4 with our gate (`infra/relay/relay.ts:11,33`; `infra/relay/package.json`). The root doesn't depend on `@evolu/nodejs` (`node_modules/@evolu/` holds `common`, `sqlite-wasm`, `web`). The chaos tests, Phase 4's exit evidence (ADR 156 decisions 1–2), go through the copy, as do all 24 files in `tests/sync/`. `infra/relay/README.md`'s *Upgrading Evolu* and `docs/process.md:85` re-run the chaos tests after an upgrade, but nothing compares the copy's wiring with the new `createRelay`. Only the gate (`tests/integration/relay-refusals.test.ts`) tests `infra/relay`'s own code.
- **Canonical:** one relay for tests and production: `startTestRelay` wraps `@evolu/nodejs`'s `createRelay` (same version as `infra/relay`, held by a test), with `hold()` as a proxy in front like `tests/chaos/proxy.ts`. At least, a test pins that the copy was reviewed against the pinned version (Q87).
- **Migration:**
  1. Q87.
  2. `@evolu/nodejs` as a root dev dependency at `infra/relay`'s version, with a test that the two agree. (ADR 049's context says npm couldn't resolve its optional peers in 2026-10; `infra/relay` now installs it, so re-check.)
  3. Hold and release as a proxy in front of `createRelay`.
  4. Measure `npm test`, since the sync tests run in every tier.
- **Spec/ADR:** an amendment to ADR 049 decision 4.
- **Guard:** a test that `infra/relay/package.json`'s `@evolu/nodejs` equals the root's.
- **Lesson:** lesson 11 (a safety claim tested on a stand-in for the real flow).

#### R-197 The command context for tests is built by hand in six places, with three different `ui` stand-ins; the chaos test copies `undoable`
- **Status:** done, 2026-10-20: `commandContext(t, over?)` and `recordingUi()` in `packages/core/src/testing.ts` (the typed recorder `commands.test.ts` had, every action a line in `calls`); the six copies the finding named and eight more the sweep found (`export.test.ts` ×4, `keeping`, `keys`, `tags`, `updates`, `tests/sync/undo.test.ts`) use it; the chaos test's `step` is `undoable`. Guard: signature `command-context-by-hand`.
- **Reviewers:** T-6.
- **Severity:** minor.
- **Evidence:** the hand-built `{ core: t.ctx, undo: new UndoStack(), selection: [], editing: false, ui, loaded: NOTHING_LOADED, schema: () => loadSchema(t.ctx) }` at `packages/core/src/commands/commands.test.ts:75`, `:214`, `commands/flags.test.ts:16`, `commands/inbox.test.ts:29`, `commands/sync.test.ts:26`, `packages/core/src/creating-help.test.ts:93`. The `ui` stand-ins are a recording object (`commands.test.ts:60-70`), a `Partial<UiActions>` cast (`sync.test.ts:20-25`), a no-op `Proxy` (`inbox.test.ts:22`). `tests/chaos/replicas.test.ts:55-57` (`step`) re-implements `undoable` (`packages/core/src/commands/undoable.ts:10-15`: `inTx`, then `undo.push`) and drops `notify`.
- **Canonical:** `commandContext(t, over?)` in `packages/core/src/testing.ts`, with one recording `ui` (`calls: string[]`); the chaos test calls `undoable({ core, undo, notify: () => {} }, label, fn)`.
- **Migration:** add the helper, replace the six copies, use `undoable` in the chaos test.
- **Spec/ADR:** none.
- **Guard:** jscpd (min 8 lines) can't see a 1-line copy; the reviewer item for test fixtures, or a signature on `new UndoStack()` in test files outside `testing.ts`.
- **Lesson:** none.

#### R-198 The chaos tests carry a value nobody reads, check "a second repair writes nothing" on three tables of one device, and skip an impossible case
- **Status:** done, 2026-10-20: the chaos test counts the edits it ran and refused and fails over half refused; "a second repair writes nothing" is checked on every synced table (`SYNCED_TABLES`, which `tests/sync/harness.ts` now reads too) on every device; `browsers.spec.ts`'s impossible skip went.
- **Reviewers:** T-7, S-19. (Work committed today, `a8838d18` and `0c71825e`; real all the same.)
- **Severity:** minor (both).
- **Evidence:**
  - `tests/chaos/replicas.test.ts:127-134`, `:170`, `:177`: `refused` counts each `CoreError` refusal per edit kind, and nothing reads it. A run where most edits are refused (a broken operation that throws `CoreError`) passes, as long as five tasks were made (`:183`).
  - ADR 156 decision 1 (`docs/adr/156-the-chaos-tests-and-the-idle-check.md:15`) states "a second repair writes nothing" for the data. `rowsText` reads only `task`, `task_tag`, `task_prop`, on device 0 (`replicas.test.ts:137-149`), so a second repair writing to `view`, `property_def` or `setting` passes; `settled()` compares tables across devices, which doesn't detect a write.
  - `tests/chaos/browsers.spec.ts:67` skips a non-WebKit browser, but `playwright.chaos.config.ts:15` runs only the WebKit project.
- **Canonical:** assert on `refused` (each edit kind ran at least once, refusals under a share), or print it in the test's name or annotations for the long run; `rowsText` over every table of `SCHEMA` (as `harness.ts:34`'s `TABLES`) on every device; drop the skip.
- **Migration:** as above.
- **Spec/ADR:** none.
- **Guard:** the test itself, built from `SCHEMA`. ESLint `no-unused-vars` doesn't see a written-but-never-read object; leave `refused` to review.
- **Lesson:** none.

#### R-199 `fixture.test.ts` keeps a third, hand-written guard of core's imports, and reaches the order-key library past its owner
- **Status:** done, 2026-10-20: core's npm allowlist is the cruiser rule `core-npm-allowlist` (`.dependency-cruiser.cjs`: chrono-node and fractional-indexing; no Node built-in, no Evolu); `[SYNC-01]` is `tests/integration/import-rules.test.ts`, which runs the cruiser on probe modules (so the exclude, anchored now, can't hide `@evolu/common` again); `fixture.test.ts`'s walk and allowlist regex are gone, and its seeded keys are checked through `orderKeyProblem` and `keyBetween`. Guard: `paths.test.ts` (no integration test tells test code by suffix).
- **Reviewers:** T-9.
- **Severity:** minor.
- **Evidence:** `tests/integration/fixture.test.ts:103-121` (`[SYNC-01]`) walks `packages/core/src` with a hand allowlist regex (`:114`) and its own test-code exclusion (`:110`: `.test.ts`, `/testing.ts`, `/seed/`), a copy of `TEST_CODE` that R-99 said every tool imports (`scripts/lib/paths.ts:20-36`). Core's imports are also guarded by `.dependency-cruiser.cjs:22-27` (`core-allowed-deps`, built from `TEST_CODE_PATTERN`) and `eslint.config.js:10-12` (no Vue, Tauri or Evolu). `:131`, `:154` import `fractional-indexing` directly to test seeded keys; the owner is `packages/core/src/ordering.ts` (`orderKeyProblem`, `keyBetween`). This is why knip's baseline holds `unused/unlisted tests/integration/fixture.test.ts 1`.
- **Canonical:** core's npm allowlist in the cruiser rule (`dependencyTypes: ['npm']` with `pathNot` for `fractional-indexing|chrono-node`); `[SYNC-01]` cited by a test that runs the cruiser on a sample, or by the cruiser-agreement test in `scripts/lib/paths.test.ts` moved to `tests/integration/`; seeded keys checked with `orderKeyProblem` and `keyBetween`.
- **Migration:** as above, with R-167; then `arch:ratchet` drops the knip entry.
- **Spec/ADR:** none.
- **Guard:** `paths.test.ts`'s check that configs don't write the list out, widened to `tests/integration/*.test.ts`.
- **Lesson:** lesson 3, and R-99's sweep, which searched configs but not tests.

#### R-200 (suspicion) The test core's `task()` makes top-level tasks no write path makes
- **Status:** done, 2026-10-20: `TestCore.task` runs `createTask` (a top-level task in the Inbox, typed options added to what it inherits); `{ asLeft: true }` writes a row as an older version left it. Four tests depended on `inbox: null` or on a child's options alone: `own-values.test.ts` ×2 and `panes.test.ts` now expect the Inbox the app gives, `task-options.test.ts` uses `asLeft` for the rows it means.
- **Reviewers:** T-10.
- **Severity:** minor (**suspicion**: no bug found that it hides).
- **Evidence:** `TestCore.task` (`packages/core/src/testing.ts:51-58`) calls `createTaskTx`, which stores `inbox: null` unless given (`packages/core/src/tasks.ts:111`). Every top-level task the app or the agent creates goes through `createTask`, which sets `inbox: true` (`packages/core/src/operations/tasks.ts:58`). About 200 `.task({` calls in core, app and sync tests; only 4 pass `inbox: true` in core and sync tests (`inboxWith` does in the app). The chaos test uses `createTask` (`tests/chaos/replicas.test.ts:66`).
- **Canonical:** lesson 9, "build data the way the app makes it": `TestCore.task` runs `createTask` (through `runOp`), with an explicit option for a row an older version left.
- **Migration:** switch it, run the unit tests, read every test whose result changes (each is a real dependency on `inbox: null` or a hidden bug).
- **Spec/ADR:** none.
- **Guard:** the helper itself.
- **Lesson:** lesson 9.

#### R-201 Spec IDs given to tests that don't test them, or that never run
- **Status:** done, 2026-10-20: `e2e-server.test.ts` names no spec ID (tooling); `countsForSpecIds` (over `BY_HAND_TESTS`) in `scripts/lib/paths.ts` leave `tests/chaos/**/*.spec.ts` out of what `spec:check` and `arch:check`'s e2e-only count read (`paths.test.ts`).
- **Reviewers:** T-11.
- **Severity:** minor.
- **Evidence:** `tests/integration/e2e-server.test.ts:5` titles a test of `servesBuiltApp` (which server the e2e tests use) `[SYNC-22]`, the Content-Security-Policy; it counts for [SYNC-22] in `spec:check`. `tests/chaos/browsers.spec.ts` runs only by hand (`package.json` `test:chaos`) but matches `TEST_GLOBS` (`scripts/lib/paths.ts:53`), so `spec:check` counts its IDs as tested, and the e2e-only count (`scripts/arch/e2e-only.ts:9`, `E2E = 'tests/e2e/'`) counts it as a non-e2e test; today it cites only [SYNC-06], which other tests cite too.
- **Canonical:** a spec ID on a test that exercises that rule; tooling tests carry no product ID; tests run by hand are excluded from `TEST_GLOBS` for spec IDs.
- **Migration:** retitle `e2e-server.test.ts`; exclude `tests/chaos/**/*.spec.ts` in `TEST_GLOBS`, or name it in `paths.ts`.
- **Spec/ADR:** none.
- **Guard:** `paths.test.ts`: a by-hand spec doesn't count for spec IDs.
- **Lesson:** none.

#### R-202 "A slow machine" is read raw in four places
- **Status:** done, 2026-10-20: `SLOW_ENV` and `slowMachine(env)` in `tests/e2e/support/server.ts`, read by `servesBuiltApp`, `playwright.config.ts`, `vitest.config.ts` and `timing.ts`; `e2e-server.test.ts` holds it.
- **Reviewers:** T-13.
- **Severity:** minor.
- **Evidence:** `process.env.E2E_SLOW_MACHINE` is read in `playwright.config.ts:15`, `tests/e2e/support/server.ts:9`, `tests/e2e/support/timing.ts:5` (×5), `vitest.config.ts:38`. `server.ts:6` names `BUILT_ENV` but not the slow one, though its header says it decides "once for the config and the tests".
- **Canonical:** `SLOW_ENV` and `slowMachine(env)` in `tests/e2e/support/server.ts`, imported by the configs and `timing.ts`.
- **Migration:** as above.
- **Spec/ADR:** none.
- **Guard:** `e2e-server.test.ts` covers it; a reviewer item for the rest.
- **Lesson:** none.

### Category 7: readiness for Phase 5 (the iPhone, as the web app)

Phase 5 readiness items found elsewhere: R-127 (identity by key, the one §4 item Phase 4 left), R-138 (platform detection), R-141 (a failed write on Safari's storage), R-142 (web version skew in `_ui`), R-148 (every action a command a tap can name), R-154 (the press logic tap and long-press will extend). Checked for Phase 5 and fine (reviewer 5): `html`, `body`, `#app` use `height: 100%`, not `100vh`; the virtualiser measures rows; the update and today checks re-run on `visibilitychange` (`packages/ui/src/logic/update-check.ts:31-36`, `today.ts:9`); clipboard copies start inside the gesture (ADR 144); the Trash's row buttons show on the selected row; every pane has a close button; chevrons and checkboxes are commands; `keep-data.ts` handles Safari's permissions `TypeError`; SharedWorker is removed only in Tauri ([SYNC-17] accurate); the manifest and touch icon follow [UI-39]; under sync, no new identity by label, key or time, every JSON column is classified (`tests/integration/json-columns.test.ts`), options and tags are rows, and the one whole-list write is R-174.

#### R-203 ★ The device clock's time zone is fixed when core loads
- **Status:** done, 2026-10-20 (Q90 a; ADR 073 decision 10; [DATA-03]): `systemClock` is `deviceClock()`, which reads the host's zone per call (`timeZone` a getter; `today`, `dayStart` with it); `clockOnDay` reads its base's zone through instead of spreading a copy; the store no longer copies the zone into the Trash's module (it reads `core.clock` once per list); the today tick compares `dayOf(clock)`, the date and the zone, so a change of zone refreshes. Tests: `clock.test.ts` (a zone that changes: today, day start and zone at once; through `clockOnDay`; `dayOf`), `timing.test.ts` (a zone change on the same date is a new day). Swept: every `clock.timeZone` and every spread of a clock in `packages/`, `apps/`. A device check on the iPhone stays Phase 5's (Q90).
- **Reviewers:** C-4.
- **Severity:** debt. It blocks nothing, but on the phone a trip across zones gives a wrong Today until the app reloads. A defect against [DATA-03] today, not Phase 5 work.
- **Evidence:** `packages/core/src/clock.ts:60`: `systemClock = zonedClock(new Intl.DateTimeFormat().resolvedOptions().timeZone)`, evaluated once; `zonedClock` stores `timeZone` as a field (`:55-57`), and the app uses it (`apps/app/src/dev.ts:41`). [DATA-03] (`docs/spec/data-model.md:14`): "the device's own" zone, with Today advancing on its own (the minute check, `apps/app/src/store.ts:136`), which compares `today()` in the zone captured at load. A PWA kept in memory on an iPhone for days is Phase 5's normal case.
- **Canonical:** the device clock reads the zone when asked (`timeZone` a getter; `today`/`dayStart` read it per call); the agent's home-zone clock stays fixed (ADR 128); the new-day check also fires when the zone changes.
- **Migration:** `systemClock` re-reads the zone (cheap; the formatter cache in `clock.ts:17` is keyed by zone already) → `watchToday` treats a changed zone as a new day → a test with a stubbed `Intl` zone.
- **Spec/ADR:** a sentence in [DATA-03] ("the device's zone as it is now", Q90) and a line in ADR 073.
- **Guard:** `clock.test.ts`: a clock whose host zone changes gives the new zone's today.
- **Lesson:** none.

#### R-204 ★ [Phase 5 scope] The shell is a fixed desktop three-column layout, sizes have no guard, and nothing tests the app as a phone
- **Status:** in part (2026-10-22): Canonical 3, the size rule (`stylelint/declaration-property-unit-allowed-list`, ADR 172 decision 4; `.vue` styles are checked by `arch:check`, `lint:css` reads `.css` only), and four widths of Canonical 2 as tokens (`--sidebar-w`, `--pane-w`, `--settings-list-w`, `--editor-side-w`); Canonical 4's project with its smoke test (ADR 174), every phone test in `verify:fast` until the map sees them (B-45). Left: Canonical 4's phone-width snapshots (ADR 174 decision 3), the chooser picking phone tests (B-45), Canonical 1 (the shell), Canonical 2's other tokens (`--hit-min`, the phone's, the safe-area insets) with the screens that use them; R-157 was done 2026-10-21. Before: moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); was open
- **Reviewers:** U-3 (layout and sizes), S-25, T-12.
- **Scope:** **[Phase 5 scope]** (phone layouts, [UI-24], [UI-32]). The web app is live now, so a phone that opens it gets this layout; the reviewers ask for the seam, the size guard and the test project's skeleton *before* Phase 5's screens are built.
- **Severity:** structural (all three).
- **Evidence:**
  - **Layout:** `packages/ui/src/components/AppShell.vue:2` ("Desktop layout: sidebar | main list | detail pane"), a three-column flex with no alternative. Fixed widths: `Sidebar.vue:140` (248px, [UI-03]), `Pane.vue:14` (408px, `flex-shrink: 0`), `SettingsList.vue:25` (262px), `SettingsScreen.vue:384` (240px), `ViewEditor.vue:291` (440px side), `Combobox.vue:105` (280px), `DragOverlay.vue:92` (320px), `ConditionRow.vue:45` (160px). The only `@media` is `prefers-reduced-motion` (`LingerRing.vue:55`); TaskList and TaskRow adapt by `@container list (width < 560px)` (`design.test.ts:110`), Help by two container queries. On a 390px phone the sidebar and pane alone are wider than the screen; an open pane leaves the list 0px.
  - **Safe area (suspicion):** no `env(safe-area-inset-*)`, no `viewport-fit=cover` (`apps/app/index.html:5`); fixed toasts, banners and backdrops (`Toast.vue:30`, `App.vue:489`, `DragOverlay.vue:37`) may sit under the home indicator in standalone mode.
  - **Sizes:** about 99 width and height declarations in px in component styles and `app.css`. `tokens.css` says it is "the single source of … sizes" (`:1`) and CLAUDE.md forbids sizes elsewhere, but `stylelint.arch.config.js` limits only radii, font sizes and families, shadows and `z-index`, and `npm run lint:css` lints only `packages/**/*.css`, not `.vue`. So [UI-32]'s 44px targets (R-209) are a hunt through every component.
  - **Tests:** `playwright.config.ts:44-48`: two projects, both desktop (`Desktop Chrome`, `Desktop Safari`), 1440×900, no `hasTouch` or `isMobile`; `playwright.visual.config.ts:28`: one Chromium project at 1600×1000. No test uses `tap(`, `hasTouch`, `isMobile` or an iPhone device; the narrowest viewport in any spec is 720px (`header-layout.spec.ts:29`). [UI-56]'s "narrower than 560px … a phone" layout has stories at 560px only inside desktop pages (`packages/ui/src/stories/*.story.vue`). [UI-24]–[UI-27] and [UI-32] have no browser project to run in.
- **Canonical:**
  1. **One layout seam.** `AppShell` chooses the desktop or the phone arrangement ([UI-24]: a view-list screen, a view screen, the detail full screen) from one width breakpoint token in `tokens.css` and one layout state in the app (a "screen" stack on the phone, `screens.ts`'s owner extended). Both reviewers recommend the same components re-arranged, no second component set; reviewer 3 asks the owner (Q91).
  2. **Widths and insets as tokens:** `--sidebar-w`, `--pane-w`, `--settings-list-w`, `--hit-min`, safe-area insets.
  3. **A stylelint arch rule** for `width`, `height`, `min-*`, `max-*` (only `var(--…)`, `0`, `auto`, `%`, `fr` or `min-content`), with `.vue` files in `lint:css` (or a note in `docs/process.md` that `arch:check` alone covers them).
  4. **A `phone` Playwright project** (`devices['iPhone 15']`: WebKit, touch, about 393px) running the specs tagged for the phone, and a phone-width variant in the visual config; which specs, by tag or folder, and its cost (up to +50% of e2e time if it runs everything) are Q92.
- **Migration:**
  1. Q91 and Q92; then the ADRs.
  2. Size tokens and the stylelint rule, the baseline frozen at today's count and ratcheted down; R-157 (one `.button`) in the same unit.
  3. Move the fixed widths first; then the shell; then each screen.
  4. The phone project running only a smoke test; it grows with [UI-24]–[UI-27]; the chooser (`scripts/test-impact/choose.ts`) learns the third project.
- **Spec/ADR:** an ADR for the layout seam (how the three columns map to screens; how Settings, the view editor, Help, the Trash and the sync dialogs present); [UI-24] rewritten (R-210); an ADR for the phone's test matrix (what runs where, cost per full run).
- **Guard:** the stylelint rule (sizes); visual snapshots at a phone width for each story ([UI-28]); the phone Playwright project; `spec:check` at Phase 5's exit (the phone's IDs need tests).
- **Lesson:** none.

#### R-205 ★ [Phase 5 scope] The list's pointer handling doesn't survive touch, with a confirmed stale-press bug
- **Status:** moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); was open (Phase 5); its stale-press bug fixed 2026-10-21 with R-154 (Q101): `pointercancel` ends a press like `pointerup` (`TaskList.vue`, `click-intent.ts`'s `release`), tested in `click-intent.test.ts` and `drag.spec.ts` (fails with the listener removed).
- **Reviewers:** S-26, U-3 (its drag items).
- **Scope:** **[Phase 5 scope]** ([UI-26], long-press drag). One part is a defect in today's code that could be fixed on its own: the `pointercancel` bug below.
- **Severity:** structural (S-26; U-3 rated its whole finding structural).
- **Evidence:**
  - **Bug, confirmed by reading.** `release` is registered only for `pointerup` (`packages/ui/src/components/TaskList.vue:225`). On touch, a scroll ends in `pointercancel`, so `pressed` and the window `pointermove` listener survive, and a later 5px move anywhere can start a drag of the stale row (`:227-230`). (U-3 notes `App.vue:154` handles `pointercancel`; that is for a drag once started, not this press.)
  - `TaskList.vue:220-231` starts a drag after any 5px move from a primary-button press, whatever `pointerType` is, and nothing sets `touch-action`. Either a pan beginning on a row starts a drag (`startDrag` selects and ends task entry, `apps/app/src/drag.ts:47-56`), or the pan wins and drag never works (**suspicion**: not tried on a device).
  - Placement at any depth has no tap path: `task.dropOnTask` is `palette: false` (`defaults.ts:334-340`). Drop-on-view needs the sidebar ([UI-19], `drag.ts:84`), which [UI-24]'s phone layout puts on another screen.
  - Chip order uses HTML5 drag (`ChipChooser.vue:93-97`), which iOS touch doesn't fire (U-3: partial support, **suspicion**); the alternative is ⌥←/→ only.
- **Canonical:** one pointer-gesture owner in `apps/app/src/drag.ts`: `pointercancel` ends a press; `touch-action` set per gesture; long-press arms a drag on touch ([UI-26]); the press → select / wait / edit / drag decision from R-154's `click-intent.ts`. Every drag result also has a command reachable by tap: *Move to…* for nesting, a "Move up/down" pair in the row menu, a phone *Move to view…*.
- **Migration:** fix the `pointercancel` release now; the rest with Phase 5's spec (R-210), after Q93 and R-154.
- **Spec/ADR:** [UI-26] (R-210).
- **Guard:** the touch Playwright project (R-204) running the drag and scroll specs.
- **Lesson:** none.

#### R-206 ★ [Phase 5 scope] A long-press opens the menu for the selected row, not the pressed one (suspicion)
- **Status:** done, 2026-10-22 (the owner's iPhone check confirmed it; review F1-F4 of 739c1db): a long-press is a right-click. `longPressAsRightClick` (`packages/ui/src/logic/long-press.ts`) times a touch or pen press (LONG_PRESS_MS; cancelled by a lift, a move as far as a drag starts, DRAG_START_PX, the list's own threshold, so one press is never both, or the browser's own `contextmenu` coming first; one coming after ours is swallowed, so a caller hears one; review F1-F4 of 2730c1c) and sends the pressed element the `contextmenu` a right-click sends, before any menu opens; Reka's own long-press is set never to fire. So each caller's right-click handler selects the row pressed (the task list, the sidebar's views, the Trash) with nothing selected or another one, or refuses it outside the rows, and the menu opens as for a mouse. Not the finding's "pin the menu's target from its trigger": the target is the selection, pinned when a command is queued (ADR 055), and a long-press now makes the same selection a right-click makes. [UI-26] says a long-press opens the menu (Q93). Tests: `long-press.test.ts`; `context-menu.spec.ts` and `trash.spec.ts` (iOS-style pointer events only, both browsers: nothing selected, another row selected, the Trash, a lift, a scroll, outside the rows with a row selected; they fail on 739c1db, the last without the list's refusal). Not yet tried on a device: the owner's next iPhone check takes the 500 ms and the movement threshold. Not covered: a browser that sends its own right-click after the lift (a Windows touch screen or pen) gets a second one through (`long-press.ts`).
- **Reviewers:** S-27.
- **Scope:** **[Phase 5 scope]** ([UI-26]'s long-press; the effect is on iOS only).
- **Severity:** structural (the menu holds *Delete task* and *Delete view*).
- **Evidence:** Reka's `ContextMenuTrigger` opens its menu on a touch long-press by its own timer (`node_modules/reka-ui/dist/ContextMenu/ContextMenuTrigger.js:46-79`). The app selects the pressed row only on the DOM `contextmenu` event (`TaskList.vue:372` → `onRowContext`, `apps/app/src/state/selection.ts:61`). iOS Safari doesn't fire `contextmenu` on a long-press (**to check on a device**). So a long-press on B while A is selected opens A's menu (`apps/app/src/state/menus.ts:26-32`). The sidebar is the same: `Sidebar.vue:75` `@contextmenu.capture` → `onViewContext` (`apps/app/src/store.ts:212`).
- **Canonical:** the menu's target is pinned when the menu opens, from the trigger that opened it (Reka's `update:open`), never from the selection: ADR 055's "the target pinned when queued", applied to menus.
- **Migration:** after a device check; with Q93 (does a long-press open the menu at all).
- **Spec/ADR:** [UI-26] (R-210).
- **Guard:** a store test for a menu opened on an unselected row; the touch Playwright project.
- **Lesson:** lesson 7 (a second path around the rule: the long-press opens the menu without the selection step).

#### R-207 ★ [Phase 5 scope] Several tasks can't be selected by touch
- **Status:** moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); was open
- **Reviewers:** S-28.
- **Scope:** **[Phase 5 scope]**.
- **Severity:** structural.
- **Evidence:** toggle and range selection are ⌘-click and ⇧-click (`TaskList.vue:206-215`); `selection.extendDown`/`extendUp` are `keyOnly` (`defaults.ts:126-127`); the palette offers only Select all. The bulk pane ([UI-50], ADR 151's flags) and *Move to…* or *Delete* on a subset can't be reached. [UI-24]–[UI-26] don't mention it.
- **Canonical:** a selection mode (a command, e.g. *Select…*, with a header button on the phone) in which a tap toggles, as Mail and Files do. The selection rules ([UI-48], [UI-74]) are unchanged, because they live in `list-cursor.ts`.
- **Migration:** after Q94, with the Phase 5 spec.
- **Spec/ADR:** a [UI] ID; the owner's choice (Q94).
- **Guard:** none given beyond the touch project (R-204).
- **Lesson:** none.

#### R-208 ★ [Phase 5 scope] Focus happens after the queue, outside the tap: iOS probably won't show the keyboard (suspicion)
- **Status:** moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); was open
- **Reviewers:** S-29.
- **Scope:** **[Phase 5 scope]**.
- **Severity:** structural if confirmed (every text entry on the phone).
- **Evidence:** controls run through the queue (`apps/app/src/runner.ts:35-50`, ADR 053, ADR 055); focus follows later: the entry row after two `nextTick`s (`TaskList.vue:282-296`), the row editor (`TaskRow.vue:60-70`), the pickers. iOS shows the keyboard only for `focus()` within the user gesture.
- **Canonical:** check on the iPhone first. If confirmed, a control that opens a text field focuses a field synchronously in its click handler (an always-present proxy input, or the target field made visible before the job runs), and the queued job then moves the caret. An exception to ADR 053 (§3 forbids "selecting synchronously from a click"), so it needs its own ADR.
- **Migration:** the device check; then the ADR.
- **Spec/ADR:** an ADR.
- **Guard:** the touch Playwright project can't see a soft keyboard; a manual check in the phase exit's list.
- **Lesson:** none.

#### R-209 [Phase 5 scope] Desktop-only paths short of structural: key-only, hover-only, double-click-only, small targets
- **Status:** moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); was open
- **Reviewers:** S-30, U-3 (its double-click, right-click, hover and hit-size items).
- **Scope:** **[Phase 5 scope]** ([UI-24], [UI-32]).
- **Severity:** debt (S-30). U-3's structural rating belonged to its layout seam and size guard (R-204), not to these items.
- **Evidence:**
  - Opening one task: `dblclick` (`TaskRow.vue:108`; `TaskList.vue:onOpen`), Space, or the palette. A single tap on the selected title opens the row editor after `DOUBLE_CLICK_MS` (`TaskList.vue:175-204`; [UI-69], `:198-203`). iOS doesn't reliably fire `dblclick` on a double tap.
  - Right-click menus: tasks (`TaskList.vue:372`), views (`Sidebar.vue:75`), the Trash (`TrashScreen.vue:71`). Every command is in the palette, which the sidebar's "Quick find" opens, so a tap path exists; it is three steps.
  - Keys with no button: the entry row's ⇧⏎ "add another" and Tab or ⇧Tab to nest (`packages/core/src/commands/keymaps.ts:31-37`); the row editor's Esc to cancel, where a tap elsewhere saves (`keymaps.ts:56-59`, `TaskRow.vue:80-88`); clearing the selection (`detail.close` is `keyOnly`, `defaults.ts:145`).
  - Meaning only in `title=` or hover: why a chip is muted (`Chip.vue:18`, `:19`, `:22`: inherited, an option removed elsewhere; `chipTitle` only as `title`, while the open-count chip also has visually hidden text at `:11`); why a view needs repair (`SidebarLink.vue:38`; `aria-label` says only "needs repair"); why the quick filter's text isn't a filter (`QuickFilterBar.vue:48`; [UI-59] itself says "hovering that note shows why"); "Click to keep as text" (`EntryField.vue:303`, `:310-311`, on `mousemove`).
  - `EntryField.vue:269-273`: a tap that places the caret inside a recognised part turns it back into text.
  - Key glyphs on a touch screen: `<kbd>` in dialog buttons (`SyncDialog.vue:135-138`, `AddDeviceDialog.vue:76-82`); "⏎ done · ⇧⏎ add another" (`TaskList.vue:384`); "Esc cancels" (`drag.ts:110`). The iPhone is classed `'mac'` (`App.vue:39`; R-138).
  - Text inputs under 16px make iOS zoom on focus: `EntryField.vue:396` (15px), `QuickFilterBar.vue:67` (14px), `Combobox.vue:128` (15px).
  - [UI-32]'s 44px targets unmet: Checkbox 18px (`Checkbox.vue:38`), the chevron 16px, `--row-h` 38px (`tokens.css:31`), SidebarLink 32px, ViewHeader buttons 30px, Trash buttons 26px (`TrashScreen.vue:159`, `.act`), DatePicker days and navigation 26px (`DatePicker.vue:128`), `Switch.vue:16` (40px wide), icon buttons at 15–18px.
- **Canonical:**
  - An input mode (`keyboard` or `touch`) beside the platform in `key-hints.ts`, which hides glyphs on touch (on R-138's one platform reading).
  - A tap opens the detail on the phone ([UI-24]: "task detail full screen"), so the double-tap path isn't needed there.
  - Every key-only command gets a phone control or a menu item; CLAUDE.md's "every user action has a command and a keyboard path" gains "and a touch path" (Q95).
  - Every title-only meaning also has visible or visually hidden text.
  - Sizes as tokens with a touch minimum (R-204's rule).
- **Migration:** with Phase 5's spec (R-210), after R-204's tokens and R-154.
- **Spec/ADR:** the fixed point (the owner, Q95); [UI-59]'s "hovering" needs a touch equivalent.
- **Guard:** a registry test: every command that isn't `keyOnly` is in the palette, and every `keyOnly` command is on the phone list, with a reason; a stylelint or story check for interactive elements under the touch minimum; a test that each `title=` bound to an explanation (`chipTitle`, `needsRepairText`, `why`) has a visually hidden twin.
- **Lesson:** none.

#### R-210 ★ [Phase 5 scope] The phone's spec is thin and partly stale
- **Status:** moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); was open
- **Reviewers:** S-31.
- **Scope:** **[Phase 5 scope]** ([UI-24]–[UI-27]).
- **Severity:** structural (Phase 5 can't start from it without inventing behaviour; rule 9).
- **Evidence:**
  - [UI-24] (`docs/spec/ui.md:109`) says "46px rows" with no token (`--row-h` 38px) and a "floating + button" (still B-06). It covers only the detail pane full screen; nothing on the bulk pane, Settings, the view editor, Help, the Trash, the sync dialogs, the update banner, or the sidebar's footer (Quick find, the sync dot, the Trash, Settings). It predates ADRs 039, 053, 100, 139 and 146.
  - [UI-25] doesn't say how [CMD-27]'s continuous entry (⇧⏎, Tab) works without those keys.
  - [UI-26]'s "long-press starts a drag" collides with the long-press menu ([UI-50], R-206), and doesn't say where a drop on a view goes.
  - [UI-72]'s toast stays while "the pointer is over it" (`ui.md:120`); on the phone the toast's Undo is the only undo, and it lasts 6 s (`TOAST_MS`, `packages/ui/src/logic/timing.ts:42`).
  - Adding the phone means scanning *Add a device*'s code. ADR 146 (`:15`, `:31`) says the phone app scans it in Phase 5, but [SYNC-22]'s `Permissions-Policy: camera=()` (`scripts/lib/csp.ts:40`) turns the camera off (ADR 147 `:19`, `:48` foresaw turning it on for `self`), and jsQR is a dev dependency (`packages/ui/package.json:32`; ADR 141). Without a scanner, the phone's only path is typing 24 words or pasting the text.
  - [UI-40]'s words are a computer's: "saved in this browser, on this computer… very low on disk space" (`ui.md:113`; `packages/core/src/keeping.ts`).
- **Canonical:** before any Phase 5 code, a Phase 5 spec pass rewriting [UI-24]–[UI-26], covering each screen on the phone, multi-select (R-207, Q94), the long-press split (menu or drag, R-206, Q93), undo, the scanner (camera policy, a production decoder, [SYNC-22] amended; Q96), [UI-40]'s device-neutral words, and the install hint (R-211, Q97). Then one ADR, "the phone layout and input".
- **Migration:** Q91–Q97 answered → the spec pass → the ADR. It decides the shape of R-204–R-209 and R-211.
- **Spec/ADR:** both.
- **Guard:** none given; `spec:check` at Phase 5's exit (R-204) asks for the rewritten IDs' tests.
- **Lesson:** none named (rule 9: never invent behaviour).

#### R-211 ★ [Phase 5 scope] The page's lifecycle, storage and export on the phone have no owner
- **Status:** moved to Phase 5's plan (`docs/phases.md`, ADR 170 decision 2); the install hint done 2026-10-22 ([UI-40]: the Home Screen app starts without the tab's tasks, D40), the lifecycle specified (ADR 175, [UI-90]); was open (Phase 5); Q97's line done 2026-10-21 (Q101, ADR 168): Settings → Data in a Safari tab on an iPhone or iPad names Safari's 7-day rule and that the Home Screen app keeps its data (`keepWords`, `inSafariTab` in `keep-data.ts`); the install hint's words wait for the iPhone check
- **Reviewers:** A-20, S-32, A-21.
- **Scope:** **[Phase 5 scope]** (the storage-pressure check and the phone's lifetime). OQ-19's "decide in Phase 4" has passed, so that part is late, not new.
- **Severity:** debt (A-20 and S-32 debt; A-21 minor, folded in). Several parts are **suspicions**, marked.
- **Evidence:**
  - **No owner:** two separate `visibilitychange` listeners, `apps/app/src/today.ts:9` (reads `document` itself) and `apps/app/src/main.ts:9` (injected as `onShown`); nothing listens to `pagehide`, `freeze`, `resume` or `pageshow` (`git grep` over `apps/app/src`, `packages/ui/src`, `packages/storage/src`).
  - **No draft survives a hidden page:** field drafts save on blur (`packages/ui/src/logic/draft.ts`); the entry row's text and an open row edit live only in memory; iOS suspends or kills a backgrounded PWA without a blur; Evolu reloads the page on a bfcache restore and when WebKit relaunches its SharedWorker (`node_modules/@evolu/web/dist/src/local-first/Evolu.js:177-190`, `:375-386`).
  - **A false storage fault after suspension (suspicion):** the watchdog (`apps/app/src/runner.ts:38-42`, `QUEUE_WATCHDOG_MS = 10_000`, `packages/ui/src/logic/timing.ts:39`) races a job by wall-clock `setTimeout`, and `store.ts:127-130` turns that into `onFault({ kind: 'runtime' })`, [UI-73]'s banner until restart. A job waiting on the Evolu worker when iOS freezes the page can exceed it with no storage fault. Its premise ("0.6 s for 2,000 tasks", `timing.ts:36`) is an M-series figure.
  - **No reconnect on resume (suspicion):** neither the app nor Evolu listens for `visibilitychange` or `online`; Evolu reconnects on close (backoff to 30 s) or on a sync-request timeout (`@evolu/common/dist/src/local-first/Shared.js:985-990`). A half-open socket after a resume may delay others' changes. ADR 156's overnight check was a desktop's.
  - **Background cost:** the sync-status and today ticks keep their timers running in the background (`apps/app/src/state/sync-status.ts:15-23`); every incoming batch runs `maintenance()` and a full refresh with every view's count (`apps/app/src/changes.ts:46-50`, `apps/app/src/state/loading.ts:170`). To measure on the phone (B-24).
  - **Safari's eviction and the installed app's storage:** no code tells a Safari tab from the installed app (no `display-mode: standalone` or `navigator.standalone`); nothing says to install, though a tab's data and recovery phrase go after 7 days unvisited (OQ-19, `docs/open-questions.md:160`). **Suspicion, to check on the iPhone:** the Home Screen app's storage is separate from Safari's, so installing after using the site in a tab opens a new, empty account, making [SYNC-14]'s "its origin never changes, since each device's data and keys live under it" true per container, not per origin.
  - **Export (suspicion):** a blob link with `a.download` (`App.vue:133-140`), unreliable in a standalone iOS app. [UI-23]'s *Export first* before *Join and replace* depends on it. ADR 043 (proposed) planned the share sheet.
- **Canonical:** one injected page host in the app (as `watchDay` is), `pageLifecycle(document, window)` with `shown`, `hidden`, `resumed`:
  - today, the update check and the sync tick subscribe to it (`today.ts`'s and `main.ts`'s listeners move into it);
  - drafts are flushed (saved as typed, or kept in `LocalState`, R-142's catalogue) on `hidden` and `pagehide`;
  - the watchdog pauses while hidden, or measures only visible time;
  - resume runs the day check and a catch-up, and restarts sync's connection on `visible`/`online` if the status isn't *Synced* (`syncConnection`, `apps/app/src/storage.ts:31`);
  - an installed-or-not reading in `keep-data.ts`, with the install hint decided in OQ-19 (Q97);
  - the `download` host uses the share sheet (`navigator.share({ files })`) where it exists (Q98).
- **Migration:**
  1. `pageLifecycle` in the app; `today.ts` and `main.ts` use it.
  2. The runner takes `isHidden`.
  3. Measure on the iPhone before deciding resume's work (rule 11); with it, B-24's battery budget (ADR 156 moved it here).
  4. Export and the install hint after Q98 and Q97.
- **Spec/ADR:** a Phase 5 ADR (the page's lifecycle on the phone), measured first; OQ-19 decided; [UI-40] and [SYNC-14] amended; [EXP-01]/[UI-23] if the phone's export differs.
- **Guard:** a runner test: a job held while hidden longer than the watchdog isn't a fault; a store test with a fake clock that jumps over the watchdog while hidden; a Playwright test that hides the page (`page.evaluate` dispatching `visibilitychange`), reloads and expects the draft; an end-to-end check of the export on WebKit.
- **Lesson:** none.

#### R-212 This device's state is read once at start and written whole, so two windows overwrite each other (suspicion)
- **Status:** done, 2026-10-21 (Q99 under delegation: two windows are meant to work, D26; ADR 167): `connectionFor(sync)` in `relay.ts` is the one rule, and the app's connection only follows it (`follow`, idempotent); `LocalState.onChange` (Evolu: a subscribed query on `_ui`, which keeps no history for the change counter) tells every window, which re-reads the sync value, the label and the theme in a queued job that writes nothing; a collapse writes one task's change (`setCollapsed`, core). Tests: `relay.test.ts`, `local-state.test.ts`, two stores on one local state in `sync.test.ts` (pause, resume, removal, a rename), and two tabs in `sync-status.spec.ts` (Chromium: fails with the adapter's signal removed).
- **Reviewers:** A-22.
- **Severity:** minor (**suspicion**; depends on Q99). A Phase 4 defect if two windows are meant to work.
- **Evidence:** `collapsed` is read once (`apps/app/src/store.ts:92`) and written as the whole array (`apps/app/src/state/loading.ts:90-95`). The relay and pause are read at open (`apps/app/src/storage.ts:19-20`) and mirrored in `state.sync` (`apps/app/src/state/sync.ts:149-165`). LocalState is the shared `_ui` table (`packages/storage/src/evolu/adapter.ts:93-102`): in a second window of the web app, a collapse drops the first window's collapses, and a pause in one window isn't seen by the other, which keeps syncing. "Whether to connect" is decided twice: `storage.ts:22` (`relay && !paused`) and `state/sync.ts:89`, `:150-152`.
- **Canonical:** one rule `connectionFor(relay, paused)` beside the connection (reading R-181's one value); one row per collapsed task if two windows are supported (§4 rule 2's local twin).
- **Migration:** after Q99.
- **Spec/ADR:** depends on Q99.
- **Guard:** depends on Q99.
- **Lesson:** lesson 6 and §4 rule 2, applied to local state.

---

## 3. Open questions for the owner

Each names the reviewer question(s) it came from. Recommendations are the reviewers'.

**About what Phase 4 built:**

68. **One write per slot (R-126; C's 1).** Should an operation ever write the same slot twice in one step? Recommended: no; each operation computes a slot's final value once, and `Tx`'s tx-aware reads stay only for block moves and a new task's rules. The alternative, every read through `Tx`, is larger.
69. **Property values by id (R-127; Q-A1, Q-U4).** Amend ADR 138's choice of the key and ADR 125 decision 2, so `task.setProperty` from the panes and the pickers names the property by id, and the key stays only for text typed by a person or the agent (whose `props` stay by key)? Recommended: yes.
70. **What a typed number is (R-130; C's 3).** Is `1e3`, `0x10` or `.5` a number when typed into a number field or quick entry? Recommended: no, the filter grammar's form only ([PROP-20]).
71. **The rule editor's words (R-133; Q-U3).** Should it say "Not a number" like the pane ([PROP-20]'s "read and shown the same way everywhere")? Recommended: yes; the alternative is to state the rule wording in [DROP-06].
72. **A failed write Evolu may have stored (R-141; C's 2).** When Evolu reports a failed write it may in fact have stored (`Shared.js:1603-1609`: a replay after leader replacement), does the app say "couldn't save" (rejecting the command) or show only the storage banner? Today it shows the banner after the watchdog's timeout.
73. **Dialogs as "a question" (R-146; Q-A2).** Do the sync dialog, Add a device and the remove-sync question count as "a question" in [CMD-28]? If so, keys pressed before one opens are dropped, and a queued Esc closes the dialog, not Settings behind it.
74. **Where a view save's repair is decided (R-147; Q-A5).** By core at write time, from the row as stored (an amendment to ADR 126)?
75. **"Save as view" as a command (R-148; Q-U2).** Should it become one (say `view.saveQuickFilter`, in the palette while a quick filter is on, no key)? Recommended: yes; the fixed point asks for it.
76. **Alt-click (R-154; Q-U5).** Should an Alt-click count as a plain click for [UI-55] (narrowing a selection) and for [UI-69] (opening the editor)? Today the two differ. Recommended: one rule, Alt ignored, as the selection rule does.
77. **Spec-worded labels (R-156; Q-U1).** Does §3's "Spec-worded text lives in core" cover labels the spec quotes ("Restore built-in views", "Show tasks"), or only messages that report a state? Recommended: messages only; labels stay in the component that draws them.
78. **The plain button's height (R-157; Q-U6).** One height, 36px (as Settings → Views and Tags and `ConfirmButton` have), with the Trash row's small one as a second token?
79. **Drawn or stored order (R-175; S's 1).** In a field-sorted view, do Tab, ⇧Tab and moving several tasks follow the order the list draws (the spec's wording) or the stored sibling order (the code)?
80. **Depth (R-179; S's 2).** [TREE-01]: "unlimited depth", or "up to 256" as [TREE-08] and the code say?
81. **ADR 131 decision 1 (R-180; S's 11).** Does it mean the `completeTasks` operation itself, or only the same question? This decides whether the drop calls the operation or the helper is shared.
82. **Start unpaused (R-181; S's 3).** Should *Start syncing* and *Join* always begin unpaused, so the relay and the pause become one local value?
83. **The sync dot (R-182; S's 4).** [UI-76]: may the tooltip and accessible name be the other cue for *Syncing* versus *Synced*, or should the dot change shape?
84. **A §1 check in `docs:check` (R-186; S's 10).** Should `docs:check` check §1's entry points against the files each row names? A new check needs a yes (rule 11); today's run found four mismatches.
85. **The dev server's allowed hosts (R-189; Q-A4).** From an environment variable, with the Tailscale value in `docs/process.md`?
86. **The coverage map (R-194; T's 1).** Recording it on every full run costs about 0.6 s per Chromium test (≈155 s summed, ≈40 s wall, growing). Record it only when the map is older than N commits, or on a schedule? A fresher map chooses better; measure first.
87. **The test relay (R-196; T's 2).** Should the sync and chaos tests run on `@evolu/nodejs`'s `createRelay`, the code that ships, with `hold()` as a proxy in front, or keep the adapted copy with a test that the pinned versions agree? This revisits ADR 049 decision 4 now that `infra/relay` installs `@evolu/nodejs`.
88. **E2E duplicates (R-192; T's 4).** May the e2e tests that enumerate cases be cut to one wiring case each, when a unit test names every case? It deletes `list-cursor.spec.ts` and trims about ten tests; §2's rule as written, but it removes tests the owner may have asked for.
89. **Browser-independent tests (R-192; T's 5, optional).** About 40 e2e tests touch no keyboard, focus, layout or clipboard (≈5% of e2e). Run them in Chromium only? The saving is small.
90. **Today across time zones (R-203; C's 4).** Should Today follow the device into a new time zone while the app stays open? [DATA-03] reads as yes.

**About the phone (Phase 5 scope):**

91. **The phone's screens (R-204; Q-U7).** Are the phone's screens ([UI-24]) the same components in another `AppShell` arrangement, or their own components over the same `logic/`? This decides where the layout seam goes. (Reviewer 5 recommends the same components, re-arranged.)
92. **The phone's test matrix (R-204; T's 3).** Does Phase 5 add a phone Playwright project (mobile WebKit, touch, narrow) and a phone-width snapshot set? Does it run the whole suite, or only tests tagged for the phone, in the full run? Up to +50% of e2e time if everything.
93. **Long-press (R-205, R-206, R-210; S's 6).** On the phone, does a long-press open the row's menu or start a drag ([UI-26])? Which of the two moves elsewhere?
94. **Selecting several tasks (R-207; S's 5).** A selection mode, long-press then taps, or not at all in v1?
95. **A touch path (R-209; S's 9).** Does CLAUDE.md's fixed point "every user action has a command and a keyboard path" gain "and a touch path on the phone"?
96. **Scanning *Add a device* (R-210; S's 7).** Does the phone scan the code in the app (camera on for `self` in [SYNC-22], a production decoder), or are the Camera app and a pasted text enough for v1?
97. **Install hint and Safari's 7 days (R-211; S's 8, OQ-19).** Does the web app tell a Safari-tab user to install it? If the installed app's storage turns out separate from the tab's, what happens to an account made in the tab?
98. **Export on the iPhone (R-211; Q-A6).** Is the share sheet acceptable as the export's way out, for [EXP-01] and *Export first*?
99. **Two windows (R-212; Q-A3).** Are two windows of the web app on one account meant to work at once (with sync on), or does [UI-73]'s "Another window … is holding your data" rule that out?
100. **The phone's read cost (C's 5, suspicion).** `tasks_v` is rebuilt as a recursive CTE for every read (`withTasksView`, `packages/core/src/query.ts:181-182`); `destinationsOf` runs one `matchingIds` per view (`packages/core/src/destinations.ts:30-36`); `queryTasks` runs two walks per call (`query.ts:246-253`). Should B-24's budget measure this on a phone-sized machine (10,000 tasks) before the phone work starts? Not measured.

**Added by the merge:**

101. **Phase 4's exit (all [Phase 5 scope] findings: R-204–R-211).** Do the eight Phase 5 scope findings block Phase 4's exit, or are they Phase 5's first work, with only their decisions (Q91–Q99) and R-205's `pointercancel` fix taken before Phase 5 starts? The reviewers' own orders put the code in Phase 5 and the decisions before it.

---

## 4. Suggested order of work

Findings marked **★** should be done, or decided, before Phase 5 starts. The owner wants every review finding fixed before Phase 4's exit (reviewer 1's note); Q101 decides whether that includes the Phase 5 scope findings.

**Step 0: decisions first (no code).** Q101 first, since it sets what "Phase 4's exit" means. Then the questions that block design: Q68, Q69, Q72, Q73, Q74, Q75 (Phase 4 defects); Q87 (the test relay); Q91–Q97 (Phase 5's spec). Each that changes behaviour gets an ADR first, per rule 9. Most others (Q70, Q71, Q76–Q86, Q88–Q90, Q98–Q100) can be answered when their finding comes up.

**Step 1: data and identity bugs (Phase 4 defects).**
- ★ **R-126** (Q68): one write per slot; the delta property test; the sweep. Independent, a data-loss bug on [AGENT-16]. **R-128**'s `changedOwnValues` can land with its sweep (same two writers). ★ **R-174** with it (same `changeTags` and `ListChange`).
- ★ **R-171** and ★ **R-172**, one unit (both in `afterRules`; one sweep of every path that writes own values after a move or a creation).
- ★ **R-173** (one line).
- ★ **R-127** (Q69, ADR amendments first): core's `PropertyArgs`, the app's picker and panes, ui's `PropertyField` in one unit (lesson 2); R-156's "Mixed"/"Add …" placeholders and R-136 touch the same files.

**Step 2: the store's start and its overlays.**
- ★ **R-145** then ★ **R-144**, one unit: layered construction, then start as the first job; the probe becomes the test.
- **R-146** (Q73), **R-147** (Q74, with or before B-19), **R-129** (touches B-19's module), **R-152**, **R-153**.

**Step 3: storage's edges.**
- **R-141** with B-17 (the same unit adds the storage error classes).
- ★ **R-142**, then ★ **R-203**: both before Phase 5; R-142's type change first, since the theme reader moves into core with it, and before any Phase 5 local state. **R-181** (Q82) inside R-142's catalogue.

**Step 4: tests and tooling.**
- ★ **R-163** (the guard: one parser, the forms, B-14). Small; rule 7 depends on it.
- ★ **R-195** (rows from elsewhere through `Tx`; widen `test-storage`). Small, sync-shaped.
- ★ **R-191** (step times; an honest per-test figure), then **R-193**, **R-192** (Q88, Q89), **R-194** (Q86, B-09), measured by it.
- ★ **R-196** after Q87.
- **R-164** → **R-167** → **R-199**; **R-166** → **R-165**; minor as their files are touched: **R-197**, **R-198**, **R-200**, **R-201**, **R-202**, **R-168**, **R-169**, **R-170**.

**Step 5: commands, words and looks.**
- ★ **R-148** (Q75) with **R-137** (the quick filter's composition in core; "Save as view" becomes a command over `savedQuickView`).
- ★ **R-138** (one platform reading, before the phone).
- **R-132** (key hints by declared key), then **R-158** (both change `ViewEditor.vue`).
- **R-156** (Q77), **R-134**, **R-133** (Q71), **R-135**, **R-136**, **R-139**, **R-140**, **R-160**, **R-161**, **R-162** (after a typed task row in core).

**Step 6: core consolidation.**
- **R-130** (Q70), **R-131**, **R-149**, **R-150**, **R-151**, **R-143**, **R-155** (do its command split before the phone adds touch commands).

**Step 7: spec and docs.**
- ★ **R-186**, one docs unit, so Phase 5 starts from docs that describe the code (Q84 for its guard); **R-185**'s two backlog lines with it.
- **R-175** (Q79), **R-176**, **R-177**, **R-178**, **R-179** (Q80), **R-180** (Q81), **R-182** (Q83), **R-183**, **R-184**, **R-187**, **R-188**, **R-189** (Q85), **R-190**.

**Step 8: the phone ([Phase 5 scope]; after Q101 says where they go).**
- ★ **R-210** first: the Phase 5 spec pass and its ADR, with Q91–Q97 answered. It decides the shape of R-204–R-209 and R-211.
- ★ **R-204**: the size tokens and stylelint rule (with **R-157**, Q78), the layout seam's ADR, the phone test project's skeleton.
- **R-154** (click intent in `logic/`) before the tap and long-press work, which extends it.
- ★ **R-205** (its `pointercancel` fix can go any time) and ★ **R-206** (Q93): one pointer-gesture owner; the menu's target pinned.
- ★ **R-207** (Q94), ★ **R-208** (check on the device first), **R-209** (Q95).
- ★ **R-211** (measure on the iPhone; Q97, Q98; B-24's budget with it), **R-212** (Q99). B-06 (the floating button) and B-23 (`theme-color`) are due here too.

### Dependencies at a glance
| Finding | Depends on |
|---|---|
| R-126 | Q68; with R-128's helper and R-174 |
| R-127 | Q69 (ADR 125/138 amendments); with R-136, R-156's placeholders |
| R-171, R-172 | each other (one unit) |
| R-144 | R-145 (construction order) |
| R-146, R-147 | Q73, Q74; R-147 overlaps B-19 |
| R-129 | B-19's module |
| R-141 | B-17 (the error class); Q72 |
| R-142 | before R-211's drafts and any Phase 5 local state; with R-181 (Q82) |
| R-212 | Q99; R-181's one value |
| R-148 | Q75; with R-137 |
| R-158 | after R-132 (same file) |
| R-162 | a typed task row in core |
| R-192, R-193, R-194 | R-191; Q88, Q89, Q86; R-194 with B-09 |
| R-196 | Q87 |
| R-167 | R-164; then R-199 |
| R-165 | R-166 (`testKey`) |
| R-175, R-179, R-180, R-182, R-189 | Q79, Q80, Q81, Q83, Q85 |
| R-186 | Q84 for its guard; with R-185 |
| R-204–R-209, R-211 | R-210 (the spec pass; Q91–Q97); Q101 for when |
| R-205, R-209 | R-154 (press logic); R-204's tokens and phone project |
| R-206 | Q93 and a device check |
| R-207 | Q94 |
| R-208 | a device check |
| R-209 | Q95; R-138 |
| R-211 | Q97, Q98; R-142; measurement on the iPhone; B-24 |

---

## Appendix: reviewer ids → R ids

| Reviewer id | R id | | Reviewer id | R id | | Reviewer id | R id |
|---|---|---|---|---|---|---|---|
| C-1 | R-126 | | U-1 | R-132 | | S-1 | R-171 |
| C-2 | R-141 | | U-2 | R-148 | | S-2 | R-172 |
| C-3 | R-142 | | U-3 | R-204 (layout, sizes), R-205 (drag), R-209 (pointer-only, hover, hit sizes) | | S-3 | R-173 |
| C-4 | R-203 | | U-4 | R-129 | | S-4 | R-175 |
| C-5 | R-128 | | U-5 | R-133 | | S-5 | R-176 |
| C-6 | R-130 | | U-6 | R-156 | | S-6 | R-177 |
| C-7 | R-131 | | U-7 | R-157 | | S-7 | R-178 |
| C-8 | R-149 | | U-8 | R-127 | | S-8 | R-179 |
| C-9 | R-150 | | U-9 | R-154 | | S-9 | R-180 |
| C-10 | R-155 | | U-10 | R-158 | | S-10 | R-181 |
| C-11 | R-143 | | U-11 | R-159 (`TOAST_MS` row: R-186) | | S-11 | R-182 |
| C-12 | R-151 | | T-1 | R-191 | | S-12 | R-183 |
| C-13 | R-186 | | T-2 | R-192 | | S-13 | R-184 |
| A-1 | R-127 | | T-3 | R-193 | | S-14 | R-185 |
| A-2 | R-134 | | T-4 | R-194 | | S-15 | R-186 |
| A-3 | R-135 | | T-5 | R-195 | | S-16 | R-186 |
| A-4 | R-136 | | T-6 | R-197 | | S-17 | R-186 (local-keys row: R-142) |
| A-5 | R-137 | | T-7 | R-198 | | S-18 | R-186 |
| A-6 | R-138 | | T-8 | R-196 | | S-19 | R-198 |
| A-7 | R-139 | | T-9 | R-199 | | S-20 | R-187 |
| A-8 | R-140 | | T-10 | R-200 | | S-21 | R-174 |
| A-9 | R-144 | | T-11 | R-201 | | S-22 | R-188 |
| A-10 | R-145 | | T-12 | R-204 | | S-23 | R-189 |
| A-11 | R-146 | | T-13 | R-202 | | S-24 | R-190 |
| A-12 | R-147 | | T-14 | R-163 | | S-25 | R-204 |
| A-13 | R-152 | | T-15 | R-164 | | S-26 | R-205 |
| A-14 | R-153 | | T-16 | R-165 | | S-27 | R-206 |
| A-15 | R-160 | | T-17 | R-166 | | S-28 | R-207 |
| A-16 | R-161 | | T-18 | R-167 | | S-29 | R-208 |
| A-17 | R-162 | | T-19 | R-168 | | S-30 | R-209 |
| A-18 | R-156 | | T-20 | R-169 | | S-31 | R-210 |
| A-19 | R-189 | | T-21 | R-170 | | S-32 | R-211 |
| A-20 | R-211 | | | | | | |
| A-21 | R-211 | | | | | | |
| A-22 | R-212 | | | | | | |

Questions: reviewer 1's 1–5 → Q68, Q72, Q70, Q90, Q100; reviewer 2's Q-A1–Q-A6 → Q69, Q73, Q99, Q85, Q74, Q98; reviewer 3's Q-U1–Q-U7 → Q77, Q75, Q71, Q69, Q76, Q78, Q91; reviewer 4's 1–5 → Q86, Q87, Q92, Q88, Q89; reviewer 5's 1–11 → Q79, Q80, Q82, Q83, Q94, Q93, Q96, Q97, Q95, Q84, Q81. Q101 was added by the merge.
