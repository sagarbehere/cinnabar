# Scoped review, 2026-11-03 (ADR 170)

Reviewed up to: `b2d072b`

**The sweep** (`perf:sweep`, run alone at `b2d072b`): **passed** in both arrangements (desktop 125 commands, phone 128; 23.8 min). Every step over 200 ms on the main thread, or over 2 s busy, was one excused by name as writing every task (`WRITES_EVERY_TASK`, B-94/B-101):
- *Empty trash*: 481–487 ms, and its undo and redo.
- *Mark processed*, *Inbox: yes / no*, *Someday: yes / no*: 356–371 ms.
- *Complete*: 321 ms.
- *Delete*: 272 ms; its undo and redo 311–312 ms.
- Their idle times: 16–20 s (Evolu's write, B-102).

Two jobs went over their ceilings, both excused: `task.toggleComplete` at 102 queries and `task.delete` at 203. Nothing else went over, so the sweep raises no finding.

Range: `9a517a9..b2d072b` (45 commits). It covers:
- R-351–R-356.
- B-97: role tokens.
- B-98, B-99, B-103, B-104: block moves, `indent-moves.ts`, `drawnAboveAll`, `rebasedFlagsOf`, `readPropertyRowsTx` by chunk, `signIfChanged`.
- B-100: Evolu 8.26.0; `checkWhenShown` replaces the sync timer.
- B-101: the sweep's excuses.
- B-105: `deploy:relay`.
- B-107: `layer-dismiss.ts`.
- B-108: forward on the views screen.
- B-109: `quotedTitle`.
- B-110: `SyncStatus.vue`.
- B-111: the entry field wraps.
- B-112: the notes chip, `builtin-chips.ts`, `chipKey`, `CHIP_FIELDS`.
- B-113: a draft saves as its field goes.
- B-114: a finger's drag. This brought in `holdToLift`, `row-press.ts`'s lift and `heldRow`, `edge-scroll.ts`, `list-surface.ts`, `row-gestures.ts` and `list-drag.ts`.
- B-116: `rowEstimates`, and `framesPass` in the tests.

R-352–R-356 are fixed and still hold:
- No `data-arrangement` remains in `packages/ui/src/components`.
- `--toast-ring` is a `color-mix` of `--toast-ink`.
- `editor-main` is 720px everywhere.
- `flagColumn` is the one encoder of a flag.
- `updateTaskTx` is gone.
- `optionRowsOf` reads `undefined` as unset.

R-351 is half-fixed: see R-357.

The backlog was read first. B-115 (many-parent Indent and Outdent) and B-102 (the bulk write's cost) are not reported again. The backlog check finds one entry left behind after it was done (R-363).

#### R-357 ★ A finger now drags, but the drag's pointer still takes every pointer's move, lift and cancel: R-351's exemption for `drag-pointer.ts` rested on "a drag is a mouse's only", which ADR 191 ended
- **Severity:** debt, ★. The missing check is confirmed. The effect is a suspicion I couldn't reproduce read-only, but it is the same WebKit behaviour B-92 measured: a mouse `pointermove`, and possibly its `pointerup`, sent at the earlier tapped point while a finger is held. Taken by the drag, a stray move jumps the drop indicator to that point and starts the edge scroll if the point is near an edge. A stray lift drops the dragged tasks where the indicator was, with the finger still down. That move is undoable, but it is a reorder or re-nest the person didn't make.
- **Evidence:**
  - The drag's pointer (`packages/ui/src/logic/drag-pointer.ts:28-32`, `:36-41`, `:50-56`) adds `pointermove`, `pointerup` and `pointercancel` on the window with no pointer id. `start(e)` never records `e.pointerId`, and `drop` and `cancel` (`:33-34`) end the drag on any pointer's event. `move` also stores any pointer's event as `last`, and the edge scroll replays `last` each frame (`:27`).
  - f2d39b4 (R-351's fix) has this in its `Sweep:` block: "after: drag-pointer alone takes any pointer's events: a drag is a mouse's only (R-316, D96), and WebKit's stray events are that mouse's own".
  - b6bb2ac (ADR 191) makes a finger's lifted press hand over to this same pointer. In `row-press.ts:165`, `d.intent.move` starts the drag and `release()` stops the press's own pointer-filtered listeners. Its sweep searched the spec's wording ("never drags", "Q93") but not the code exemption that relied on it.
  - The press now has three hand-written pointer filters of its own: `ours` (`row-press.ts:139`), `heldRow`'s `by` (`row-press.ts:75`) and `long-press.ts:46-58`'s `held.id` and `sent`. `press-outside.ts:21-37` and `layer-dismiss.ts:27-37` add two more `lifting` copies. R-351's suggested class guard, one `trackPointer` helper, was not built, and its absence is why the sixth listener could be left out unseen.
  - No test sends another pointer's event during a drag. `drag-pointer.test.ts` and `phone-drag.spec.ts` dispatch one pointer, id 0 by default (`tests/e2e/support/touch.ts:11-13`).
- **Canonical approach:**
  - Every tracker that listens on the window follows only the pointer that started it.
  - `createDragPointer.start(e)` keeps `e.pointerId`, and `move`, `drop` and `cancel` return early for any other id. Esc's `end(false)` is not a pointer event and stays as it is.
  - Then give the five copies one owner in `press-kind.ts`, for example `ownPointer()`: `{ hold(e), owns(e), forget() }`. Use it in `long-press.ts`, `row-press.ts` (the press and `heldRow`), `press-outside.ts`, `layer-dismiss.ts` and `drag-pointer.ts`.
  - Update `docs/owners.md` row 82 to name it.
- **Guard:** a `drag-pointer.test.ts` case: a drag started by pointer 1, then pointer 2's move far away and pointer 2's lift. The drag must neither move nor end, and pointer 1's lift must drop it. Also add the shared helper and a signature, of the `tree-walk` kind, refusing `addEventListener('pointer(move|up|cancel)'` in `packages/ui/src/logic` outside files that import it.
- **Status:** fixed in faad624 (`ownPointer`; the drag follows its own pointer) and its review fixes (signature `unfollowed-pointer-listener`)

#### R-358 B-113's review fix drops a pane's typed text for a deleted task only in the title and notes: a property value typed in the same pane still saves as the pane goes, and fails with "That task doesn't exist."
- **Severity:** debt. This is a half-fixed review F1 of be2359a: the same class, one field over.
- **Evidence:**
  - `packages/ui/src/logic/draft.ts:76`: since B-113, every draft that is still being typed in saves when its component's scope ends.
  - `packages/ui/src/components/DetailPane.vue:56-62`: the title and notes drafts check `props.live(id)` first (a19bc88, from `isLiveTask` through `apps/app/src/state/panes.ts:46-47`).
  - `DetailPane.vue:127`: `<PropertyEditor … @set="(v, typedFor) => run('task.setProperty', { …, tasks: typedFor })">` has no such check. `PropertyEditor.vue:43-54`'s draft emits `set` on its own dispose-save.
  - `task.setProperty` reaches `setPropertyValuesTx`, whose `liveRowsAheadTx` (`packages/core/src/tasks.ts:152-160`) refuses a task in the Trash with `NO_SUCH_TASK`. That is the "That task doesn't exist." problem a19bc88 removed for notes. So a number, text or duration value being typed when another device deletes the task shows that problem.
  - `BulkPane.vue:68-72` (PropertyEditor over `ids`) is the same path for a selection with one task deleted elsewhere. That one is a suspicion: whether the bulk pane goes or only narrows depends on the selection's refresh.
  - [UI-53]'s exception names "the detail pane (its title, its notes)" only, so the spec has the same gap.
  - The sweep of be2359a listed the 7 drafts, but the review fix checked only the two in `DetailPane`'s own script.
- **Canonical approach:**
  - The pane, not each field, decides whether text typed for a task is still wanted. Give `useDraft` an optional `live?: (key) => boolean` that `end` consults before `save`, so the rule lives once in the draft owner.
  - `DetailPane` passes `props.live` to its title and notes drafts and to `PropertyEditor` as a prop, and `BulkPane` passes a check over every id. `PropertyEditor`'s draft drops the save when any task it was typed for has gone, as the row editor does.
  - Widen [UI-53]'s exception to "the detail pane (any field)".
- **Guard:** a `draft.test.ts` case for `live` false on dispose (nothing saved), and the keys-unseen e2e test extended to a property value typed in the pane when the task is deleted elsewhere: no problem toast.
- **Status:** fixed (`useDraft`'s `live`: the detail pane's every field and the pane for several)

#### R-359 `framesPass` is called "the one wait on frames", but two e2e tests still wait on frames inline
- **Severity:** minor (priority 6). This is a half-fixed review F1 of 894031d.
- **Evidence:**
  - b2d072b's message says: "`framesPass` (tests/e2e/support/timing.ts) is the one wait on frames; drag.spec.ts' inline copy and phone-list.spec.ts' use it".
  - Inline copies remain: `tests/e2e/large-list.spec.ts:55` and `tests/e2e/selection-look.spec.ts:94`, each `page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`.
  - `entry-placement.spec.ts:43-51` waits for steady frames (a different wait, which can stay). `support/perf.ts` measures with frames rather than waiting on them.
- **Canonical approach:** `framesPass(page, 2)` in both tests.
- **Guard:** a lint `no-restricted-syntax` entry for `requestAnimationFrame` inside `page.evaluate` in `tests/e2e/*.spec.ts`. Failing that, the reviewer item: a test's frame wait is `framesPass`.
- **Status:** fixed (`framesPass(page, 2)` in both tests)

#### R-360 ADR 190 made Notes a default chip, but the view editor still says the default chips are "the properties", and the Settings label is written twice in one file
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/ChipChooser.vue:87`: "The properties set to “Show as a chip by default” in Settings → Properties." Under ADR 190 decision 3 and [PROP-13], the default chips are now the built-ins marked, then the properties marked. Notes is one by default, so the pill list above this sentence shows "Notes", which the sentence says isn't there.
  - `packages/ui/src/components/PropertySettings.vue:30` defines `CHIP_TEXT = 'Show as a chip by default'` for the built-in row, but `:202` writes the same words as a literal for a property's checkbox. `INHERITED_TEXT` (`:28`) is the file's existing pattern for one label used twice (R-302).
- **Canonical approach:**
  - ChipChooser's note says what the chips are: "The fields set to “Show as a chip by default” in Settings → Properties", or names Notes and the properties.
  - `PropertySettings.vue:202` uses `{{ CHIP_TEXT }}`.
- **Guard:** none worth a gate. The reviewer item for ADR 190's rest: the words that list the default chips.
- **Status:** fixed (ChipChooser says "the fields"; `CHIP_TEXT` used twice)

#### R-361 Which keys a view's chosen chips may name is decided twice: `viewChips` takes a property or a chip-able built-in, but `viewProblems` accepts any known field
- **Severity:** minor (priority 5: a rule enforced in one path and not the other).
- **Evidence:**
  - `packages/core/src/view-chips.ts:32`: a chosen key shows as a chip only if it is a chip-able built-in (`builtins`, from `CHIP_FIELDS`) or a property (`findPropertyByKey`). Anything else is silently left out.
  - `packages/core/src/views.ts:245-248`: `viewProblems` checks the chosen chips through `settingsFields` (`view-fields.ts:33`) with `known`, which is `findField` over every built-in. A view saved by the agent or an import with `chip_props: ["status"]` or `["due_date"]` is therefore accepted with no problem and draws nothing.
  - Before ADR 190 no built-in was a chip, and `notes` was one of these silent keys. B-112 widened `viewChips` but not the check.
- **Canonical approach:** one predicate, "a key a row can show as a chip" (a property's key, or `isChipField`), in `view-chips.ts`. `viewChips` filters by it, and `viewProblems` reports a chosen chip that fails it ("Status can't be a chip."), as `setBuiltinChip` (`operations/settings.ts:29`) already refuses one.
- **Guard:** a `views.test.ts` case built from the catalogue: every built-in not in `CHIP_FIELDS` named as a chosen chip gives a problem, and every one in it gives none.
- **Status:** fixed (`viewProblems` says a chosen non-chip built-in, as `setBuiltinChip`; [PROP-14])

#### R-362 B-109's rule (a task named in text is quoted and cut) misses the drag hint, which ADR 191 now draws at the phone's width
- **Severity:** minor. This is a judgement on scope: the hint's title is a bold span, not a quoted sentence, so B-109's signature can't see it.
- **Evidence:**
  - `apps/app/src/drag.ts:137-140`: "Nest under" followed by `parentTitle`, the whole stored title (`titleOf`), as its own strong part.
  - [CMD-30] (`docs/spec/commands.md:83`) covers "wherever the app's text names a task by its title (a toast, a question, a notice, a problem)". It gives the reason "so a long title doesn't fill a toast on the phone and what follows it stays in view". Here, what follows is "move left or right to change depth" and Esc's key.
  - Before b6bb2ac the hint showed only to a mouse on the desktop. Now a finger's drag shows it on the phone.
  - bab4cd5's sweep searched only the `“${…title` form.
- **Canonical approach:** `parentTitle` goes through `quotedTitle` (or a cut without the quotes, from the same owner, if the bold span stands in for them), so every text that names a task has one length rule.
- **Guard:** none beyond the owners row for `quotedTitle`. A signature can't tell a title from other strong text.
- **Status:** fixed (the drag hint quotes and cuts the title, `quotedTitle`)

#### R-363 B-114 is done but still in the backlog, and the two deploy scripts check a relay's version in two ways
- **Severity:** minor. These are two small items, grouped because each is a single edit.
- **Evidence:**
  - `docs/backlog.md:54` still holds B-114, as a request with "the hard parts" and "about 2–3 units". b6bb2ac and 689f1fb built it, and `docs/progress.md:17` lists it as done. The backlog's rule is that "An entry leaves only with the commit that does it". The iPhone check still to do lives in `progress.md:29`, not in the entry.
  - The two deploy scripts check the relay's version separately:
    - `scripts/lib/deploy-relay.ts:69-75` (`relayVersionCheck`) and `scripts/lib/deploy-web.ts:105-117` (`relayCheck`) each compare a relay's `/version` protocol with the app's and word the mismatch, in different words ("they won't sync until both match" in both).
    - `scripts/deploy-relay.ts:32` reads `infra/relay/package.json`'s pins inline, while `deploy-web.ts` gained `appEvoluVersion` for the app's.
- **Canonical approach:**
  - Remove B-114 from the backlog. The iPhone check stays in `progress.md`'s "Try on the iPhone".
  - `relayVersionCheck` keeps only what is its own (the deployed pin against the answer) and takes the protocol verdict from `relayCheck`. A `relayEvoluPins()` reader goes beside `appEvoluVersion`.
- **Guard:** none for the backlog: `docs:check` could fail when an id in a commit's `feat(B-nn)` subject is still a backlog entry, but that is a new gate and needs the owner's yes (rule 11). For the scripts, jscpd at its current threshold doesn't see two short functions, so the reviewer.
- **Status:** fixed (B-114 out of the backlog; `relayVersionCheck` takes `relayCheck`'s verdict; `relayEvoluPin`)
