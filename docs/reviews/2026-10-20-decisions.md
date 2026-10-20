# Decisions on the architecture review's open questions, 2026-10-20

This file works out the open questions in [2026-10-20-architecture-review.md](2026-10-20-architecture-review.md) (section 3). Each answer covers:
- the exact question to ask;
- what the question is about;
- what the code and spec do today, with file:line evidence;
- the options, with their pros and cons;
- the recommendation;
- why it was chosen;
- what it changes: spec IDs, ADRs, review findings and tests.

Line numbers refer to 91f175e5 (HEAD when this was written, one commit after the review's 0c71825e: R-126's fix), each re-checked there. Question ids continue the 2026-10-16 numbering (Q36–Q67), so they stay unique.

Recommendations are what is architecturally right, not the least work. Where the spec is silent and the answer is a product choice, the section says so and marks the recommendation "the owner's call".

## Status

- Written 2026-10-20. **Asked one by one in conversation, 2026-10-20, with the exact questions** (the owner's answers, as chosen):
  - the recommendation: Q68, Q69, Q70 (the filter's form only), Q71, Q72, Q73, Q74, Q75 (a command, no key), Q76, Q77 (option c), Q79 (the drawn order; "above" is the nearest task drawn above at its level, in the same group), Q80, Q81, Q82 (one value; a joined account opens unpaused), Q84, Q85, Q86 (measure, then record when ≥ 10 commits old), Q87, Q88 (the three asked-for checks move into the screens' specs), Q90, Q97 (a line in Settings → Data in an iOS Safari tab; the sync-before-installing words if the iPhone check shows separate storage);
  - **not** the recommendation: **Q89, WebKit only, now**: the e2e tests that need no particular browser run in WebKit alone (the Mac app's and the iPhone's engine);
  - after a render on the owner's screen (36/30 px buttons in context; four dot shapes, in colour and in grey): **Q78** (a), 36 px with the row buttons at 30 px, two tokens; **Q83** a ring with a dot in it for *Syncing* (not animated).
  - **Open:** none of Q68–Q90, Q97. Each decision that changes behaviour gets its ADR before its code (rule 9), as `accepted (by owner, 2026-10-20, in conversation)` for the points settled here.
- **Decided:** Q101 (the owner, 2026-10-20, in conversation): the eight [Phase 5 scope] findings (R-204–R-211) are Phase 5's first work, not part of Phase 4's exit; two parts come out of them and are fixed now: R-205's `pointercancel` stale-press bug, and OQ-19's decision (Q97).
- **Worked out here, to ask:** Q68–Q90 and Q97.
- **Deferred to Phase 5's start:** Q91–Q96 and Q98–Q100 (listed below, no analysis).
- **R-126 was fixed today** (91f175e5): `ListChange` carries add and remove together, written once, and `tx.ts`'s header states the rule. Q68 now asks only whether that rule should be enforced.
- Each decision still needs its ADR before code, per the owner's rule. The ADRs are grouped under "ADRs to write". An ADR may record a decision as `accepted (by owner, <date>, in conversation)` only for points the owner settled; anything it adds beyond that is `proposed` until the owner sees it.

## Decisions at a glance

"Blocks" names the findings that wait on the answer; ★ marks a finding to do, or decide, before Phase 5 starts. "Ask" is the suggested order (below).

| Q | Topic | Recommendation | Blocks | Ask |
|---|---|---|---|---|
| Q68 | One write per slot, enforced? | `Tx` refuses a second, different write to one row's column in a step, in every build; one named re-plan for `rekeyTwins`; `writeInForm` fixed to write once | ★ R-126's guard (the fix landed; the guard didn't) | 1 |
| Q69 | Task property values by id | `task.setProperty` from the panes and pickers takes the id; keys only for typed text (filters, quick entry, the agent's `props`); ADR 138 and ADR 125 d2 amended | ★ R-127 (with R-136, R-156's placeholders) | 2 |
| Q70 | What a typed number is | the filter grammar's form only, one `parseNumber` in filter shared by the codec (which forms: the owner's call) | R-130 | 15 |
| Q71 | The rule editor's words | the readers' own words ([PROP-20] as written); yes/no gets its own `notAValue` wording (exact words: the owner's call) | R-133 | 16 |
| Q72 | A failed write Evolu may have stored | the adapter rejects; the command ends at once with only the storage banner (no toast, no undo step); the agent hears "may not have been stored" | R-141 | 8 |
| Q73 | Dialogs as "a question" ([CMD-28]) | yes: every modal dialog; one derived overlay list feeds Esc, the queue's drop rule and App.vue's scopes | R-146 | 9 |
| Q74 | Where a view save's repair is decided | core, at write time, from the row as stored; `changedFields` returns only the diff | R-147 (with B-19) | 10 |
| Q75 | "Save as view" as a command | yes: `view.saveQuickFilter`, in the palette while a quick filter is on, no key (a key: the owner's call) | ★ R-148 (its "Save as view" part), R-137 | 5 |
| Q76 | Alt-click | Alt ignored in both "plain click" rules, one rule in R-154's `click-intent.ts` | R-154 | 17 |
| Q77 | Spec-worded labels | messages in core; a control that runs a command takes its label from the command's title; other labels stay in their component, written once | R-156 | 18 |
| Q78 | The plain button's height | one `.button` at `--control-h` 36px, `--control-h-small` 30px for dense rows, after a render (the owner's call: visual) | R-157 (with R-204's tokens) | 22 |
| Q79 | Drawn or stored order | the drawn order, as the spec says; "the task above" across a hidden sibling or a group: the owner's call | R-175 | 12 |
| Q80 | Depth | "up to 256 levels"; a move, indent or import deeper is refused | R-179 (its [TREE-01] item) | 13 |
| Q81 | ADR 131 decision 1 | one shared completion question used by `completeTasks` and the drop; ADR 131's text corrected | R-180 | 14 |
| Q82 | Start unpaused | the relay and the pause one value `{ relay, paused } \| null`; Start and Join write it unpaused (a joined account paused before: the owner's call, recommended unpaused) | R-181 (inside ★ R-142's catalogue), R-212 | 11 |
| Q83 | The sync dot | a shape for *Syncing*, not animated, picked from renders (the owner's call: visual) | R-182 | 23 |
| Q84 | A §1 check in `docs:check` | yes: a §1 entry-point name must be declared in a file its row names | ★ R-186's guard | 6 |
| Q85 | The dev server's allowed hosts | `CINNABAR_DEV_HOSTS`, empty by default; the owner's value in `docs/process.md` | R-189 | 19 |
| Q86 | The coverage map | measure first; if the cost is real, record when the map is ≥ 10 commits old (half `MAX_MAP_AGE`) | R-194 (after ★ R-191) | 20 |
| Q87 | The test relay | Evolu's real `createRelay`, `hold()` in a proxy, the version held to `infra/relay`'s by a test | ★ R-196 | 4 |
| Q88 | E2E duplicates | yes, case by case against a named unit test; the owner's three asked-for checks move into the screens' specs (the owner's call) | R-192 | 21 |
| Q89 | Browser-independent tests | no; keep both browsers, fold into Q92 at Phase 5's start (if the saving is wanted now: WebKit only) | R-192 (optional part) | 21 (with Q88) |
| Q90 | Today across time zones | follow the device's zone live; the clock reads the zone per call; a zone change refreshes as a new day | ★ R-203 | 3 |
| Q97 | Install hint, Safari's 7 days | a line in Settings → Data in an iOS Safari tab only, no prompt; if Home Screen storage proves separate, it says to sync or export before installing; measure on the iPhone first (the owner's call: product) | ★ R-211 (its install-hint part), ★ R-186 (OQ-19's status) | 7 |
| Q101 | Phase 4's exit and the [Phase 5 scope] findings | **decided** (the owner, 2026-10-20): Phase 5's first work; R-205's `pointercancel` fix and Q97 now | R-204–R-211 | done |

### Suggested order to ask

The questions that unblock ★ findings first, in the order the review's §4 does their work; then the ones that block a design (step 0's list); then the rest as their finding comes up; the two visual ones last, since each needs a render on the owner's screen.

1. **Q68** (R-126's guard: the fix is in, so the guard can land next).
2. **Q69** (★ R-127, step 1's structural bug).
3. **Q90** (★ R-203).
4. **Q87** (★ R-196; Phase 4's exit evidence runs on it).
5. **Q75** (★ R-148).
6. **Q84** (★ R-186's guard).
7. **Q97** (★ R-211's part fixed now, under Q101).
8. **Q72**, 9. **Q73**, 10. **Q74** (step 0's design blockers).
11. **Q82** (lands inside ★ R-142's catalogue).
12. **Q79**, 13. **Q80**, 14. **Q81** (spec agreement).
15. **Q70**, 16. **Q71**, 17. **Q76**, 18. **Q77**, 19. **Q85**, 20. **Q86** (after a measurement), 21. **Q88** and **Q89** together.
22. **Q78**, 23. **Q83** (each after a render).

## ADRs to write

Each comes before the code it governs, once its question is answered.

| ADR | Covers | Amends |
|---|---|---|
| One write per slot, enforced in `Tx` | Q68; R-126's guard | ADR 081 decision 3 (where `Tx.written` came from), or a short ADR; `tx.ts`'s header points to it |
| Task property values by id | Q69; R-127 | ADR 138 (its choice of the key), ADR 125 decision 2 |
| A write storage reports as failed | Q72; R-141 | ADR 052; [UI-73], `agent-api.md` |
| A view save repairs from the stored row | Q74; R-147 | ADR 126 (its 2026-10-17 "Built later" note) |
| Block moves and indent follow the drawn order | Q79; R-175 | ADR 081 decision 5; [CMD-08], [CMD-11], [TREE-06] |
| The relay and the pause are one value | Q82; R-181 | ADR 145; [UI-23] |
| Every sync state has its own shape | Q83; R-182 | ADR 143 decision 1; [UI-76] |
| `docs:check` holds §1's entry points | Q84; R-186 | ADR 133 (a new check is the owner's yes, rule 11, ADR 046 decision 8) |
| The sync tests run on the shipped relay | Q87; R-196 | ADR 049 decision 4 and its context; ADR 156's "Where this lives" |
| The device's zone is read live | Q90; R-203 | a line in ADR 073; [DATA-03] |
| Safari's 7-day rule and the install hint | Q97; R-211, OQ-19 | ADR 148, ADR 016; [UI-40], [UI-39], [SYNC-14]; closes OQ-19 |
| When the coverage map is recorded (only if Q86 changes it) | Q86; R-194 | ADR 042 decision 2's mechanism, now `docs/process.md` (ADR 134) |

No new ADR is needed for:
- Q70: a line in ADR 071 at most; [PROP-20].
- Q71, Q76: spec lines at most ([PROP-20]; [UI-69]).
- Q73: [CMD-28]; a line in ADR 102 that the key scopes and Esc's order come from one list.
- Q75: [UI-59]; ADR 101's scope line comes with R-148's other controls.
- Q77: §3's row in `docs/architecture.md`.
- Q78: a line in ADR 132's list of shared classes, and the tokens.
- Q80: [TREE-01] (or a line in ADR 086).
- Q81: ADR 131 decision 1's text corrected.
- Q85: the open-source fixed point already decides it.
- Q88, Q89: a reviewer item in `docs/reviews/commit-review.md`; a line in `docs/process.md` only if Q89 chooses WebKit only.

## Deferred to Phase 5's start

Asked with R-210's spec pass, when Phase 5 starts (Q101):
- **Q91.** The phone's screens: the same components in another `AppShell` arrangement, or their own over the same `logic/`? (R-204)
- **Q92.** The phone's test matrix: a phone Playwright project and snapshot set, and does it run everything? (R-204)
- **Q93.** Long-press: the row's menu or a drag, and where the other goes? (R-205, R-206, R-210)
- **Q94.** Selecting several tasks by touch: a selection mode, long-press then taps, or not in v1? (R-207)
- **Q95.** Does the fixed point gain "and a touch path on the phone"? (R-209)
- **Q96.** Scanning *Add a device*: in the app, or the Camera app and pasted text for v1? (R-210)
- **Q98.** The share sheet as the export's way out on the iPhone? (R-211)
- **Q99.** Two windows of the web app on one account at once? (R-212)
- **Q100.** Measure the read cost (`tasks_v`, `destinationsOf`, `queryTasks`) on a phone-sized machine before the phone work? (B-24)

---

## The decisions in full

### Q101. Do the [Phase 5 scope] findings block Phase 4's exit?

**The question.** Do the eight Phase 5 scope findings (R-204–R-211) block Phase 4's exit, or are they Phase 5's first work?

**Decision (owner, 2026-10-20, in conversation).** The eight [Phase 5 scope] findings (R-204–R-211) are Phase 5's first work, not part of Phase 4's exit; two parts come out of them and are fixed now: R-205's `pointercancel` stale-press bug, and OQ-19's decision (Q97).

**What it changes.**
- **Phase 4's exit:** every finding R-126–R-203 and R-212, with Q68–Q90 answered; R-205's `pointercancel` fix (`packages/ui/src/components/TaskList.vue:226` releases a press only on `pointerup`); Q97 decided and its ADR written.
- **Phase 5's start:** R-210's spec pass with Q91–Q96 and Q98–Q100, then R-204–R-211.
- **Docs:** `docs/progress.md` and the review's §4 step 8 say so; R-205's finding is split (its bug now, the rest in Phase 5).

---

### Q68. Should `Tx` enforce "one write per slot"?

**The question.** Now that R-126 is fixed, should `Tx` refuse a step that writes one row's column a second time with a different value (a), should only the tests check it (b), or should the rule stay a comment in `tx.ts` (c)?

**What it's about.** R-126 lost an option because one step wrote a slot twice: the add wrote it, then the remove, planned from a read that didn't see the add, wrote over it. The fix (91f175e5) makes the delta one change, written once, and `tx.ts`'s header now states the rule. Nothing stops the next operation that composes two writers from doing it again; the agent (Phase 6) will compose them from outside input.

**Today.**
- The rule, as a comment: `packages/core/src/tx.ts:5-9`: reads see the stored rows as the step began; "an operation decides each value once, from what it read, and writes it once"; only `siblingsOf` (block moves, ADR 081) and `liveOptions`/`clearPropValue` lay `written()` over storage.
- `Tx` already keeps what each step has written per row (`pending`, `tx.ts:72`; merged in `write`, `:87-93`) and compares each new value with the row as read plus the step's earlier writes (`changed`, `:151-162`, the merge at `:154`). So a second write with a different value is visible to `Tx` at the moment it is made; a second write with the same value is dropped as "no change" (`:157`).
- The fix: `ListChange` is a delta or a toggle, never both (`packages/core/src/operations/tasks.ts`; exclusive since effcfc57, R-174), applied in one step by `listAfter` (`:159-163`); `updateTask` hands each list its whole delta (`:240-251`, the deltas at `:246-250`). Its test: `operations/tasks.test.ts:290-299`.
- Writes of one slot twice that exist at HEAD:
  - `completeTasks` may write a descendant's completion twice, with the same value (the review's sweep, R-126's status line). Harmless, and invisible to (a) since `changed` drops it.
  - `rekeyTwins` (`packages/core/src/ordering.ts:131-140`) re-keys siblings inside a step that may already have placed one of them (a block move, ADR 081 decision 3). Different values, on purpose. In practice rare: keys carry an id-derived suffix (ADR 081 decision 2).
  - `writeInForm` (`packages/core/src/operations/properties.ts:198-208`): for a type that isn't a multi-select it calls `writeOptionRows(…, [])`, whose `clearPropValue` (`packages/core/src/task-options.ts:53-59`) sets `task_prop.value` to null, then upserts the same row's `value` with the converted one. A second write with a different value, not planned: the clear and the write each decide from their own read.
  - `liveOptions`' comment says "a step may write one value twice, as a new task's rules do" (`task-options.ts:18-21`). It dates from 2026-10-12 (9639bb15); since R-56 (81006510, 2026-10-17) a new task's rules are folded into its values by `afterRules` before `createTaskTx` writes each property once (`packages/core/src/views.ts:378-386`, `packages/core/src/tasks.ts:117-118`). No caller writing one task's options twice was found by reading; the comment looks stale.
- The class's other shape is not a double write: R-171's move clears own flags and the flag writes after it, planned from the read before the move, skip writing them back (`views.ts:270-277`). A double-write check can't see a write that never happens.
- R-126's guard proposal: "a `Tx` debug assertion in `testCore`" with declared exceptions (`docs/reviews/2026-10-20-architecture-review.md:113`). `testCore` is `packages/core/src/testing.ts:90`.

**Options.**
1. **(a) `Tx` refuses it, in every build.** A write to a column this step already wrote, with a different value, throws a programming error (not a `CoreError`: nothing the person can do differently), unless the write is declared a re-plan by one named method or option (say `tx.update(…, { replan: true })`), which only `rekeyTwins` uses. `writeInForm` is changed to decide `task_prop` once. The stale comment in `task-options.ts` goes.
   - Pro: a guard in the type that owns writes (rule 4's order: closer to a type than a test); it holds for the agent's Node replica too, where inputs come from outside and no test enumerated them.
   - Pro: a lost write becomes a refused command ("Couldn't finish …", nothing written), not silent data loss (rule 6).
   - Pro: cheap: one lookup in a map `Tx` already keeps; the exception is named, so a reviewer sees every planned re-write.
   - Con: a command that tripped it in use fails where today it might have "worked" (with lost data); the first run of the full suite must find every tripping path before it lands.
   - Con: it catches only the double write, not R-171's missed write.
2. **(b) The same check, only under `testCore`.**
   - Pro: no change in production behaviour.
   - Con: covers only what tests drive; the agent's input is exactly what tests don't enumerate. A guard that is off where the risk is.
3. **(c) The comment only, and the reviewer's eye.**
   - Pro: nothing to build.
   - Con: the last data-loss bug of this class was found by an architecture review, not by a review of the unit; rule 4 says a lesson doesn't close on a note.
4. **Every read through `Tx` (`tx.query` laying `written()` over every read).** Considered and not offered: larger, every SQL read must be routed, and it hides the plan-once rule instead of enforcing it (R-126's canonical says so).

**Recommendation.** (a): `Tx` refuses a second, different write to one slot in a step, with one named re-plan for `rekeyTwins`; `writeInForm` decides `task_prop` once; R-171's missed-write shape is guarded by its own property test (`matches` after the write).

**Why.** The rule is now stated, and `Tx` already holds everything needed to check it at the moment it breaks. A test-only check would be off on the agent's path, the one place R-126 actually lost data. (a) also surfaced one unplanned double write (`writeInForm`) while this was worked out, which is the guard doing its job.

**What it changes.**
- **Spec:** none.
- **ADR:** a short ADR (or an amendment to ADR 081 decision 3, which introduced `Tx.written`): one write per slot per step, enforced in `Tx`; the named re-plan and its one user. `tx.ts`'s header points to it.
- **Findings:** closes R-126's guard (its status names Q68); `writeInForm`'s double write is a new instance to fix in the same unit (sweep: every `…Tx` writer pair in one step); R-171 keeps its own guard.
- **Tests:** a `Tx` unit test (a second different write throws; the same value passes; a declared re-plan passes); `ordering.test.ts`' twin tests still pass; a type-change test for `writeInForm` (a select's value converted to text writes `task_prop.value` once); the full suite run once with the check on, before it lands, and every trip named in the commit's `Sweep:`.

---

### Q69. Task property values: by id or by key

**The question.** Should `task.setProperty`, when it comes from the panes and the pickers, name the property by its id instead of its key, so keys stay only for text a person or the agent types (amending ADR 138 and ADR 125 decision 2)?

**What it's about.** Q37 (ADR 125) moved the commands that act on a property *definition* to ids. Setting a *value* on a task still goes by key, everywhere. The picker holds a key for as long as it is open, the panes key their rows and emit keys, and core resolves the key when the command runs. A key can change under sync (a rename), and two live properties can share a key until the repair runs ([DATA-39]).

**Today.**
- Core: `PropertyArgs = { key: string; value } | { key: string; toggle } | { key: string } | undefined` (`packages/core/src/commands/args.ts:21`), for `'task.setProperty'` (`:49`). The command writes by key (`packages/core/src/commands/defaults.ts:265-273`: `changeOption(… key: args.key …)`, `updateSelection(… { props: { [args.key]: args.value } })`); `P` opens the picker with a key (`keyForP`, `:32`, `:262`).
- The picker holds a key: items carry `value: x.key` (`apps/app/src/state/pickers.ts:153`); `state.picker = { kind: 'property-value', key: value, … }` (`:252`); resolved later by key against whatever schema has loaded (`:155`, `:255`); written with `task.setProperty { key: prop.key }` (`:184`, `:193`).
- The panes: `apps/app/src/state/panes.ts:48`, `:83` give each field its key; `PropertyField` has `key: string` and no id (`packages/ui/src/components/PropertyEditor.vue:10-11`); the lists are keyed by key (`DetailPane.vue:119`, `BulkPane.vue:66`) and emit keys (`DetailPane.vue:40`, `:120`; `BulkPane.vue:40`, `:71`); `App.vue:406`, `:416` run `task.setProperty { key, value }`; `PropertyEditor.vue:65` passes `{ key: field.key }`. Settings → Properties, by contrast, is keyed by id (`PropertySettings.vue:111`).
- The ADRs: ADR 138 chose the key so "a `P` moved while the picker is open doesn't send them to another property" (`docs/adr/138-typed-command-arguments-and-changed-patches.md:32`); ADR 125 decision 2 lists `task.setProperty` among the places "where a key is what the person types" (`docs/adr/125-property-commands-by-id.md:14`). In the panes and pickers nobody types a key.
- The guard: `property-command-by-key` looks only at `commands/properties.ts` and `commands/settings.ts` (`scripts/arch/signatures.ts:476`); `PropertyArgs` lives in `args.ts`.
- Effect (R-127): a rename from another device while a picker or field is open makes the write fail ("There's no property …") and the value is lost, or the picker closes (`App.vue:55-57`); with two live properties sharing a key, the value lands on whichever owns the key at write time.

**Options.**
1. **Ids from the panes and the pickers; keys only for typed text.** `PropertyArgs` takes `id: PropId`; the picker holds the id (`P` opens with `propertyForP(schema).id`); `PropertyField` gets `id: PropId`, lists are keyed and emit by id; the toast names the property by its current name. Filters, quick entry and the agent's `props` keep keys, through `propertyByKey`.
   - Pro: identity is an id (§4 rule 5), as for definitions, tasks and views; a rename or a shared key can't move the write. ADR 138's own reason (the picker must stay on its property) is met better by an id than by a key.
   - Pro: the type guards it: a `string` key no longer compiles in `PropertyArgs` or `PropertyField`.
   - Con: one unit across core, app and ui (lesson 2); tests that pass keys change.
2. **`PropertyArgs` takes `{ id } | { key }`.**
   - Pro: callers move one by one.
   - Con: two ways for one job; nothing makes the panes pick the right one; only worth it if some path can't know the id, and none was found.
3. **Keep keys; resolve the id when the picker opens and check it again at the pick.**
   - Pro: core unchanged.
   - Con: the command still runs later in the queue, by key: the race moves, it doesn't go (Q37's option 2, rejected for the same reason).
4. **As now.**
   - Con: a value can be written to the wrong property, or lost, under sync.

**Recommendation.** Option 1, with ADR 138 and ADR 125 decision 2 amended.

**Why.** It is Q37's decision applied to the commonest property write. Every path that sets a value from the UI already has the property object in hand, so the id is free; only typed text has nothing but a key. The owner settled the principle in Q37; this is the part R-113 didn't reach.

**What it changes.**
- **Spec:** none needed (no spec line says values are set by key); a line in [PROP-23] if the owner wants `P` stated by id.
- **ADR:** amendments to ADR 138 (the key for `task.setProperty`) and ADR 125 decision 2 (`task.setProperty` leaves the list of key users; filters, quick entry and the agent's `props` stay).
- **Findings:** R-127 ★; with R-136 (the app's own lookups) and R-156's "Mixed"/"Add …" placeholders, which touch the same files.
- **Tests:** core: two live properties share a key, `task.setProperty { id }` sets the one named; app: a picker open on a property, a rename synced in, the pick lands on that property (fails today); a two-replica case in `tests/sync/`; the signature `property-command-by-key` widened to `commands/**` (with `args.ts`) and ui's `components/**`.

---

### Q70. What a typed number is

**The question.** When a number is typed into a number field, the property picker or quick entry, should only the filter grammar's form count (`12`, `-3`, `2.5`) (a), or everything JavaScript's `Number()` reads, `1e3`, `0x10` and `.5` included (b)?

**What it's about.** [PROP-20] promises one reader for a value everywhere. Numbers have two: the value codec (panes, picker, quick entry) uses `Number()`, and the filter grammar has its own rule. So `/estimate 0x10` in quick entry stores 16, while the filter `estimate = 0x10` doesn't parse.

**Today.**
- The codec: `number: (t) => (t !== '' && Number.isFinite(Number(t)) ? Number(t) : undefined)` (`packages/core/src/values.ts:35`), after a trim (`:49`). It reads `0x10` → 16, `0b101` → 5, `0o7` → 7, `1e3` → 1000, `.5` → 0.5, `1.` → 1, `+5` → 5.
- The grammar: `Number = "-"? [0-9]+ ("." [0-9]+)?` (`packages/filter/src/grammar.peggy:123-124`), not exported.
- Quick entry reads through the codec (`packages/core/src/quick-entry.ts:150`).
- [PROP-20] (`docs/spec/properties.md:15`): "a number must be a number"; it says nothing of the form. Filter owns literal syntax (`packages/filter/src/literals.ts:1-3`, ADR 071).

**Options.**
1. **(a) The grammar's form everywhere.** Filter exports `parseNumber(text)`, the grammar's rule; the grammar's action and the codec both call it.
   - Pro: one rule, owned where literal syntax is owned; what you can type in a field you can also filter on.
   - Pro: hex, binary, octal and exponents are programmer forms; nobody means `0x10` as an estimate.
   - Con: `.5`, `1.` and `+5` stop being numbers in the panes ("Not a number"); `0.5` must be typed.
2. **(b) `Number()`'s forms everywhere,** the grammar widened to match.
   - Pro: nothing typed today stops working.
   - Con: the filter language gains `0x10` and `1e3`, which the app never writes and a person reading a filter wouldn't expect; the grammar must reproduce JavaScript's rules.
3. **(c) A form chosen for people:** the grammar's, plus a leading `+` and `.5`, owned by filter and used by both.
   - Pro: the forms a person might plausibly type.
   - Con: a choice of forms the spec doesn't make; more grammar for little gain.

**Recommendation.** (a): one reader, the grammar's form (the owner's call on which forms count, since [PROP-20] doesn't list them; the one-reader part follows from [PROP-20] as written).

**Why.** [PROP-20] already requires one reader; the only open point is its form, and the narrow form is the one filter already owns and the app already writes. Widening the filter language to match `Number()` would import JavaScript's quirks into a user-facing syntax.

**What it changes.**
- **Spec:** [PROP-20]: a number is typed as digits, with an optional `-` and decimal part, as in a filter ([FILT-…] for numbers, if one is added).
- **ADR:** none (ADR 071's owner, extended); a line in ADR 071 if the owner wants it recorded.
- **Findings:** R-130.
- **Tests:** a property test in `values.test.ts`: for random strings, `parseValue({ type: 'number' }, s)` is defined exactly when the filter `n = s` parses; `parseNumber` round-trip against the grammar.

---

### Q71. The rule editor's words for a value it can't read

**The question.** Should a view's add rules say what the panes say for text that isn't a value ("Not a number", "Not a duration: 15m, 1h 30m…"), as [PROP-20] reads, or keep their own "Enter a …" prompts, with [DROP-06] stating them?

**What it's about.** [PROP-20] says a value is "read and shown the same way everywhere", and names "a view's add rules". The rule editor reads values through core's readers but words the errors itself. R-63 named this; its fix took only the duration example.

**Today.**
- `RULE_ERRORS` (`packages/ui/src/logic/editor.ts:66`): "Enter a number.", "Enter a duration: …", "Enter yes or no."; core's `notAValue` (`packages/core/src/values.ts:14-17`) says "Not a number", "Not a duration" (with the example), and "Not a value it can hold" for the rest.
- A date: the editor drops `readConditionValue`'s error and writes its own sentence (`editor.ts:85-87`); filter's validator says "needs a date (YYYY-MM-DD) or a relative date such as today or today+3d." (`packages/filter/src/validate.ts:69`).
- Also by hand: "Status is open or done." (`editor.ts:90`); `"${text}" is not an option of ${f.name}.` (`:94`, naming the field by `f.name`); "Enter a value." (`:80`, and `packages/ui/src/logic/builder.ts:93`); the placeholder "today, end_of_week…" (`packages/ui/src/components/ViewEditor.vue:239`).
- [PROP-20] (`docs/spec/properties.md:15`) lists "a view's add rules" among the places a value is read and shown the same way; [DROP-06] (`docs/spec/views.md:62`) says a rule must fit its field and names no wording.
- The guard `value-words` (`scripts/arch/signatures.ts:301`) catches "Not a …" written outside core, not "Enter a …".

**Options.**
1. **The readers' own words.** Number and duration from `notAValue`; a date from `readConditionValue`'s error; "not an option" from one sentence in core beside `findOption` (the picker needs it too), naming the property by its label; only "Enter a value." for an empty box stays, one constant shared with `builder.ts`.
   - Pro: what [PROP-20] says now; one place to change a message; the guard can then be widened.
   - Con: yes/no reads "Not a value it can hold", vaguer than "Enter yes or no." (see below).
2. **Keep "Enter a …" for rules, and state it in [DROP-06].**
   - Pro: a prompt suits an empty-ish editor row.
   - Con: two wordings for one reader's refusal; [PROP-20] then needs an exception.

On yes/no: the panes show a checkbox, so the rule editor is the only place yes/no is typed. Either `notAValue` gains a yes/no wording ("Not yes or no") used everywhere, or the generic text stays. That wording is the owner's call.

**Recommendation.** Option 1; and for yes/no, give `notAValue` its own wording rather than keep the editor's (the owner's call on the exact words).

**Why.** The spec already answers it: [PROP-20] names the add rules. The finding is an incomplete fix of R-63, not a new choice.

**What it changes.**
- **Spec:** none for option 1 (a yes/no wording, if chosen, goes into [PROP-20]); option 2 edits [DROP-06] and [PROP-20].
- **ADR:** none.
- **Findings:** R-133.
- **Tests:** a `[PROP-20]` test in `editor.test.ts` comparing each type's rule error with `notAValue`; `value-words` widened to `Enter a (number|duration)` and `is not an option of`.

---

### Q72. A failed write that Evolu may in fact have stored

**The question.** When Evolu reports that a write failed, should the command end at once as failed with only the storage banner shown (a), also show "Couldn't finish …" as a toast (b), or wait as now until the queue's 10-second watchdog (c)?

**What it's about.** On a failed write Evolu drops the write's completion callbacks, so the adapter's `mutate` promise never settles (R-141). Evolu also says that one kind of failure, a replay after a leader tab is replaced, can be reported although the write was stored. The adapter will reject such writes (R-141's fix); this question is what the person sees, given the write may or may not be stored.

**Today.**
- `mutate` resolves only in the last op's `onComplete` (`packages/storage/src/evolu/adapter.ts:69-89`); `localState.set` likewise (`:98-101`); the contract says all persist or none do (`packages/storage/src/adapter.ts:97-98`).
- Evolu drops the callbacks on failure (`node_modules/@evolu/common/dist/src/local-first/Evolu.js:427-432`), and says a replay may fail although the earlier leader stored the write (`Shared.js:1603-1609`).
- Evolu's error store is forwarded as a fault (`packages/storage/src/evolu/faults.ts:22-27`, wired at `open.ts:46`); an unrecognised error is a `runtime` fault (`faults.ts:12-16`), which shows [UI-73]'s banner.
- The command's job hangs until the watchdog (`apps/app/src/runner.ts:37-40`, `QUEUE_WATCHDOG_MS = 10_000`, `packages/ui/src/logic/timing.ts:39`), reported as another `runtime` fault (`apps/app/src/store.ts:127-129`); keys queued behind it wait that long. The Node replica (`packages/storage/src/evolu/node.ts:123-126`), the agent's, has no watchdog: its call never returns.
- [UI-73] (`docs/spec/ui.md:124`): any storage error while the app runs shows the banner "Something went wrong saving your data. Recent changes may not be saved. Quit and reopen …"; an error from a command shows "Couldn't finish “<command>”." when it isn't one the app words for the user.

**Options.**
1. **(a) Banner only, at once.** The adapter rejects with a storage write error; the store treats it as a storage fault (the banner, as [UI-73] says for storage errors), not as a command error; no undo entry is recorded; the queue moves on.
   - Pro: the banner's "may not be saved" is true in both cases, stored or not; one message, not two.
   - Pro: what [UI-73] already says: a storage error is the banner, a command's error the toast.
   - Con: the person isn't told which change it was; the banner says "recent changes".
2. **(b) Banner and a toast "Couldn't finish …".**
   - Pro: names the change.
   - Con: for the replay case, says the change failed when it was stored; the list then shows it done. Two messages for one fault.
3. **(c) As now: wait for the watchdog.**
   - Con: 10 s of blocked keys; the agent's replica hangs for good; the adapter breaks its own contract.

For the agent (Phase 6): its tool should return an error saying the write may or may not have been stored, so it reads before retrying (a retried `create_task` would make a second task). The wording is `agent-api.md`'s, the owner's call.

**Recommendation.** (a), with the adapter rejecting (R-141) and the agent told "may not have been stored".

**Why.** The truth is "unknown", and [UI-73]'s banner already says exactly that. A toast saying it failed is false half the time; waiting for the watchdog is no answer at all, and on the Node replica no end.

**What it changes.**
- **Spec:** [UI-73]: a write storage reports as failed ends its command at once with the banner (no toast, no undo step); `agent-api.md`: what the agent hears.
- **ADR:** an amendment to ADR 052 (who settles a failed write: the adapter rejects; how the store shows it), as R-141 says.
- **Findings:** R-141 (with B-17's storage error class).
- **Tests:** a contract test with an injected write fault (`contract.test.ts`): `mutate` rejects with the storage error; a store test: the banner shows, no toast, the queue's next job runs at once, no undo step.

---

### Q73. Do the sync dialogs and the editor's Discard question count as "a question" for keys typed before them?

**The question.** Should every modal dialog (the sync dialog, *Add a device*, the remove-sync question and the view editor's "Discard your changes?") count as "a question" in [CMD-28], so a key pressed before one opened is dropped at its turn and a queued Esc closes the dialog, not the screen behind it?

**What it's about.** Keys wait their turn ([CMD-47]). [CMD-28] says a key pressed before "a question" (or a picker, the row editor, the entry row) opened was typed for it, so it is dropped, never run on the list; and Esc acts on the innermost thing open at its turn. Today the app decides both from hand lists that name only the [TREE-11] question. The other dialogs hold the keys while they are open, but a key queued before one opened runs at its turn as a list or Settings shortcut behind it, and a queued Esc closes Settings while the sync dialog stays open over it (a suspicion by reading, not run).

**Today.**
- What Esc closes: `closeInnermost` (`apps/app/src/escape.ts:21-30`): a screen first, then `ask`, `picker`, `editingId`, `entry`, `detailOpen`, `helpPane`, the selection. No dialog but `ask`.
- Whether a queued key is dropped: `runsAtItsTurn` (`escape.ts:45-51`): `picker`, `editingId`, `entry`, `ask`, and `quick`. No dialog but `ask`.
- What holds the keys at the press: App.vue's scopes (`apps/app/src/App.vue:52-65`): the drag, `ask`, `sync.dialog`, a picker, the row editor. The remove-sync question (`App.vue:451-458`), *Add a device* (`:459-464`) and the sync dialog (`:465-471`) also hold them through their own modal `useKeymap` (`packages/ui/src/components/ConfirmDialog.vue:46`, `AddDeviceDialog.vue:37`, `SyncDialog.vue:57`).
- `state.sync.removeAsk`, `state.sync.addDevice` (`apps/app/src/state/app-state.ts:128`) and `state.editor.leaving` (`apps/app/src/state/editor.ts:103`) are in neither of `escape.ts`'s lists; `state.sync.dialog` is in App.vue's but not in `escape.ts`'s. The sync dialog opens inside a job, after Settings (`apps/app/src/state/sync.ts:81-84`).
- [CMD-28] (`docs/spec/commands.md:84`) names "a question" without saying which dialogs are questions; its tests name only the [TREE-11] question (`apps/app/src/escape.test.ts:7`, `:35`).

**Options.**
1. **(a) Yes: every modal dialog is "a question".** One ordered list of overlays (R-146's `state/overlays.ts`: each with whether it is open, how it closes, and whether it takes typed keys); `closeInnermost`, `runsAtItsTurn` and App.vue's scopes are derived from it. [CMD-28] names them.
   - Pro: what [CMD-28]'s two rules already say in spirit: a key typed before a modal opened can't have been meant for the list behind it, and Esc closes the innermost thing.
   - Pro: one list instead of three that disagree; a new dialog (the phone's) is covered by adding one entry.
   - Con: a key typed quickly before a slow dialog opens is dropped, not run. That is the rule's point.
2. **(b) No: only the [TREE-11] question.** The spec says so; the other dialogs keep today's behaviour.
   - Pro: nothing changes in the code.
   - Con: a queued Esc closes Settings behind an open sync dialog, which breaks "innermost thing only"; a queued `N` makes a task behind *Add a device*.
   - Con: the three hand lists stay and keep drifting.
3. **(c) Each dialog decided one by one.**
   - Pro: fine-grained.
   - Con: no reason has been found for any dialog to differ, and it keeps a list per case.

**Recommendation.** (a), with the derived overlay list.

**Why.** It is the reading of [CMD-28] that keeps both of its rules true, so it changes no behaviour the spec promises, only where the code didn't keep it; the spec just needs to say which things are questions. The structural part is R-146's: the three lists are one fact written three ways, and the phone will add overlays.

**What it changes.**
- **Spec:** [CMD-28]: "a question" names the [TREE-11] question, the view editor's Discard question, the remove-sync question, *Add a device* and the sync dialog (every modal dialog).
- **ADR:** none if (a) is read as the spec's meaning; a line in ADR 102 (key scopes) that the scopes and Esc's order come from one list.
- **Findings:** R-146.
- **Tests:** a test built from the overlay list: for each overlay, a key queued before it opens is dropped at its turn and a queued Esc closes it, not what is behind it.

---

### Q74. Where a view save's repair is decided

**The question.** Should core decide what saving a view repairs, from the view as stored when the write runs, instead of the editor deciding it from the copy it had when Save was clicked?

**What it's about.** Saving a view repairs any stored setting this version can't use: a sort or grouping it doesn't know, a JSON column that doesn't parse (ADR 124; [VIEW-11], [VIEW-18]). Today the editor computes that repair at the click, from the view as the last refresh loaded it, and sends it with the person's changes. If a synced change repaired or rewrote the view meanwhile, the stale repair is written over it, in columns the person never touched (§4 rule 1).

**Today.**
- `saveView` runs at the click (`apps/app/src/App.vue:247`), reads `stored` from `state.views`, the last refresh (`apps/app/src/state/editor.ts:155`), and builds the patch with `changedFields(ed.session.opened, draft, stored)` (`:156`) before `runThen` queues it (`:157`).
- `changedFields` lays `viewRepairPatch(stored)` under the person's changes (`packages/ui/src/logic/view-editor.ts:55-59`).
- `viewRepairPatch` (`packages/core/src/views.ts:429-439`) names sort, group_by, filter, layout_opts, chip_props and drop_rules when unreadable or invalid.
- `updateView` reads the stored view only to check the merged result (`packages/core/src/operations/views.ts:90-100`); it writes what the patch names and repairs nothing itself. `view.save` is its one caller (`packages/core/src/commands/views.ts:19`), so the agent's `update_view` ([AGENT-13], `docs/spec/agent-api.md:30`, not yet built) would save without repairing.
- ADR 126's "Built later" (2026-10-17) records the current mechanism: "Save sends core's `viewRepairPatch(view)` with the person's changes laid over it" (`docs/adr/126-edits-send-what-changed.md:35`). B-19 (`docs/backlog.md:31`) already notes `changedFields` decides a stored value from ui.

**Options.**
1. **(a) Core, at write time.** `updateView` reads the stored row inside its transaction and lays `viewRepairPatch` of that row under the patch. `changedFields` returns only the person's diff, which is what `Changed<T>` promises.
   - Pro: the repair is decided from the row as it is when written, so a view repaired elsewhere is not repaired again from a stale copy; nothing the person didn't touch is written unless it needs repair now.
   - Pro: every saver gets the same rule: the editor, the agent's `update_view`, the phone's editor (§2's test: would another client risk a different answer?).
   - Pro: removes ui's part in deciding a stored value (half of B-19).
   - Con: `updateView` gains a read and a merge; ADR 126's note changes.
2. **(b) The editor, at the job's turn.** `saveView` reads the stored view inside the queued job, not at the click.
   - Pro: smaller.
   - Con: still decided in ui, outside the transaction; the agent still doesn't repair; a narrower race remains.
3. **(c) As now.**
   - Con: a stale repair can overwrite a synced change.

**Recommendation.** (a).

**Why.** A repair is a decision about what is written, which §2 puts in core, at the point of the write; ADR 124's whole idea is that the writer repairs what it reads. (b) moves the race, not the owner. (a) also makes "saving repairs it" ([VIEW-18]) true for every saver, the agent included, rather than only the desktop editor.

**What it changes.**
- **Spec:** none ([VIEW-11], [VIEW-18] already say saving repairs; they now hold for any save).
- **ADR:** an amendment to ADR 126 (its 2026-10-17 note: the repair is laid by `updateView` from the stored row, not sent by the editor); proposed until the owner accepts.
- **Findings:** R-147; with B-19 (`changedFields` loses `stored`; its move to core stays B-19's own call).
- **Tests:** a core test: an unreadable sort repaired elsewhere between opening and saving is not rewritten by a save of the name; a save of a view that needs repair repairs it with only a name change in the patch; a two-replica case in `tests/sync/views.test.ts`; `changedFields` unit tests without `stored`.

---

### Q75. Should "Save as view" be a command?

**The question.** Should the quick filter's "Save as view" become a command (say `view.saveQuickFilter`, offered in the palette while a quick filter is on), with core composing the new view's draft?

**What it's about.** CLAUDE.md's fixed point and [CMD-01] say every user action is a command, and the palette and menus are built from the registry. "Save as view" is the one action that isn't: its button emits an event that the app turns into a job that builds the draft itself. So it isn't in the palette, a menu or a future phone action sheet can't name it, and the rule for its name and filter ([UI-59]) lives in the app.

**Today.**
- The button emits `save` (`packages/ui/src/components/QuickFilterBar.vue:51`); App.vue sends it to `store.quick.save()` (`apps/app/src/App.vue:349`).
- `save` is an enqueued job, not a command (`apps/app/src/state/quick-filter.ts:60-65`); it builds the draft at `:64`: the name "<view> · <typed text>", the filter `{ all: [v.filter, q.applied] }`, `drop_rules: []` and `pinned: true` (the last repeats core's "the app pins what it creates", `packages/core/src/commands/views.ts:23`).
- The same "view's filter narrowed by the quick filter" is written again at `apps/app/src/state/loading.ts:36` (R-137).
- [UI-59] (`docs/spec/ui.md:86`) describes the button and what it opens, and names no command. The quick filter's other actions are commands (`view.quickFilter`, `packages/core/src/commands/defaults.ts:308`).
- The command context has no field for the quick filter (`CommandContext`, `packages/core/src/commands/registry.ts:118-148`); `pane` (`:130`) is the precedent for one ([CMD-50]).

**Options.**
1. **(a) A command.** `view.saveQuickFilter`, titled "Save as view", in the palette while a quick filter is applied (a new `CommandContext` field, as `pane` is), no key; it calls core's `savedQuickView(view, text, applied)` (R-137) and opens the editor through `ui.openViewEditor(null, { draft })`. The bar's button becomes a `CommandButton`.
   - Pro: meets the fixed point and [CMD-01]; the palette, a menu and the phone can all name it.
   - Pro: the draft's rule moves to core beside [UI-59]'s other rules, unit-tested, and the duplicate in `loading.ts` goes.
   - Con: a new context field the app must keep current.
2. **(b) A command with a key.**
   - Pro: a direct keyboard path.
   - Con: a key to choose and learn for a rare action; the palette and Tab to the button already give a keyboard path. Which key is a product choice.
3. **(c) As now.**
   - Con: the one action outside the registry; the phone would wire it again.

**Recommendation.** (a), with no key. Whether it also gets a key is the owner's call (a product choice); none is recommended.

**Why.** It is what the fixed point asks, and R-148 is the class: controls that bypass the command they should name. Doing it with R-137 puts the rule where the agent and the phone can reach it.

**What it changes.**
- **Spec:** [UI-59]: "Save as view" is a command, in the palette while a quick filter is on; [CMD-01] needs no change.
- **ADR:** none (it follows ADR 101 and the fixed point); a line in ADR 101's scope on switches and selects comes with R-148's other controls.
- **Findings:** R-148 (its "Save as view" part, ★), with R-137.
- **Tests:** a core unit test `[UI-59]` for `savedQuickView` (name, filter, display settings, no drop rules); a registry test that the command is offered only while a quick filter is applied; `quick-filter.test.ts` runs it through the button; `tests/e2e/quick-filter.spec.ts` keeps its wiring case.

---

### Q76. Does an Alt-click count as a plain click?

**The question.** Should an Alt-click (⌥-click) on a task count as a plain click both for narrowing a selection ([UI-55]) and for opening the row editor ([UI-69]), as it already does for the first?

**What it's about.** The list has two rules that start "a plain click", and they disagree about Alt. An Alt-click on one of several selected tasks waits and then narrows the selection to it, as a plain click does; an Alt-click on the title of the only selected task never opens the row editor, unlike a plain click. Nothing in the app gives Alt a meaning in a click.

**Today.**
- [UI-69]'s rule excludes Alt: `const plain = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;` (`packages/ui/src/components/TaskList.vue:176`).
- [UI-55]'s rule doesn't: `const plain = !e.shiftKey && !e.metaKey && !e.ctrlKey;` (`TaskList.vue:206`), and a click with none of ⇧, ⌘, Ctrl selects as a plain click (`:215`).
- Both rules, and the drag threshold, live in `TaskList.vue:150-216` on bare `setTimeout` (`:200`, `:209`); `TaskList.vue:176` is the only `altKey` test in a click anywhere in the repo.
- [UI-69] (`docs/spec/ui.md:23`) lists what doesn't open the editor: "a click with `⇧` or `⌘`", and others; Alt isn't among them. [UI-55] (`docs/spec/ui.md:60`) defines ⌘- and ⇧-clicks only.

**Options.**
1. **(a) Alt ignored in both.** One "plain click" rule in R-154's `click-intent.ts`: no ⇧, ⌘ or Ctrl.
   - Pro: matches [UI-69]'s list as written; one rule for both waits.
   - Pro: Alt stays free for a later meaning, decided then for every click at once.
   - Con: none found.
2. **(b) Alt makes a click not plain in both.** An Alt-click selects and does nothing else.
   - Pro: reserves Alt now.
   - Con: [UI-69] and [UI-55] would need Alt added; an Alt-click on one of several would select only it at once, a third behaviour.
3. **(c) As now.**
   - Con: two "plain click" rules that disagree, with no spec reason.

**Recommendation.** (a).

**Why.** The spec's exclusion list already reads as (a), so this is the code meeting the spec, not new behaviour; R-154's extraction needs one rule anyway, and Phase 5's tap and long-press extend it.

**What it changes.**
- **Spec:** none needed; optionally [UI-69] says "a click with `⇧`, `⌘` or `Ctrl`; `⌥` doesn't change a click".
- **ADR:** none.
- **Findings:** R-154.
- **Tests:** `click-intent.ts` unit tests with `fakeTimers`: an Alt-click on the only selected task's title opens the editor after the wait, an Alt-click on one of several narrows after the wait.

---

### Q77. Does "spec-worded text lives in core" cover labels?

**The question.** Does §3's rule "Spec-worded text: core, beside its command" cover only sentences that report a state (a notice, a status, a placeholder like "Mixed"), or every label the spec quotes ("Restore built-in views", "Show tasks")?

**What it's about.** `docs/architecture.md` §3 says spec-worded text is built in core, not in the store or a component. R-156 found sentences that report a state built in the app and in components, and a scan found 45 of the spec's quoted phrases written verbatim in `.vue` files, most of them labels. Moving all 45 to core would put every button label in core; moving none would leave messages the agent and the phone must word again.

**Today.**
- The rule: `docs/architecture.md:119`.
- Messages built outside core (R-156): [UI-05]'s footer (`apps/app/src/state/panes.ts:73`), [VIEW-17]'s period (`apps/app/src/state/chrome.ts:79`), [DROP-08]'s sentences (`packages/ui/src/components/ViewEditor.vue:248`, `:253`), [PROP-22]'s words (`PropertySettings.vue:24`), "Mixed" five times and "Add …" three times, "Needs a title" (`QuickEntrySummary.vue:16`).
- A label that is also a command's title, written twice: "Restore built-in views" is the command's title in core (`packages/core/src/commands/views.ts:42`) and the link's text in `packages/ui/src/components/ViewSettings.vue:48`, which runs it by event (R-148).
- A spec tooltip written twice: "Show tasks tagged …" ([UI-66]) in `packages/ui/src/components/Chip.vue:14` and `DetailPane.vue:103`.
- Plain labels: "Show tasks" (`TagSettings.vue:65`), headings and tab names.

**Options.**
1. **(a) Messages only.** A sentence that reports a state comes from that state's owner in core; a label stays in the component that draws it.
   - Pro: core holds what another client must word the same way; components keep their own words.
   - Con: says nothing of a label written twice, or one that names a command.
2. **(b) Every quoted phrase.**
   - Pro: one rule, checkable by a scan of the spec.
   - Con: core fills with button text it never uses; a label is the component's design, not a rule.
3. **(c) Messages in core; a control's label or tooltip that runs a command comes from the command's title (the registry); other labels stay in their component, written once.**
   - Pro: (a), plus the two duplicates above get one owner each: the command (through `CommandButton`, R-148) and one ui `logic/` text for a tooltip used twice.
   - Con: three cases to state instead of one.

**Recommendation.** (c).

**Why.** (a) is the reviewers' answer and right for messages; the two duplicates found show labels can drift too, and both already have an owner: a command's title is in the registry, and ui's `logic/` owns presentation text used in more than one place (`paneText`). (b) moves design text into core for no reader.

**What it changes.**
- **Spec:** none.
- **ADR:** none; §3's row says "sentences that report a state" and "a command's label from its title".
- **Findings:** R-156, with R-148 (the command labels) and R-127 (the placeholders share its files).
- **Tests:** R-156's spec scan counts only sentences (ending in `.` or more than four words) and lists labels as exempt; core unit tests for each moved message, named by its ID.

---

### Q78. One height for the plain button

**The question.** Should every plain button be one shared `.button` class at one height token, 36px (as Settings → Views, Tags and `ConfirmButton` are), with the Trash's row buttons on a second, small token, after seeing a render of the change?

**What it's about.** ADR 132 decision 1 says a look several components share is one class in `app.css`. The plain button isn't: each component draws its own, at different heights and padding. Choosing one height is a visual choice, and the owner's standing preference is to see a render before a design choice.

**Today.**
- `app.css` has `button.button-primary` (`packages/ui/src/styles/app.css:151`), `.dialog-button` (`:161-174`, 32px) and `button.button-danger` (`:185`), but no plain `.button`. Components use `class="button"` 14 times.
- Heights in use (`packages/ui/src/components/`): `ViewEditor.vue:641-649` 40px / 20px padding (Save and Cancel); `ViewSettings.vue:140-151` 36px / 16px; `TagSettings.vue:149-162` 36px / 16px; `ConfirmButton.vue:46-54` 36px / 16px; `SettingsScreen.vue:337-346` 34px / 12px; `TrashScreen.vue:93-104` 30px / 12px, smaller text; and, not in the review's table, `PropertySettings.vue:336-343` (`.convert-actions button`) 30px / 12px.
- `tokens.css` has no control height (`--row-h` 38px is the task row, `packages/ui/tokens.css:30`); the spec gives no button size.
- `scripts/arch/baseline.json` counts the TagSettings and ViewSettings rules as jscpd duplicates (R-157).

**Options.**
1. **(a) 36px for every plain button, one `--control-h` token; the Trash's row buttons (and Properties' convert row) on `--control-h-small`, 30px.**
   - Pro: the height most of Settings already uses; two tokens cover every case found; the view editor's Save and Cancel shrink by 4px.
   - Con: strict snapshots change where the height moves (the editor, Settings → General, Data and Sync).
2. **(b) One height everywhere, small buttons included.**
   - Pro: the simplest set.
   - Con: the Trash's row actions grow inside dense rows.
3. **(c) 40px (the editor's) for every plain button.**
   - Pro: larger targets.
   - Con: changes the most screens.

Whether `.dialog-button` (32px) joins the token is part of the same render. On the phone, target sizes are Phase 5's work (R-204, R-209); a token makes that one change.

**Recommendation.** (a), shown first as a render of the view editor, Settings and the Trash before and after (the owner's call: a visual choice).

**Why.** The class and the token are ADR 132's rule and are right whatever height is chosen; 36px is the existing majority, so it moves the fewest screens. The height itself is the owner's to see.

**What it changes.**
- **Spec:** none.
- **ADR:** a line in ADR 132's list of shared classes (`.button`), and the tokens in `tokens.css`.
- **Findings:** R-157; with R-204's size tokens.
- **Tests:** jscpd's baseline falls for the two files; `.button` comes under `design.test.ts`'s fingerprint test; strict visual snapshots updated after the owner sees the render.

---

### Q79. Tab, ⇧Tab and moving several tasks in a field-sorted view: the drawn order or the stored order

**The question.** In a view sorted by a field (the Inbox, Upcoming, the Logbook), should indent, outdent, *Move to…* and a drag of several tasks follow the order the list draws the tasks in (a), or the stored sibling order (b)?

**What it's about.** [CMD-08], [CMD-11] and [TREE-06] say several tasks move "in the order the list draws them", and indent puts a task under "the nearest task above it". ADR 081 decided "tree order" and called it the drawn order, which is true only in a manually sorted view. In a field-sorted view the stored order and the drawn order differ, so Tab can indent a task under one drawn below it, and a block keeps an order the person never saw.

**Today.**
- Spec: [CMD-08] (`docs/spec/commands.md:66`), [CMD-11] (`:72`), [TREE-06] (`docs/spec/hierarchy.md:21`), all "the order the list draws them".
- ADR 081 decision 5 (`docs/adr/081-order-keys-under-sync.md:24`): "in tree order (the order the list draws them …)".
- `movingBlock` orders by tree order from `order_key` (`packages/core/src/ordering.ts:159-178`), though its comment says "as the list draws them" (`:155-158`).
- `indentTasks` takes the previous sibling from `siblingsOf` (`packages/core/src/operations/tasks.ts:306-314`), which reads every live sibling by `order_key` (`packages/core/src/ordering.ts:85-99`): it takes no sort, and it also counts siblings the view's filter hides.
- The commands pass the selection only, no sort (`packages/core/src/commands/defaults.ts:155`, `:163`, `:222`); the drop passes only whether the sort is manual (`:345`).
- The Inbox sorts top-level tasks newest first but not their subtasks (`packages/core/src/views.ts:96`, `subtasks: false`); Upcoming sorts by do date (`:97`, `:108`); the Logbook by completion, newest first (`:117`).

**Options.**
1. **(a) The drawn order.** The operations take the view's sort (`sortingOf`) and order the block, and find "the task above", as the list draws them; the spec stays as written; ADR 081's "tree order" is corrected to "drawn order".
   - Pro: what the spec and ADR 081 say, and what the person sees; [CMD-27]'s entry row already reasons about the drawn order ("in a level sorted newest first that task is just below the row").
   - Pro: one rule for every view, not one for manual views and a surprise for the rest.
   - Con: core needs the drawn order of siblings for a view, which today only the list query computes; a grouped view (Upcoming) and siblings the filter hides need a stated rule ("the task above it as drawn, at its level"), which the spec doesn't give.
2. **(b) The stored order.** The spec says "in their stored order (the order a manual sort draws them)"; nothing in core changes.
   - Pro: no code; stored order is stable under sync.
   - Con: in the Inbox, Tab indents under a task drawn below, and a block lands in an order nobody saw; the spec then describes behaviour that reads as a bug.
3. **(c) Indent and block moves only in a manual view,** as [CMD-09] does for ⌥↑ ⌥↓.
   - Pro: no mismatch can arise.
   - Con: takes away indenting in the Inbox, where captures are filed; a new restriction the spec doesn't have.

**Recommendation.** (a), the drawn order. Which task counts as "above" when the filter hides a sibling or a group header separates two is a product choice the spec is silent on: the recommendation is "the nearest task drawn above it at its level, in the same group", but that detail is the owner's call.

**Why.** The spec's wording is the person's model of the list; the code's order is an implementation fact that matches it only in manual views. (b) makes the spec describe a surprise. Found while checking: `siblingsOf` also counts siblings the view hides, so even in a manual, filtered view Tab can indent under a task that isn't shown; (a) fixes that too, (b) would have to state it.

**What it changes.**
- **Spec:** [CMD-08], [CMD-11] and [TREE-06] state the rule for a field-sorted, grouped or filtered view (hidden siblings, groups).
- **ADR:** an amendment to ADR 081 decision 5 ("drawn order", and where core gets it).
- **Findings:** R-175.
- **Tests:** a `[CMD-08]` test in the Inbox (Tab indents under the task drawn above); a block moved in Upcoming keeps the drawn order; a hidden sibling isn't chosen.

---

### Q80. How deep tasks may nest

**The question.** Should [TREE-01] say "up to 256 levels", with a move or an import that would go deeper refused (a), or stay "unlimited" with the 256 cap only a safety net for reads (b)?

**What it's about.** The spec says nesting is unlimited. Every walk of the tree stops at 256 levels, so a task deeper than that is read as having no ancestors: it inherits nothing and moves alone, as if it were in a loop. Nothing stops a person or an import from making one.

**Today.**
- [TREE-01] (`docs/spec/hierarchy.md:12`): "Nesting depth is unlimited"; the section's intro (`:8`): "arbitrary depth".
- [TREE-08] (`:28`): reads detect cycles with a "depth cap", and a task "deeper than the cap" has no ancestors; [TREE-15] (`:16`) says such a task inherits nothing.
- `MAX_DEPTH = 256` (`packages/core/src/tree.ts:11`); `tasks_v` stops there (`packages/core/src/tasks-view.ts:108`); tests at `packages/core/src/tree.test.ts:25-31`, `:110-114`.
- No write checks depth: `moveTaskTx`, `indentTasks` and the operations have no depth test (`git grep MAX_DEPTH` finds only `tree.ts`, `tasks-view.ts` and the tests).

**Options.**
1. **(a) "Up to 256 levels"; a write that would go deeper is refused** with a message, as an import already refuses what readers can't read (Q44's rule); a deeper tree arriving by sync is read as today.
   - Pro: the spec says what the code does; a person can't make a task that silently stops inheriting.
   - Pro: the same rule as Q44: refuse on the way in what readers will misread.
   - Con: a depth check in the move and import paths (one walk up, already done for the cycle check).
2. **(b) Keep "unlimited", and say the cap is a read limit:** past 256 a task inherits nothing.
   - Pro: no code.
   - Con: "unlimited" with a cliff at 256 where inheritance silently stops is a promise the code breaks.
3. **(c) Raise the cap or remove it** (a visited set alone stops cycles).
   - Pro: closer to "unlimited".
   - Con: a recursive CTE with no depth bound costs more on every read, for a depth no list of tasks reaches.

**Recommendation.** (a).

**Why.** 256 levels is far beyond any real use, so the limit costs nothing; what matters is that the spec and the code agree and that no local write creates a state readers misread. Refusing it at the write is the pattern Q44 set for order keys.

**What it changes.**
- **Spec:** [TREE-01] "up to 256 levels; a move or import that would go deeper is refused"; the intro's "arbitrary depth"; [TREE-08] unchanged.
- **ADR:** none beyond the spec line, or a line in ADR 086 (the cycle repair) if the owner prefers it recorded there.
- **Findings:** R-179 (its [TREE-01] item).
- **Tests:** a move and an indent past 256 are refused; an import with a chain past 256 is refused.

---

### Q81. What ADR 131 decision 1 means: the operation, or the same question

**The question.** Should a view rule's completion (a drop or *Move to…* onto a completing view) share one core function that decides "does this need asking about open subtasks?" with `completeTasks`, with ADR 131's text corrected to say so (a), or call the `completeTasks` operation itself (b)?

**What it's about.** ADR 131 decision 1 says a rule that completes goes "through `completeTasks`". The drop instead calls the lower writer `completeTaskTx`, and works out the question itself in `completionChoice`. Both call `openSubtasksBelow`, so they agree today; but the question is decided in two places.

**Today.**
- ADR 131 decision 1 (`docs/adr/131-a-drop-that-completes-asks.md:13`): "`done` through `completeTasks`, `open` through `reopenTasks`".
- The drop's `writeStatus` calls `completeTaskTx` and `reopenTaskTx` (`packages/core/src/views.ts:291-294`).
- The question, twice: `completeTasks` (`packages/core/src/operations/tasks.ts:73-81`, the check at `:76-77`) and `completionChoice` (`packages/core/src/views.ts:342-352`); both use `openSubtasksBelow` (`packages/core/src/tasks.ts:273`).
- ADR 131 decision 2: a drop with open subtasks and no choice writes nothing, for every dropped task, before any of its other rules.

**Options.**
1. **(a) One shared question, `completionQuestion(ctx, completing, chosen)`,** used by `completeTasks` and the drop; ADR 131's text says "the same question and the same writers" instead of naming the operation.
   - Pro: one owner of the question; fits decision 2, which needs the answer for all dropped tasks before any write.
   - Con: an ADR text correction.
2. **(b) The drop calls `completeTasks` itself,** per task, inside its rules.
   - Pro: the ADR's words as written.
   - Con: `completeTasks` asks for its own set and writes as soon as it may; the drop must decide for every task before writing anything (decision 2), so it would have to call it twice (once to ask, once to write) or split it anyway, which is (a).
3. **(c) Leave both copies,** with a test that they agree.
   - Con: two owners of one rule (lesson 3).

**Recommendation.** (a).

**Why.** The ADR's intent was "one owner for [TREE-11] on every path", not "this function name". A drop decides before it writes, across all its tasks, so the question is the shared part, and the writer (`completeTaskTx`) is already shared.

**What it changes.**
- **Spec:** none.
- **ADR:** ADR 131 decision 1's text corrected (no new ADR).
- **Findings:** R-180.
- **Tests:** the existing [TREE-11] drop and complete tests run against the shared helper; a unit test of the helper.

---

### Q82. Does *Start syncing* or *Join* always begin unpaused?

**The question.** Should *Start syncing* and *Join* always begin unpaused, with the relay and the pause kept as one value on the device, so no leftover pause can outlive its relay (a)?

**What it's about.** The relay and the pause are two separate keys on the device. *Remove sync* writes them one after the other, so a crash between the two can reopen the app syncing although it was paused. Joining an account this device used before reopens that account's old pause, because only the name and the theme are carried and the joined account's own local state is still on disk.

**Today.**
- `removeSync` clears the pause, then the relay (`apps/app/src/state/sync.ts:162-163`), with the comment "first: a relay kept without a pause is a device that syncs, as it was".
- `startSync` sets the relay and connects; it doesn't touch the pause (`apps/app/src/state/sync.ts:86-93`).
- At launch the app connects when a relay is set and the pause isn't (`apps/app/src/storage.ts:22`).
- `joinAccount` carries `DEVICE_STATE_KEYS` (the name and the theme) and sets the relay (`apps/app/src/storage.ts:55-59`; `packages/core/src/device.ts:16`); the joined account's own `syncPaused` stays as it was (B-21: its database stays on disk).
- The two keys: `relay` and `syncPaused` (`packages/core/src/relay.ts:8`, `:59`), read and written apart (`:39-67`).
- ADR 145 decision 2 (`docs/adr/145-pausing-and-stopping-sync.md:14`): "a pause lasts until resumed"; decision 3: removing forgets the relay and the pause. [UI-78] (`docs/spec/ui.md:106`), [UI-79] (`:107`). [UI-23] doesn't say whether a start or a join begins paused.

**Options.**
1. **(a) One value, `{ relay, paused } | null`, read by one reader in `relay.ts`; *Start* and *Join* write `{ relay, paused: false }`; *Remove* writes `null`.**
   - Pro: no order of two writes exists, so no crash can leave a half state; R-212's `connectionFor(relay, paused)` reads the same value.
   - Pro: "a pause lasts until resumed" and "removing forgets both" hold by construction.
   - Con: a migration of the two keys into one (read the old ones once).
2. **(b) Keep two keys; *Start* and *Join* also write `paused: false`;** *Remove* writes the relay first.
   - Pro: small.
   - Con: still two writes that must be ordered; the order is a comment, not a type.
3. **(c) As now.**
   - Con: a crash during *Remove* can reopen syncing against [UI-79]; a join can open an old account paused with no visible reason.

**Recommendation.** (a). Whether a joined account that was paused on this device before should open paused is a product choice the spec is silent on; the recommendation (it opens unpaused, since the person just asked to sync) is the owner's call.

**Why.** The two keys are one fact (how this device syncs); a type that can't hold a pause without a relay removes the class rather than ordering its writes. Starting or joining is an explicit "sync now", so beginning paused would contradict the click.

**What it changes.**
- **Spec:** [UI-23]: starting or joining begins unpaused; [UI-78] and [UI-79] unchanged in substance.
- **ADR:** an amendment to ADR 145 (one value; start and join unpaused). It lands inside R-142's catalogue of device-local state.
- **Findings:** R-181 (with R-142, R-212).
- **Tests:** a store test: join an account after a pause opens unpaused; a core test of the one reader (old keys read once); remove leaves `null`.

---

### Q83. How *Syncing* and *Synced* differ besides colour

**The question.** Should the sync dot for *Syncing* differ from *Synced* in shape (a), or should [UI-76] say that the tooltip and accessible name are the second cue for these two (b)?

**What it's about.** [UI-76] and ADR 143 say colour is never the only cue. *Syncing* and *Synced* are both filled dots, one in the accent colour and one green, with no words beside them; their words are only in the tooltip and the accessible name. A sighted person who can't tell the two colours apart can't see the difference without hovering.

**Today.**
- [UI-76] (`docs/spec/ui.md:96-104`): *Syncing* "a dot in the accent colour" (`:99`), *Synced* "a green dot" (`:100`); "Colour is never the only cue" (`:104`); words beside the dot only for *Paused*, the lost relay and the problems.
- ADR 143 decision 1 (`docs/adr/143-how-the-sync-status-shows.md:15`): "Dots differ in shape as well as colour (filled while connected, a ring while not syncing on purpose)": shape tells connected from not, not syncing from synced.
- `packages/ui/src/components/SyncDot.vue:22-33`: off and paused a ring; syncing, synced (and attention) filled. Its comment (`:2-3`) says the words are "always beside it or in its control's name".
- `syncShown` gives *Syncing* and *Synced* no short words (`packages/core/src/sync-status.ts:48`, `:51-54`).
- Colours: `--sync-busy` is the accent, `--sync-ok` a green (`packages/ui/tokens.css:22-23`).

**Options.**
1. **(a) A shape for *Syncing*,** for example a half-filled dot or a ring with a filled centre; no animation (it would change with every edit, which ADR 143's context warns against, and reduced motion).
   - Pro: the rule holds for sighted people, not only for screen readers; the footer stays quiet.
   - Con: a design choice to render and pick; a visual snapshot changes.
2. **(b) The spec says the tooltip and accessible name are the other cue** for these two.
   - Pro: no change to the look.
   - Con: a tooltip needs a hover, which a phone doesn't have (Phase 5); WCAG 1.4.1 asks for a visible cue.
3. **(c) Short words for *Syncing* too.**
   - Con: words that change with every edit, the distraction ADR 143 avoided.

**Recommendation.** (a), with the shape chosen from options rendered on the owner's screen (the owner's call: a visual choice).

**Why.** The rule's point is that a person who can't tell the colours apart still knows the state; a tooltip doesn't do that on a phone, where Phase 5 puts this dot next.

**What it changes.**
- **Spec:** [UI-76]'s *Syncing* line names the shape.
- **ADR:** an amendment to ADR 143 decision 1 (shapes for every state).
- **Findings:** R-182.
- **Tests:** the visual snapshot of the footer in each state; a design test that each tone has a distinct shape class.

---

### Q84. Should `docs:check` check the owner map's entry points?

**The question.** Should `docs:check` refuse a row of `docs/architecture.md` §1 whose named entry point (a function, type or constant) isn't declared in any file that row names?

**What it's about.** §1 is the map rule 1 ("owner first") reads: which file owns which concept and its entry points. `docs:check` already refuses a path in it that doesn't exist (Q64, ADR 133), but not a name in the wrong file. The review found four such rows today. A new check needs a measured failure and the owner's yes (CLAUDE.md rule 11).

**Today.**
- `docs:check` runs `scripts/docs-gen.ts --check` and `scripts/docs-links.ts` (`package.json:31`); the latter checks ADR back-links, paths and the reading set's budget (`scripts/docs-links.ts:1-25`; rules in `scripts/docs-check/links.ts`, `budget.ts`).
- The four mismatches, at HEAD:
  - "Transactions and undo" names `packages/core/src/tx.ts` for `inTx` (`docs/architecture.md:44`); it is in `packages/core/src/tasks.ts:353`.
  - "Toasts" gives `TOAST_MS` for `toast.ts` (`docs/architecture.md:75`); it is in `packages/ui/src/logic/timing.ts:42`.
  - The recovery phrase row says it is kept "only by `openStorage`" (`:53`); `joinAccount` keeps it too (`apps/app/src/storage.ts:64`).
  - "Sync on this device" (`:54`) omits `apps/app/src/state/sync-status.ts`.
- Only the first two are mechanically checkable (a name declared in a named file); the other two are prose.
- Earlier drift of the same kind: R-89's `ICON_NAMES` (2026-10-16).
- CLAUDE.md rule 11; ADR 046 decision 8 (a new check is proposed and the owner decides); ADR 133 (`docs/adr/133-docs-check-holds-links-and-paths.md`), the path rule this would extend.

**Options.**
1. **Yes:** each backticked identifier in a §1 row's "Entry points" must be declared (exported or defined) in one of the files or directories that row names; forms that aren't an identifier (`localState.get/set`, `<CommandButton command …>`) are skipped. Unit tests per §2's scripts rule.
   - Pro: mechanical; catches the commonest drift (a name moved to another file) the day it happens; extends a check that exists.
   - Con: a new guard (rule 11), and a parser of §1's table that must skip non-identifiers without false alarms.
2. **No: fix the four rows, and a reviewer item.**
   - Pro: no new tool.
   - Con: drift has come back at every periodic review (R-89, R-186).

**Recommendation.** Option 1.

**Why.** The failure is measured (two mechanical mismatches now, one at the last review), the map is what rule 1 depends on, and the check is a small extension of ADR 133's path rule rather than a new tool. The prose mismatches stay a reviewer item.

**What it changes.**
- **Spec:** none.
- **ADR:** an amendment to ADR 133 (the owner's yes under rule 11 and ADR 046 decision 8).
- **Findings:** R-186 (its guard; the four rows are fixed in R-186's docs unit either way).
- **Tests:** unit tests in `scripts/docs-check/links.test.ts`: a name in the wrong file is refused; a non-identifier entry is skipped; a directory row accepts a name in any file under it.

---

### Q85. The development server's allowed hosts

**The question.** Should the development server's extra allowed hosts come from an environment variable (empty by default), with the owner's Tailscale value written in `docs/process.md`?

**What it's about.** CLAUDE.md's open-source fixed point: code works for any setup and names none of the owner's machines or accounts. The development server allows any `*.ts.net` host, with a comment about the owner's VPS and iPad. `docs/phases.md` also names the owner's domain.

**Today.**
- `apps/app/vite.config.ts:55-57` (the comment: "the VPS serves the dev build to the owner's iPad over Tailscale") and `:60` (`allowedHosts: ['.ts.net']`).
- `docs/phases.md:58` names `app.cinnabar.app`; the fixed point allows the owner's names only in `docs/progress.md`, `docs/process.md` and the ADRs' context (`CLAUDE.md:27`). [SYNC-14] already says `app.<domain>` (`docs/spec/sync-security.md:49`).
- Vite reads one extra host from `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` (`node_modules/vite/dist/node/chunks/config.js:25833-25836`), an internal, undocumented variable that takes one host only.
- Nothing else in code, `infra/`, specs or tests names the owner's domain, machines or tailnet (`git grep`).

**Options.**
1. **An environment variable of the project's,** say `CINNABAR_DEV_HOSTS` (comma-separated), read in `vite.config.ts`; empty means Vite's default (localhost only); the owner's `.ts.net` in `docs/process.md`; `phases.md` says `app.<domain>`.
   - Pro: works for any setup; the default is the safest one; the owner's setup lives where the fixed point puts it.
   - Con: the owner sets one variable on the VPS.
2. **Keep `.ts.net`, drop the comment's owner wording.**
   - Pro: nothing to set.
   - Con: still one network product's suffix in code, and it opens the dev server to every host on that suffix for everyone.
3. **Vite's internal `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`.**
   - Con: undocumented, one host only, may change with Vite.

**Recommendation.** Option 1.

**Why.** It is the fixed point applied as written, and a default of "localhost only" is also the safer development server for anyone who clones the repo.

**What it changes.**
- **Spec:** none.
- **ADR:** none (the fixed point already decides it).
- **Findings:** R-189.
- **Tests:** none; a reviewer item. (The variable's parsing is one line; if it grows, a unit test.)

---

### Q86. How often the full run records the coverage map

**The question.** Once a full run has measured what recording the coverage map costs, should the full run record it only when the map is older than half its limit (10 commits) (a), on a schedule (b), or on every full run as now (c)?

**What it's about.** `verify:fast` chooses the end-to-end tests a change can affect from a map of which source lines each test ran. The full run records that map in Chromium on every run. Recording is said to cost about 0.6 s per Chromium test (≈155 s summed, ≈40 s wall) and grows with every test. That figure is a suspicion: Chromium is slower than WebKit per test, and recording is the likeliest reason, but nobody has timed a run without it. A map is trusted for 20 commits; a fresher map chooses fewer, better tests. The full run always runs every test, so an older map costs `verify:fast` precision, never safety.

**Today.**
- The full run sets `TEST_IMPACT_RECORD` whenever its plan says `recordCoverage` (`scripts/verify-commit.ts:86`), and the plan always says so for a full run (`scripts/test-impact/analysis.ts:150-153`; tested at `analysis.test.ts:69`). It keeps the new map when the e2e step passed (`verify-commit.ts:101`).
- Only Chromium records, per test: `startJSCoverage`/`stopJSCoverage` around each test (`tests/e2e/support/fixtures.ts:39-46`).
- The map is trusted for 20 commits (`MAX_MAP_AGE`, `scripts/test-impact/paths.ts:27`); past that the chooser runs everything (`scripts/test-impact/choose.ts:296`).
- The rule "every full run records" was ADR 042 decision 2 (`docs/adr/042-test-tiers-and-impact-analysis.md:17`), now described in `docs/process.md:28` ("it records the coverage map"), since ADR 134 superseded ADR 042.
- No record says how long each step takes, so the cost can't be read off past runs: `RunRecord` holds one `seconds` for the whole run (`scripts/test-impact/runlog.ts:18-41`); `test-report.ts:51-53` divides it by the e2e result count (R-191).
- The same finding suspects the fixture seed: `seedFixture` writes each of 25 tasks in its own transaction (`packages/core/src/seed/fixture.ts:37-42`, `seed/build.ts:117`), B-09's pattern (`docs/backlog.md:17`), which names only `seedLarge`.

**Options.**
1. **(a) Record when the map is at least 10 commits old** (half of `MAX_MAP_AGE`, derived from it), after one measured run shows the cost is real.
   - Pro: one owner for "fresh enough": the chooser's own limit. The map never reaches the limit at which `verify:fast` gives up choosing.
   - Pro: most full runs (every 2–4 units) skip the cost.
   - Con: `verify:fast` chooses from a map up to 10 commits old: a little more chosen, since the diff since the map's commit is larger.
   - Con: a process change; it needs the owner's yes (rule 11), and the measurement first.
2. **(b) On a schedule** (say once a day, on the first full run of the day).
   - Pro: simple to explain.
   - Con: a day can hold 2 commits or 40; a time rule doesn't follow what the chooser cares about, the commits since.
3. **(c) As now: every full run records.**
   - Pro: the freshest map; nothing to build.
   - Con: the cost grows with every test, in every full run.

**Recommendation.** First measure: one full run with recording off, read through R-191's step times; and trace the seed (B-09) in the same pass. If recording costs what R-194 estimates (tens of seconds of wall time), (a). If it doesn't, (c), and the question closes.

**Why.** R-194 is labelled a suspicion, and the owner's rule is a measured failure before a process change (rule 11). If the cost is real, a commit-count trigger ties recording to the one thing the map is judged by, the commits since it was made, and reuses the limit that already exists, so there is no second number to keep in step. The full run's whole suite stays the safety net either way.

**What it changes.**
- **Spec:** none.
- **ADR:** if (a) or (b), a short ADR changing when the map is recorded (ADR 042 decision 2's mechanism, now in `docs/process.md` step 8, ADR 134); `docs/process.md:28`.
- **Findings:** R-194 (after R-191, which gives the measurement); B-09 widened to `seedFixture` if the trace shows it.
- **Tests:** `fullRunSteps` takes the map's age (`analysis.test.ts`: records at 10, not at 9); R-191's per-step record shows the saving.

---

### Q87. Which relay the sync and chaos tests run on

**The question.** Should the sync and chaos tests run on Evolu's own `createRelay` from `@evolu/nodejs`, the code the relay ships, with `hold()` moved into a proxy in front of it (a), or keep the adapted copy and add a test that it was reviewed against the version `infra/relay` pins (b)?

**What it's about.** Every test in `tests/sync/` and both chaos tests (Phase 4's exit evidence) talk to a relay that is a hand-adapted copy of Evolu's. The deployed relay is Evolu's `createRelay`, a different piece of code. When Evolu is upgraded, the copy can drift from it and every sync test still passes. ADR 049 chose the copy because `@evolu/nodejs` couldn't be installed in 2026-10; `infra/relay` installs it now.

**Today.**
- `tests/sync/relay.ts:1-6`: "Adapted from @evolu/nodejs's createRelay", without the allowlist, quotas and pings, with `hold()`/`release()` (`:29-32`, `:108-111`). 124 lines.
- The shipped relay: `createRelay` from `@evolu/nodejs` 4.3.4 with our gate (`infra/relay/relay.ts:12` the import, `:34` the call; `infra/relay/package.json`: `@evolu/common` 8.23.2, `@evolu/nodejs` 4.3.4, with their own lockfile).
- The root depends on `@evolu/common` 8.23.2 only (`package.json:54`); `node_modules/@evolu/` holds `common`, `sqlite-wasm`, `web`.
- Users of the copy: the harness (`tests/sync/harness.ts:12`), so all 23 test files in `tests/sync/`; the core chaos test; the browser chaos test (`tests/chaos/browsers.spec.ts:6`, `:69-70`), which already puts a cuttable WebSocket proxy in front of it (`tests/chaos/proxy.ts`).
- ADR 049 decision 4 (`docs/adr/049-sync-test-harness-and-adapter-contract.md:39-44`) chose the in-process copy because the real relay "needs `@evolu/nodejs`, which npm can't install here, and a process per test file" (`:43`); its context says npm couldn't resolve its optional peers (`:21`).
- What changed since: `createRelay` runs in-process on a chosen port (port 0 allowed) and takes its SQLite driver as a dependency (`RelayDeps`, `NodeJsRelayConfig` in `@evolu/nodejs` 4.3.4), so no process per file is needed. Its optional peers include `typescript >=7.0.0`; the root aliases `typescript` to `@typescript/typescript6`, so a root install may still conflict. Not tried.
- Upgrades: `infra/relay/README.md:24-32` and `docs/process.md:85` re-run the chaos tests after an Evolu upgrade, but those run on the copy; nothing compares it with the new `createRelay`. Only the gate is tested against `infra/relay`'s own code (`tests/integration/relay-refusals.test.ts`).

**Options.**
1. **(a) The real `createRelay`, with `hold()` as a proxy.** `startTestRelay` wraps `createRelay` (the in-memory SQLite driver the tests already use), and `hold`/`release` buffer the relay's messages in a proxy, extending `tests/chaos/proxy.ts`. `@evolu/nodejs` is either a root dev dependency at `infra/relay`'s version, with a test that the two agree, or, if the root install conflicts, loaded from `infra/relay`'s own install.
   - Pro: the sync tests and the exit's chaos tests test the relay that ships (rule 5: a claim that something is safe under sync has a test of the real flow).
   - Pro: an Evolu upgrade is tested by the tests that exist; the copy's 124 lines go.
   - Pro: one proxy owns both "cut" and "hold".
   - Con: a new dev dependency (and a second `better-sqlite3` version), or a second install step on both machines.
   - Con: the real relay pings every 30 s and has quotas; the tests must set them so they don't interfere. `npm test` must be measured, since the sync tests run in every tier.
2. **(b) Keep the copy; pin it.** The copy names the `@evolu/nodejs` version it was adapted from; a test fails when `infra/relay/package.json` names another, so an upgrade forces a re-read.
   - Pro: small; no install question.
   - Con: the check is a person reading two files, not a test; the exit evidence stays on a stand-in.
3. **As now.**
   - Con: drift at an upgrade is invisible.

**Recommendation.** (a), as a root dev dependency if it installs cleanly; otherwise from `infra/relay`'s own install. Either way a test holds the version to `infra/relay`'s.

**Why.** ADR 049 decision 4 rejected the real relay for two reasons that no longer both hold: it runs in-process, and `infra/relay` installs it. Lesson 11 is exactly this case: a safety claim tested on a stand-in. The chaos tests are Phase 4's exit evidence, and the relay is the one component every device shares. (b) only reminds someone to look.

**What it changes.**
- **Spec:** [SYNC-06]'s wording if it names the relay ("a relay in the test process": still true).
- **ADR:** an amendment to ADR 049 decision 4 (and its context's install note); ADR 156's "Where this lives" names the proxy.
- **Findings:** R-196.
- **Tests:** the whole `tests/sync/` suite and both chaos tests on the new relay, unchanged in what they assert; a test that `@evolu/nodejs`'s version equals `infra/relay`'s; a proxy test that a held message arrives after `release()` in order; `npm test`'s time before and after.

---

### Q88. May an e2e test that lists a rule's cases be cut to one wiring case?

**The question.** When a unit test at the owning layer names every case of a rule, may the e2e tests that repeat those cases be cut to one case per way of reaching the feature (key, click, palette), including the list-cursor tests that came from the 2026-10-01 decisions?

**What it's about.** `docs/architecture.md:106` says every spec rule has a unit test at its owning layer and "an end-to-end test proves the wiring". Some e2e tests instead enumerate the rule's cases, which unit tests already cover, and some flows are tested twice. That is about 5–8% of e2e time (R-192), and the pattern grows with every feature. Three of the tests the cut would touch were named in decisions the owner accepted on 2026-10-01.

**Today.**
- `tests/e2e/list-cursor.spec.ts` has five tests (`:19`, `:45`, `:61`, `:75`, `:94`). The rule is unit-tested in `packages/ui/src/logic/list-cursor.test.ts:7-56` and its wiring in `apps/app/src/state/settings.test.ts:38`, `property-settings.test.ts:27`, `screens.test.ts:28`, `selection.test.ts:13`.
- Three of them were asked for: the 2026-10-01 decisions' Q15 ("E2E `[PROP-19]`: ↓ from the first property selects the second and updates the panel", `docs/reviews/2026-10-01-decisions.md:1021`) and Q16 ("E2E `[UI-65]`: deleting a tag in the middle selects the next tag"; "E2E `[UI-58]`: after deleting a view in Settings, the panel and the store agree", `:1074-1075`). They are `list-cursor.spec.ts:19`, `:45` and `:61`.
- The review says each repeats another spec. Read at HEAD, the pairs cover the same screen but not always the same outcome: `tags.spec.ts:197` deletes a tag but doesn't check which tag is selected next; `settings-views.spec.ts:70` doesn't check the view selected after a delete; `settings.spec.ts:46` checks the next property after a delete from another device, not ↓. `trash.spec.ts:62` does check the next row after a restore (`:74`), as `list-cursor.spec.ts:75` does. Esc then ⇧↓ (`:94`) is end to end only there.
- Enumerations with unit tests naming every case (re-checked): `tags.spec.ts:39`, `:54`, `:68` ↔ `packages/ui/src/logic/tags.test.ts:8`, `:17`, `:24` and `packages/core/src/tags.test.ts:42`, `:56`, `:64`; `sync-status.spec.ts:32`, `:72`, `:105` ↔ `apps/app/src/state/sync.test.ts:89`, `:122`, …; `inbox.spec.ts:65`, `:104`, `:128`, `:148` ↔ `apps/app/src/state/linger.test.ts:34`, `:85`, `:96`, `:51`; `complete-subtasks.spec.ts:15`, `:44` ↔ `state/commands.test.ts:157`; `entry-placement.spec.ts:74`, `:86`, `:100` ↔ `packages/core/src/placement.test.ts:11`, `:15`, `:28`; `flags.spec.ts:65` ↔ `state/panes.test.ts:52-80`.
- The same flow twice: `screen-keys.spec.ts:138` ⊂ `view-editor.spec.ts:10`; `queue.spec.ts:49` and `:69` (text, then a property, one flow); the end of `screen-keys.spec.ts:100` ≈ `leave-screen.spec.ts:30`.

**Options.**
1. **Yes, by the rule as written,** case by case: before a case leaves an e2e test, a unit test at the owning layer must name it; one e2e test per wiring path stays and shows the result once. For the three tests the owner asked for, the asked-for check stays as one assertion, folded into the screen's own spec (`settings.spec.ts`, `tags.spec.ts`, `settings-views.spec.ts`), and `list-cursor.spec.ts` goes.
   - Pro: what §2 already says; the cases stay tested, faster and nearer their owner.
   - Pro: the owner's three checks survive, in the spec of the screen they are about.
   - Con: a reviewer item to keep it so (no check can tell a case from wiring).
2. **Yes, including the three asked-for tests deleted outright,** relying on the paired specs.
   - Con: as read above, the paired specs don't check those outcomes; the owner's checks would be lost.
3. **No; keep e2e enumerations.**
   - Pro: nothing removed.
   - Con: §2's rule stays unenforced and the cost grows with each feature.

**Recommendation.** Option 1. Whether the three asked-for checks may move into the screens' specs, rather than stay as tests of their own, is the owner's call.

**Why.** The rule exists and the unit tests already carry the cases, so the e2e copies add time, not coverage. Moving, not deleting, keeps what the owner asked to see without keeping a file that exists only to repeat a rule. Doing it case by case, against a named unit test, means nothing quietly loses its test.

**What it changes.**
- **Spec:** none.
- **ADR:** none (the rule is `docs/architecture.md` §2's); a reviewer item in `docs/reviews/commit-review.md`.
- **Findings:** R-192 (after R-191, to measure the saving, and R-193).
- **Tests:** `list-cursor.spec.ts` deleted, its focus check (`:30`) and the three asked-for checks moved; the tag picker's three tests folded into one; `screen-keys.spec.ts:138` and `queue.spec.ts:69` dropped; each enumeration cut to one wiring case after its unit test is checked.

---

### Q89. Should tests that need no particular browser run in one browser only?

**The question.** Should the e2e tests that touch no keyboard, focus, layout or clipboard behaviour (about 40) run in one browser instead of two?

**What it's about.** Every e2e test runs in Chromium and in WebKit. The reviewer counted about 40 tests whose result can't depend on the engine, about 5% of e2e time. WebKit is the engine of the Mac app's webview and of Safari on the iPhone, Phase 5's target; Chromium stands in for a desktop browser.

**Today.**
- Two projects, every test in both: `playwright.config.ts:42-46` (`chromium`, `webkit`, desktop size).
- `verify:fast` already runs Chromium only (ADR 067; `docs/process.md:26`); the full run runs both (`docs/process.md:28`).
- The browser chaos test runs WebKit as the Mac app's stand-in and Chromium as a browser (`docs/adr/156-the-chaos-tests-and-the-idle-check.md:19`).
- The "about 40" is the e2e audit's count (R-192); not re-counted, and no tag marks them.
- Phase 5 will add a phone project (mobile WebKit; Q92, deferred to Phase 5's start), which reopens what runs where.

**Options.**
1. **No; keep both browsers for every test.**
   - Pro: nothing to classify or keep classified; an engine difference anywhere is caught.
   - Con: ≈5% of e2e time stays.
2. **Yes, in Chromium only** (as the question was put).
   - Con: drops the engine both of the owner's devices run, for the tests kept in one.
   - Con: a tag to keep correct by hand; a test that later gains a key press must lose it.
3. **Yes, in WebKit only.**
   - Pro: keeps the engine that ships on the Mac and the iPhone.
   - Con: the same tag to keep correct; the saving is the same small one.

**Recommendation.** Option 1, and fold the question into Q92 at Phase 5's start, when the phone project decides the matrix as a whole. If the owner wants the saving now, option 3, not Chromium.

**Why.** The saving is small and the tag is a hand-kept list, which rule 4 avoids. If one browser is dropped for some tests, it should be the one the product doesn't ship on: WebKit is the Mac app's and the iPhone's engine.

**What it changes.**
- **Spec:** none.
- **ADR:** none for option 1; a line in `docs/process.md` if option 3.
- **Findings:** R-192 (its optional part).
- **Tests:** none for option 1.

---

### Q90. Today when the device changes time zone

**The question.** While the app stays open, should "today" follow the device into a new time zone as soon as it changes (a), or keep the zone the app started in until it is reopened (b)?

**What it's about.** The device's clock reads its time zone once, when core loads. A phone kept open for days (the web app on an iPhone, Phase 5) that crosses zones keeps the old zone's Today, "created today" and day starts until a reload.

**Today.**
- `systemClock = zonedClock(new Intl.DateTimeFormat().resolvedOptions().timeZone)` (`packages/core/src/clock.ts:60`), evaluated once; `zonedClock` stores the zone in a field and closes over it (`:55-57`). The app uses it (`apps/app/src/dev.ts:41`).
- The store copies the zone once more at start: `timeZone: o.clock.timeZone` (`apps/app/src/store.ts:99`), read by the Trash's dates (`apps/app/src/state/screens.ts:81`); the detail pane reads `d.clock.timeZone` (`apps/app/src/state/panes.ts:73`).
- The new-day check compares `clock.today()` once a minute and when the window is shown (`apps/app/src/today.ts:7-11`, wired at `store.ts:136`), always in the zone captured at load.
- [DATA-03] (`docs/spec/data-model.md:14`): Today is computed in "the device's own" zone and "advances on its own". ADR 128 decision 2 (`docs/adr/128-the-home-time-zone.md:14`): a device keeps its own zone; only a replica with no device of its own (the agent) uses the synced home zone.

**Options.**
1. **(a) Follow the device.** The device clock reads the zone when asked (`timeZone` a getter; `today`/`dayStart` read it per call; the formatter cache is already keyed by zone, `clock.ts:17`); the store stops copying it; the new-day check fires when the zone changes, not only the date. The agent's home-zone clock stays fixed.
   - Pro: what [DATA-03] says ("the device's own" zone, now); the phone's normal case.
   - Pro: small; the check is per minute already.
   - Con: depends on the browser noticing a zone change without a reload (Chromium does; WebKit on iOS needs a check on the device).
2. **(b) The zone at launch.**
   - Pro: nothing to build.
   - Con: a wrong Today after travel until the app is reopened, which on an iPhone may be days; [DATA-03] would need "as it was when the app opened".

**Recommendation.** (a).

**Why.** [DATA-03] already reads as (a), and ADR 128 deliberately kept a device on its own zone; a zone fixed at load is a defect against both, not a choice. The cost is a getter and one more condition in the new-day check.

**What it changes.**
- **Spec:** a sentence in [DATA-03]: "the device's zone as it is now; a change of zone refreshes as a new day does".
- **ADR:** a line in ADR 073 (the clock reads the device's zone per call).
- **Findings:** R-203 ★ (sweep: every place that copies `clock.timeZone`, `store.ts:99` among them).
- **Tests:** `clock.test.ts`: a device clock whose host zone changes gives the new zone's today and day start; a store test: a zone change with the date unchanged still refreshes; a device check on the iPhone in Phase 5.

---

### Q97. Safari's 7-day rule, the install hint, and an account made in a Safari tab

**The question.** On the iPhone, should the web app tell a person using it in a Safari tab, in Settings → Data, that Safari may delete its data and that adding it to the Home Screen keeps it (a); and, if the Home Screen app's storage proves separate from Safari's, should the hint tell them to turn on sync (or export) before installing, so the installed app can *Join* that account?

**What it's about.** OQ-19 (open since 2026-10-01, "decide in Phase 4") asks what happens when a browser deletes the app's data. ADR 148 settled persistent storage under disk pressure. Two parts are still open: Safari's rule that deletes a site's storage after days without a visit, which a Home Screen app is exempt from; and whether an account made in a Safari tab is there when the person installs the app. The owner decided (Q101, 2026-10-20) that this decision is taken now.

**What is known, and what isn't.**
- Known (WebKit, "Full Third-Party Cookie Blocking and More", March 2020, iOS 13.4 / Safari 13.1): Safari deletes all script-writable storage of a site (IndexedDB, localStorage, service worker registrations and caches) after 7 days of Safari use with no interaction with that site. The count is days on which Safari is used, not calendar days. Web apps added to the Home Screen are not part of Safari, have their own count, and WebKit says it doesn't expect their first-party data to be deleted.
- Known from WebKit and widely reported since iOS 11.3: a Home Screen web app runs in its own storage, apart from Safari's; data stored in the tab is not visible to the installed app.
- Not known for this app, to measure on the owner's iPhone on the current iOS: whether OPFS (where Evolu keeps the database) falls under the 7-day rule like IndexedDB (it is script-writable, so likely); whether a granted `navigator.storage.persist()` exempts a tab from it; whether the current iOS copies anything from Safari into a Home Screen app when it is added. Phase 2's G3 (`docs/phases.md:34`) checked persistence across force-quit in the Home Screen app only.

**Today.**
- OQ-19 (`docs/open-questions.md:156-164`): open; the 7-day rule at `:160`; "To decide" at `:164` includes "whether to warn web (non-installed) users about Safari's 7-day rule and suggest installing".
- ADR 148 (`docs/adr/148-keeping-data-in-the-browser.md`) and [UI-40] (`docs/spec/ui.md:113`): Settings → Data's "Keep your data in this browser" block covers disk pressure only.
- [UI-39] (`docs/spec/ui.md:112`): the web build installs as an app; nothing says to install.
- [SYNC-14] (`docs/spec/sync-security.md:49`): "its origin never changes, since each device's data and keys live under it", which holds per storage container, not per origin, if tab and Home Screen are separate.
- [UI-23] (`docs/spec/ui.md:92`): a first launch opens on a new account with no sync; so a separate Home Screen app opens a new, empty account.
- No code tells a tab from the installed app: no `display-mode: standalone` or `navigator.standalone` (`git grep` over `apps`, `packages`). The phrase is kept in the origin's `localStorage` (`apps/app/src/account-key.ts:8`), so it goes with the data.
- The browser's half of keeping data: `apps/app/src/keep-data.ts`; the words: `packages/core/src/keeping.ts` (`KEEP_TITLE`, `keepWords` at `:10`, `:21`).

**Options.**
For the hint:
1. **(a) A line in Settings → Data's "Keep your data" block, on iOS in a Safari tab only:** that Safari may delete the data of a site not visited for a while, and that *Add to Home Screen* keeps it. Reachable any time, no prompt.
   - Pro: fits ADR 139 and the owner's preference (a dialog or section reachable any time, no first-launch flow); sits beside [UI-40]'s words, in core.
   - Con: a person who never opens Settings won't see it.
2. **(b) A one-time banner or prompt in a Safari tab.**
   - Pro: everyone sees it.
   - Con: a first-launch flow in all but name, against ADR 139's direction.
3. **(c) No hint.**
   - Con: a tab user can lose every task after a week away, unsynced, with no word from the app.

For an account made in a tab, if storage proves separate:
1. **(i) The hint says it:** before installing, turn on sync (or export) so the installed app can *Join* this account ([UI-23]) or import it; the installed app is a new account until then.
   - Pro: true to how iOS works; uses flows that exist; invents no migration.
   - Con: a step for the person; without sync, export and import is the only way across.
2. **(ii) Use in a Safari tab on iOS is discouraged or blocked:** the tab shows only "Add to Home Screen".
   - Pro: no account is ever made in the tab.
   - Con: a new product restriction; the site can't be tried before installing.

**Recommendation.** (a) and (i), worded once the device check confirms the facts. Both are product choices the spec is silent on: the owner's call. Measure first (rule 11): on the owner's iPhone, make an account in a tab, add to Home Screen, and see whether the installed app opens it; that decides whether (i)'s words are needed.

**Why.** The 7-day rule is the one way an iPhone user loses data that the app can warn about and the person can prevent by one action. A section reachable any time follows the owner's standing preference over prompts. (i) uses the existing *Join* and export flows rather than inventing a transfer, which a separate container can't support anyway.

**What it changes.**
- **Spec:** [UI-40] (the tab line, iOS only, with its words); [UI-39] (installing keeps the data); [SYNC-14] ("per container" if separate); OQ-19 closed, its settled parts (ADR 148) and these named.
- **ADR:** a new ADR (Safari's 7-day rule and the install hint), amending ADR 148 and ADR 016; it records the measurements.
- **Findings:** R-211 (its install-hint and eviction parts), R-186 (OQ-19's stale status).
- **Tests:** a unit test of the installed-or-not reading (`display-mode`, `navigator.standalone`) behind `keep-data.ts`'s interface; core tests of the words by state; the device check recorded in the ADR.

---

## Corrections to the review, found while checking

Found while re-checking the citations at 91f175e5; each belongs to the finding's unit when it starts.
- **R-126's guard (Q68):** `writeInForm` (`packages/core/src/operations/properties.ts:198-208`) writes `task_prop.value` twice in one step, null and then the converted value; the review doesn't list it. `task-options.ts:18-21`'s "a step may write one value twice, as a new task's rules do" is stale since R-56's `afterRules` (81006510).
- **R-203 (Q90):** `apps/app/src/store.ts:99` copies `clock.timeZone` once more at start (read by `state/screens.ts:81`); it belongs in R-203's sweep.
- **R-141 (Q72):** the banner shows at once through `forwardFaults` (an unknown Evolu error is a `runtime` fault), not "after the watchdog's timeout"; the watchdog adds a second fault after holding the queue for 10 s.
- **R-146 (Q73):** the editor's Discard question (`state.editor.leaving`) is in none of the three lists; `sync.dialog` is in App.vue's scopes but not in `escape.ts`'s lists.
- **R-147 (Q74):** the agent's `update_view` ([AGENT-13]) would call `updateView` and get no repair today.
- **R-156 (Q77):** "Restore built-in views" is written both as the command's title (`packages/core/src/commands/views.ts:42`) and as the link's text (`ViewSettings.vue:48`); "Show tasks tagged …" twice (`Chip.vue:14`, `DetailPane.vue:103`).
- **R-157 (Q78):** `ConfirmButton.vue`'s rule is at `:46-54`, not `:47-56`; the table misses `PropertySettings.vue:336-343` (30px) and `app.css:161-174`'s `.dialog-button` (32px).
- **R-175 (Q79):** `movingBlock` is at `ordering.ts:159-178`; `indentTasks` at `operations/tasks.ts:306-314`. `siblingsOf` (`ordering.ts:85-99`) also counts siblings the view's filter hides, so even in a manual, filtered view Tab can indent under a task that isn't shown.
- **R-180 (Q81):** `writeStatus` is at `views.ts:291-294`, `completionChoice` at `:342-352`.
- **R-186 (Q84):** `docs/architecture.md` §4 rule 7 is at `:136`, the sort and grouping row at `:34`.
- **R-192 (Q88):** most of `list-cursor.spec.ts`'s "repeats another spec" pairs don't check the same outcome (only `trash.spec.ts:62` does); Esc then ⇧↓ (`:94`) is end to end only there; deleting the file as the migration says would lose the owner's [PROP-19], [UI-65] and [UI-58] checks (2026-10-01 decisions, Q15 and Q16).
- **R-194 (Q86):** `seed/fixture.ts:38-43` is `:37-42`.
- **R-196 (Q87):** `infra/relay/relay.ts:11,33` is `:12` (the import) and `:34` (the call); `tests/sync/` holds 23 test files plus `harness.ts` and `relay.ts`.
- **R-205 (Q101):** the `pointerup`-only release is at `TaskList.vue:226`.
