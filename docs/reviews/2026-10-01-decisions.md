# Decisions on the architecture review's open questions, 2026-10-01

This file answers the open questions in [2026-10-01-architecture-review.md](2026-10-01-architecture-review.md) (section 3). Each answer covers:
- what the question is about;
- what the code and spec do today, with file:line evidence;
- the options, with their pros and cons;
- the recommendation;
- why it was chosen;
- what it changes: spec IDs, ADRs, review findings and tests.

Line numbers refer to ff4a46c. The code is the same as at 62594e7, where the review was made.

## Status

- **Discussed one by one with the owner in conversation, 2026-10-01:** Q25, Q26, Q27 and Q28. The Q25 toast was a separate yes, also given.
- **Accepted in advance by the owner, 2026-10-01:** the owner decided to go with the recommendation for every remaining question (Q1–Q5, Q8–Q24, Q29–Q35). They asked for this record so that any decision can be read and revisited later.
- Q6 and Q7 were merged into Q28 and Q11 when the review was written, so they have no section here.
- **New questions N1–N8** came up while researching the answers. The owner decided each one in conversation, 2026-10-01; see "New questions".

Each decision still needs its ADR before code, per the owner's rule. The ADRs are grouped under "ADRs to write". An ADR may record a decision here as `accepted (by owner, 2026-10-01, in conversation)` only for points this file settles. Any detail the ADR adds beyond this file is `proposed` until the owner sees it.

## Decisions at a glance

| Q | Topic | Decision | Review findings |
|---|---|---|---|
| Q1 | Yes/no values | "yes"/"no" everywhere. Typed yes/no/true/false all accepted, filters included. The chip shows the property's name when yes. In filters a custom yes/no reads like `inbox` (`urgent`, `!urgent`), and "not set" counts as no. The `.` picker offers Yes/No/Clear. | R-02, R-10, R-01 |
| Q2 | Durations in filters | Filters accept `45m`, `2h`, `1h30m`, `1h 30m`, `1h30` and bare minutes, but not words. They write `1h 30m`. There is one duration reader and writer, in `filter`. | R-02 |
| Q3 | "Next week" | It means the first day of next week under the week-start setting, everywhere. The completion inserts words that read back to that date. | R-04 |
| Q4 | Keys that shadow columns | Keys can't be any `tasks_v` column, any field core adds, or a keyword (including `now`). They can't contain `__` or start with `do_`, `due_` or `deadline_`. A key that breaks the rule anyway is flagged, left out of `tasks_v`, and never renamed automatically. | R-06, R-01, R-51 |
| Q5 | Raw SQL on rename/delete | A rename rewrites the key where it appears as a column name inside `sql:"…"`, using the shared scanner, all or nothing. The delete dialog lists those views, which then need repair. | R-08 |
| Q8 | ⌘1–9 | They follow the sidebar's visual order. One `sidebarOrder()` feeds the sidebar, ⌘N, tooltips, the palette, destinations and Settings. | R-12 |
| Q9 | Toast lifetime | 6 s, in the spec and in `timing.ts`. Hover or focus holds the toast, and leaving gives a fresh 6 s. Lands with R-28's stale-Undo fix. | R-14, R-28 |
| Q10 | New-task preview | The editor lists only what a new task really gets. When the rules fail it lists no inferred rules. One core `newTaskPlan`. | R-15, R-18 |
| Q11 | Grouping | Views group only by top-level task, do date, due date or deadline, and core enforces it. Any other stored grouping needs repair. | R-15, R-18 |
| Q12 | "Due" label, pane roles | "Due" stays (the owner's choice of 2026-09-30). Tooltips and empty text use the full name ("Due date", "Add do date"). Both panes render fields the same way and are one `complementary` landmark via a shared `Pane.vue`. | R-01, R-34 |
| Q13 | View options button | Already specified: the click runs `view.edit`, and the tooltip shows no key. Controls take one command id for both their tooltip and their action. | R-19 |
| Q14 | Storage errors | The app is replaced only when there is no usable database (open failed, needs a newer version, another version has the data open). Other runtime errors show a persistent banner, and the app stays usable. | R-24, R-21 |
| Q15 | ↑↓ in Settings → Properties | Yes, over your own properties, through the shared `ListCursor` and the `selection.up`/`selection.down` commands. | R-25, R-27 |
| Q16 | Selection after removal | One rule everywhere: the next item, or the previous if it was last. Opening a list selects the first. `ListCursor` lives in `ui/logic`. | R-27 |
| Q17 | Import and undo | An import is one undoable step; the stack isn't cleared. Rows whose creation was undone count as absent for a later import. | R-28, R-52 |
| Q18 | The `P` key | `P` is bound to a property by id through one synced setting, defaulting at read time to the property keyed `priority`. Settings has a "Set with P" switch. `P` is not offered when it has no property. | R-31 |
| Q19 | Tailwind | Remove it, but keep its reset as our own `reset.css` (copied verbatim). The snapshots must stay identical. | R-32 |
| Q20 | Component tests | Remove `@vue/test-utils` and `happy-dom`. Logic goes in `.ts` modules with unit tests; components are covered by E2E and snapshots. Add knip. | R-32, R-30 |
| Q21 | Spec-check strictness | The spec/ADR diff rule becomes an error in a `commit-msg` hook. It covers `apps/*/src` and the Tauri config. CI checks each commit separately. | R-36 |
| Q22 | Seed datasets | They move to `@cinnabar/core/seed` and are built through core's Tx functions, with a deterministic id source and a name map. | R-39 |
| Q23 | Docs-only runs | A docs-only change never runs E2E or snapshots. A change to `docs/spec` also runs the unit tests in both tiers. One path classifier. | R-41, R-38 |
| Q24 | Struck-through rows | Delete the struck look entirely. Completing a lingering task ends its countdown. Correct ADR 036's sentence. | R-42, R-33 |
| Q25 | Cycle repair target | The lowest-id task moves to the top level, ordered by id, with a toast. `columnHistory` is removed. | R-47 |
| Q26 | Order-key ties | Jittered keys, plus (key, id) as the position and re-keying twins, in one ordering module. | R-49 |
| Q27 | Concurrent JSON edits | Writes include only changed columns. Inherited fields get one setting row each. Option lists and view settings are last-writer-wins. Removed-but-used options show as "unknown option". | R-50 |
| Q28 | Multi-select under sync | One row per chosen option, like tags. Adding to an inherited value gives inherited plus new. | R-50 |
| Q29 | Duplicate property keys | The lowest id keeps the key. The others become `<key>_2` and so on, by repair, with a toast. Readers show only the lowest id until the repair runs. | R-51 |
| Q30 | Undo after a remote edit | Undo works per row and per column group, and skips rows changed since. Undo stamps this device. Undoing a creation removes the task for good. The toast says what was kept. | R-52 |
| Q31 | Device label | Named at onboarding, prefilled from the platform, stored locally and changeable later. It needn't be unique and is never an identity. `hermes` is reserved. The existing Mac keeps `mac-studio`. | R-53 |
| Q32 | Subtask under a deleted branch | A repair puts it in the Trash with the branch's deletion time. During "Complete all", a new subtask stays open (a valid state). | R-54 |
| Q33 | Per-device sidebar | One shared sidebar. The phone's needs are decided in Phase 5, with "hide on this device" as the expected extension. | R-12 |
| Q34 | Agent `complete_task` | `complete_task(id, subtasks?)`. The argument is required when there are open subtasks. Core holds the rule. `update_task` refuses `status: "done"`. | R-20 |
| Q35 | Retries | `retries: 1` with `failOnFlakyTests: true` everywhere. The run log records `flaky`, and flakes stop counting as escapes. | R-38, R-41 |

## Bugs found while researching these answers

The review didn't list these. Each is small, so it is worth fixing now, before the larger work. Each fix needs a spec ID test.
1. **Yes/no checkbox in the detail and bulk panes.** A task set to yes shows unticked, and the pane can't set it back to no. `PropertyEditor.vue:62` checks `=== true`, but `tasks_v` gives `1`. (Q1)
2. **The `.` picker can't set a yes/no value.** It sends the typed text (`store.ts:1102`), which core rejects (`tasks.ts:219-220`). Numbers go through an unchecked `Number()` (`store.ts:1100`). (Q1)
3. **`P` can jam the keyboard.** With no property keyed `priority`, `P` opens a picker with nothing to show. From then on every key, `Esc` included, is ignored (`App.vue:38`) until a mouse action leaves the list. (Q18; found by reading, not run.)
4. **Completing a task whose countdown is running leaves it on screen, struck through,** until the ring ends, against [CMD-33] (`store.ts:1127-1135`). (Q24; found by reading, not run.)
5. **"Another version is open" would lock the app until restart.** `evolu/web.ts:33-34` forwards only non-null errors, so the app never hears that the wait is over. (Q14)
6. **The View options tooltip names the wrong key,** and `tests/e2e/key-hints.spec.ts:15` asserts it. (Q13)
7. **The toast's live region appears together with its text** (`v-if`), so screen readers may not announce it. Keep the region always present and change only the text. (Q9; accessibility.)
8. **CI's spec check joins all the messages of a push,** so one `no-spec-change:` line waives every commit in it (`scripts/spec-check.ts:43-44`). (Q21)
9. **`npm run lint:deps` doesn't check `apps/`** (`package.json:22`). (Q22)

There is one more, which becomes live only with sync: two properties with the same key make SQLite rename the second `tasks_v` column to `priority:1`. With inheritance on, their values mix (`tasks-view.ts:49`, `:64-65`). Q29 handles it.

The review's own bugs are still open too:
- raw-SQL detection by string (R-05);
- the stale toast Undo (R-28);
- undone creations in the Trash (R-52);
- the UTC "Created" date (R-55);
- `localToday` bypassing the clock (R-04).

## New questions (N1–N8)

These came up while researching the answers. The owner decided each one in conversation on 2026-10-01, as recorded in each entry.

- **N1. The devices screen promises "linked devices", but nothing records them.** *Decided by the owner, 2026-10-01, in conversation: option 1.*
  - **Today:** `docs/spec/ui.md:85` and Phase 4 in `docs/phases.md:58` promise a list of linked devices. Evolu keeps no list of installs, and neither does the data model. Labels needn't be unique (Q31).
  - **More important than the list:** as far as Evolu's design shows, a device can't be unlinked. Anything that holds the recovery phrase is a full member of the account, so a list could never have a working "Remove".
  - **Options:**
    1. No device list. The screen shows this device's name (renamable, Q31), the recovery phrase (hidden until asked), the relay URL and sync status.
    2. A synced `device` table with name, platform, first and last seen. It is permanent under [DATA-23], "last seen" causes a stream of sync writes, and it invites a "Remove" that can't work.
    3. Work the list out from the labels that wrote recently. It is approximate: readers never appear, and twin names merge.
  - **Decision:** option 1. "Linked devices" leaves [UI] Settings. The spec states that locking out a lost device means making a new account and importing an export into it. A device list can come later with its own ADR, if a design for it exists.
  - **What it changes:** `ui.md:85` and `phases.md:58` wording. It goes in the "Device label" ADR (Q31).
- **N2. Who "signs" a repair's writes?** *Decided by the owner, 2026-10-01, in conversation: option 2.*
  - **Today:** each device signs the same repair with its own name (`packages/core/src/cycles.ts:36`), so after sync the credit is random. The footer's time is the repair's time whoever is named.
  - **Options:**
    1. Repairs leave `updated_by` alone. The footer then pairs an old name with the repair's new time.
    2. Repairs sign with a fixed reserved label, `repair`, shown as "fixed automatically".
    3. Today's behaviour: a random, misleading name.
  - **Decision:** option 2. `repair` is reserved like `hermes` (Q31): no device may use it, and it is shown as "fixed automatically". Every device writes the same value, so sync has nothing to disagree about. This applies to Q25, Q29 and Q32.
  - **What it changes:** [DATA-09] (reserved labels), [TREE-09], [DATA-39], [TREE-18]. It goes in the "Invariants under sync" ADR.
- **N3. Are views the agent creates pinned by default?** *Decided by the owner, 2026-10-01, in conversation: option 2.*
  - **Today:** the app pins a new view. `create_view` (`docs/spec/agent-api.md:30`) has no detail. The sidebar is shared (Q33), so an agent's pinned view appears on every device.
  - **Options:**
    1. Pinned by default, like the app. The agent can then clutter the shared sidebar with views made to answer one question.
    2. Not pinned unless asked: `create_view` takes `pinned`, defaulting to no. The view is still in Settings → Views and the palette.
    3. No view creation by the agent.
  - **Decision:** option 2. `create_view(…, pinned?)` defaults to unpinned, and the agent passes `pinned: true` when you ask for a view. `list_views` reports whether each view is pinned, so the agent can say where to find what it made.
  - **What it changes:** `agent-api.md` (the `create_view` and `list_views` rows, and a new [AGENT] rule). It goes in the "Core operations addressed by id" ADR (Q34).
- **N4. The detail pane's accent pill.** *Decided by the owner, 2026-10-01, in conversation: option 3.*
  - **Today:** the detail pane draws the priority value as an accent pill, as in the mock (`docs/design/reference-html/paper-today-desktop.html:114`). It picks the property by the literal key `priority` (`packages/ui/src/components/PropertyEditor.vue:58`), so a rename loses the pill.
  - **Options:**
    1. The pill follows the property bound to `P` (Q18). This ties a look to a key binding.
    2. Keep the literal `priority`. This is the special case R-31 removes.
    3. Drop the pill: every property value looks the same.
    4. Show each select value in its option's colour ([DATA-12] stores one; nothing sets or shows it). This is a new feature.
  - **Decision:** option 3. The detail pane shows every property value the same way, with no accent pill. The `primary` class and its CSS go.
  - **What it changes:**
    - a Deviations entry in `docs/spec/ui.md`: the mock's accent pill for Priority isn't used, and all property values look alike (owner's choice, 2026-10-01);
    - R-31 loses one of its literals;
    - Q18 no longer needs to say anything about the pill.

    Delete and re-record the detail-pane snapshots that show a priority value, per progress.md pattern K, with a `visual-change:` line.
- **N5. What typed "next week" means.** *Decided by the owner, 2026-10-01, in conversation: option 1, "last week" included.*
  - **Today:** typed dates go to chrono, which reads "next week" as today + 7 and "last week" as today − 7. [CMD-21] (`docs/spec/commands.md:98`) says nothing specific about either. Q3 made the "Next week" item mean the first day of next week, by the week-start setting.
  - **Options:**
    1. Typed "next week" means the first day of next week, the same as the item and the filter's `next_week`.
    2. Keep today + 7, so clicking and typing give different dates.
    3. Make the item mean today + 7 too. This undoes Q3 and disagrees with the filter.
  - **Decision:** option 1.
    - Typed "next week" gives the first day of next week by the week-start setting ([DATA-27]).
    - Typed "last week" gives the first day of last week, for symmetry.
    - "next month" and other phrases keep chrono's reading. Nobody has asked for a change.
    - The override lives in the one date reader R-04 creates.
  - **What it changes:** [CMD-21] gains those two sentences. It goes in the "Next week follows the week start" ADR (Q3).
  - **Tests:** over all 7 × 7 combinations of today and week start, typed "next week" equals the "Next week" item and `resolveRelRange('next_week')[0]`, and "last week" equals the start of `this_week` minus 7 days. The filter has no `last_week`, and none is added.
- **N6. A new property that reuses a deleted key brings old views back.** *Decided by the owner, 2026-10-01, in conversation: option 4.*
  - **Today:** views name properties by key. Deleting a property lists the views that use it ([PROP-11]), and they need repair ([PROP-12]). A new property with the same key silently makes them work again, now reading the new property. They show "needs repair" only if their filter no longer compiles.
  - **Options:**
    1. Views refer to properties by id. This is the cleanest in theory, but it is a large change to every stored view, and raw SQL still uses keys.
    2. A deleted key stays reserved while views use it. This can't be enforced across devices, and it blocks recreating something deleted by mistake. (The first draft of this file recommended this; on closer study it lost.)
    3. On delete, mark the references as pointing at a deleted property. This rewrites views, against [PROP-12], and a deliberate recreate doesn't fix them.
    4. Accept revival and say so when it happens.
  - **Decision:** option 4.
    - When a new property, or a renamed one, takes a key that existing views reference (raw SQL included, using Q5's scanner), the create or rename step says so before saving: "3 views use `estimate` and will start using this property", with their names.
    - Views whose filter no longer compiles against the new type still need repair, as today.
    - Revival under sync (a key created on another device) is not announced. The views simply work or need repair.
  - **What it changes:** a sentence in [PROP-11] or a new [PROP] rule (numbered when written, after [PROP-23]). It goes in the "Property keys" ADR (Q4, Q5).
  - **Tests:**
    - creating a property whose key two broken views use lists both before saving, and afterwards they work;
    - a type that doesn't fit leaves them needing repair.
- **N7. A type change can quietly change what a view's raw SQL means.** *Decided by the owner, 2026-10-01, in conversation: option 1.*
  - **Today:** a type change rechecks normal filter conditions against the new type, but raw SQL is only checked for column names. Example: a select becomes a multi-select ([PROP-08], allowed directly). `sql:"priority = 'opt-p1'"` then matches nothing, because the value is now a list. The view goes empty with no "needs repair".
  - **Options:**
    1. Warn at the change: list the views that use the key in raw SQL.
    2. Flag those views "needs repair" until re-saved. This needs a new stored, synced flag and raises false alarms.
    3. Refuse the type change while raw SQL uses the key.
    4. Leave it silent.
  - **Decision:** option 1.
    - The type-change step ([PROP-08] direct changes and [PROP-09] conversions) lists the views that use the property's key in raw SQL, found with Q5's scanner: "These views use `priority` in raw SQL and may need checking: …".
    - Nothing is changed automatically.
    - No warning is shown when the stored form doesn't change (text ↔ long_text, number ↔ duration).
    - Under Q28, select ↔ multi_select changes the stored form, so it warns.
  - **What it changes:** [PROP-08]/[PROP-09] gain the warning, next to [PROP-11]'s delete list. It goes in the "Property keys" ADR (Q4, Q5).
  - **Tests:**
    - select → multi_select with a view whose raw SQL names the key lists that view;
    - number → duration lists nothing;
    - a view that names the key only in normal conditions isn't listed here (those are rechecked as today).
- **N8. ⌘ numbers in Settings → Views.** *Decided by the owner, 2026-10-01, in conversation: option 1.*
  - **Today:** the selected view's panel says where it sits (`apps/app/src/store.ts:1658-1659`). A built-in view shows its ⌘ number. Your own view shows only its group, even when it has a number, which it will more often once ⌘1–9 follow the sidebar (Q8).
  - **Options:**
    1. Show both when there are both.
    2. Keep it as it is.
    3. Show only the ⌘ number when there is one.
  - **Decision:** option 1.
    - Your own view reads "in the 'Home' group · ⌘8" (or "in Saved views · ⌘8").
    - A view past the ninth shows only its group.
    - A built-in view keeps "⌘3".
    - The number comes from Q8's `sidebarOrder()`, the same as the sidebar tooltip and the palette.
  - **What it changes:** [UI-58]'s description of the panel. It goes in the "UI rules settled after the architecture review" ADR.
  - **Tests:** [UI-58]: your own view in the first group shows its group and the same ⌘ number as its sidebar tooltip.

## ADRs to write

Each ADR comes before the code it governs. They are grouped so that related decisions are read together.

| ADR | Covers | Amends |
|---|---|---|
| Invariants under sync: deterministic repairs | Q25, Q29, Q32 (and N2) | [TREE-09], ADR 032's assumptions |
| Order keys under sync | Q26 | [TREE-05] |
| What syncs, and how values merge | Q27, Q28, Q33 | ADR 014 (G6) |
| Undo under sync | Q30, Q17, the "creation undone" marker (R-52) | ADR 013, [CMD-15]–[CMD-17] |
| Device label | Q31 (and N1) | [DATA-09], [UI-23] |
| Core operations addressed by id; the agent completes with a choice | Q34, R-20 (and N3) | ADR 044 |
| Values are written and read the same way everywhere | Q1, Q2 | [PROP-15], [PROP-20], the filter grammar |
| Next week follows the week start | Q3 (and N5) | [CMD-43], ADR 040 |
| Property keys: reserved names and renames inside raw SQL | Q4, Q5 (and N6, N7) | [DATA-26], [PROP-06], [PROP-11] |
| Views group by top-level task or a built-in date | Q11 | ADR 008 |
| The `P` key is bound to a property by id | Q18 | `commands.md` keymap |
| UI rules settled after the architecture review | Q8, Q9, Q10, Q12, Q15, Q16 (and N4, N8) | [UI-58], [UI-65], [DROP-08] |
| Where errors are shown | Q14 | none |
| No Tailwind; scoped CSS, one reset, and the test layers | Q19, Q20 | ADR 018 |
| The spec/ADR diff rule is an error at commit time | Q21 | none |
| Seed datasets live in core | Q22 | none |
| Test tiers: docs-only runs and retries | Q23, Q35 | ADR 042 |

Q13 needs no ADR. It is a bug against [UI-04] and [UI-61]. Q24 needs no new ADR, only a dated correction note in ADR 036.

## New spec IDs

They are assigned here in one pass, so they don't collide.

| ID | Rule | From |
|---|---|---|
| [CMD-45] | ⌘1–9 follow the sidebar's visual order | Q8 |
| [CMD-46] | What undo says when another device changed something since | Q30 |
| [UI-72] | Toasts: 6 s, held while hovered or focused | Q9 |
| [UI-73] | When storage fails: replace, banner or toast | Q14 |
| [UI-74] | The selection after the selected item goes | Q16 |
| [UI-75] | A yes/no chip shows the property's name when yes | Q1 |
| [DATA-39] | Duplicate property keys are repaired (the lowest id keeps it) | Q29 |
| [DATA-40] | Multi-select values are one row per chosen option | Q28 |
| [TREE-18] | A live task under a deleted parent joins the deletion | Q32 |
| [AGENT-11] | `complete_task` needs a choice when there are open subtasks | Q34 |
| [AGENT-12] | `update_task` can't complete a task | Q34 |
| [PROP-21] | Yes/no is shown as yes/no and read from yes/no/true/false | Q1 |
| [PROP-22] | A property whose key the app now reserves is flagged | Q4 |
| [PROP-23] | The "Set with P" switch | Q18 |
| [FILT-20] | Duration forms in filters | Q2 |
| [VIEW-18] | Allowed groupings | Q11 |
| [EXP-07] | An import is one undoable step | Q17 |

---

## The decisions in full

### Q1. Yes/no values

**What it's about.** A yes/no property (say "Urgent") holds yes or no. The question is which words the app uses for it, in what it shows and in what it accepts. Today the same task can read as "urgent" on its chip, "urgent yes" in the row editor, "true" in the rule editor, and `urgent = true` in a filter. And typing "yes" works in quick entry but fails in the rule editor and in filters.

**Today.**
- *Storage.* The value is stored as JSON `true`/`false` (`packages/core/src/tasks.ts:219-221`, `:230`). `tasks_v` gives it back as `1`, `0` or `null` (probe). Only the built-in `inbox` and `someday` turn "not set" into `0` (`packages/storage/src/tasks-view.ts:23`, `:57`). A custom yes/no that was never set stays `null`.
- *What is accepted when typed:*
  - quick entry: yes, no, true, false (`packages/core/src/quick-entry.ts:97`, `:141`; spec [CMD-39]);
  - "convert values": the same four (`packages/core/src/properties.ts:173`; spec [PROP-15]);
  - the rule editor: only `true`/`false` (`packages/ui/src/logic/editor.ts:114-115`);
  - filters: only `true`/`false` (`packages/filter/src/grammar.peggy:73-74`, `packages/filter/src/parse.ts:133`). Probe: `urgent = yes` fails with "urgent needs true or false.";
  - the `.` property picker: offers `Set to "yes"` as free text (`apps/app/src/store.ts:1039`). It then sends the string `"yes"` (`:1102`), which core rejects (`tasks.ts:219-220`). **A yes/no can't be set from the picker at all**, with any word.
- *What is shown:*
  - row chip: the property's **key**, only when yes (`packages/ui/src/logic/format.ts:113-114`);
  - entry summary and row-editor tints: "yes"/"no" (`packages/ui/src/logic/quick-entry.ts:34`, `:159`);
  - "convert to text": "true"/"false" (`packages/core/src/properties.ts:150`), as [PROP-15] says;
  - rule editor: "true" (`editor.ts:77`);
  - filter text: `urgent = true` (`packages/filter/src/format.ts:95`). The built-ins read as bare words, `inbox` and `!inbox` (`format.ts:50`; [DATA-28], [DATA-30]);
  - Help → Creating tasks: "`yes` · `no` · `true` · `false`" (`packages/core/src/creating-help.ts:71`).
- *Panes (a bug the review missed).* The detail and bulk panes show a checkbox that is ticked only when `field.value === true` (`packages/ui/src/components/PropertyEditor.vue:62`). The value they get is the raw `tasks_v` number `1` (`apps/app/src/store.ts:1789`, `:1821`), because `decodeTaskRow` doesn't decode booleans (`packages/core/src/query.ts:118-124`). So a task set to yes shows an **unticked** box. Clicking it sends `true` again, so the pane can't turn a yes into a no. (Found by reading the code and a probe of the row values; not run in the UI. No fixture has a yes/no property, so no E2E test covers this.)
- *"Not set" versus "no".* [DATA-31] says an inherited field with no value is "empty (no, for booleans)". That holds for `inbox` and `someday` only. For a custom yes/no, probe: `urgent = false` matches only the task set to no, not the one never set; `urgent != true` matches both. The pane shows both as an unticked box. So the panes treat "not set" as no, and the filter doesn't.

**Options.**
1. **"yes"/"no" everywhere; a yes/no reads in filters like `inbox` does.** Display says yes/no. Every input accepts yes, no, true and false. A filter writes `urgent` and `!urgent`, and "not set" counts as no in filters too, as it already does for `inbox` and `someday`.
   - Pro: one vocabulary, the one the UI already uses for the type ("Yes/no"). Custom yes/no fields behave exactly like the two built-in ones.
   - Con: the most changes, including a small grammar change and one change in what matches.
2. **"yes"/"no" in display and input; filters keep `= true`/`= false` but also accept yes/no.**
   - Pro: smaller.
   - Con: the filter pill still shows `urgent = true` beside a chip that says "Urgent". Custom and built-in yes/no fields still read differently in filters. `urgent = no` still misses tasks that were never set.
3. **"true"/"false" everywhere.**
   - Pro: matches the filter language as it is now.
   - Con: the UI, the help and the spec all call the type "yes/no". Quick entry is meant to be typed (and dictated) like speech, and nobody says "urgent true".
4. **Fix only the bugs (pane, picker) and leave the words.**
   - Con: leaves six readers and writers that disagree, which is the problem R-02 is about.

**Recommendation.** Option 1. Concretely:
1. **Words shown.** A yes/no value is shown as "yes" or "no" wherever it appears as text: the entry summary, row-editor tints, the rule editor, "convert values" to text, and filter text. "true"/"false" are never shown. The panes keep the checkbox.
2. **Chip.** In a view's chips, a yes/no property shows its **name** ("Urgent") when yes, and nothing when no.
3. **Words accepted.** yes, no, true and false, in any case, are accepted everywhere a yes/no value is typed: quick entry, the rule editor, "convert values" and filters. There is one reader, in `filter`, used by all of them. It is part of R-02's codec.
4. **Filter syntax.**
   - A yes/no property is written like `inbox`: a bare `urgent` means "urgent is yes", and `!urgent` means "not yes".
   - `urgent = yes` and `urgent = no` also parse. So do `= true` and `= false`, so existing typed filters keep working.
   - The text the app writes is `urgent` for `{eq: true}` and `urgent = no` for `{eq: false}`. It can't write `!urgent` for `{eq: false}`, because [FILT-06] needs the text to parse back to the same tree. `inbox = false` becomes `inbox = no` the same way.
   - Stored filters are JSON trees, so nothing stored changes.
5. **"Not set" reads as no, everywhere.** `tasks_v` gives every yes/no field (built-in or custom, inherited or not) `0` when it has no value, as it already does for `inbox` and `someday`. The `__own` column stays empty, so inheritance and [TREE-15] are unchanged. Two things follow, and both already apply, silently, to `inbox` and `someday`:
   - `no urgent` and `has urgent` are rejected as filters ("A yes/no is never empty: use `!urgent`").
   - The rule editor offers only "set to" and "clear" for a yes/no field, not "set if empty". "Set if empty" checks the effective value, so it would never fire.
6. **Picker.** `.` on a yes/no property offers "Yes", "No" and "Clear", like a select. No free text.
7. **Panes.** `decodeTaskRow` turns every yes/no column (effective and `__own`) into `true`/`false`, driven by the field catalogue (R-10). That fixes the unticked-box bug.

**Why.** The type is already called "yes/no" in the field list (`packages/ui/src/logic/quick-entry.ts:59`), in Help and in the spec ([CMD-37], [CMD-39], [DATA-31], ADR 020). Accepting all four words costs nothing and breaks nothing; showing two different pairs is what confuses.

The filter part is the real choice. The app already has two yes/no fields, `inbox` and `someday`, and they read as bare words with "not set" meaning no. Making custom yes/no fields work the same way gives one rule instead of two. It also makes the filter agree with what the pane shows: a task never marked urgent shows an unticked box, so `!urgent` should find it, and today `urgent = false` doesn't.

Option 2 keeps that split, and keeps `true` in the pill. Option 3 goes against the app's own name for the type. Option 4 doesn't touch the cause.

**What it changes.**
- **Spec:**
  - [PROP-15]: to text gives `yes`/`no`; from text still accepts all four words.
  - New [PROP-21]: yes/no is shown as yes/no and read from yes/no/true/false everywhere. The chip shows the name when yes.
  - [CMD-39]: unchanged.
  - [DATA-31]: "no, for booleans" becomes true of every yes/no field, not only inherited ones. Say so.
  - [FILT-16]: a yes/no field is never empty.
  - [FILT-17]: `is_empty`/`not_empty` are not valid on yes/no.
  - Grammar section: the bare-word form for any yes/no field. Update `docs/generated/filter-grammar.md` via `npm run docs:gen`.
  - [INV-25]: widen from `inbox`/`someday` to every yes/no field (`urgent` → set yes, `!urgent` → set no).
  - [DROP-06]: "set if empty" doesn't apply to yes/no.
  - New [UI-75] for the yes/no chip.
- **ADR:** yes (behaviour changes in filters and display). It can be shared with Q2.
- **Review findings:** R-02 (codec), R-10 (decoding), R-01 (the catalogue says which fields are yes/no; `BOOLEAN_FIELDS` goes).
- **Tests:**
  - A table test: for each entry point (quick entry, picker, rule editor, convert, filter), each of `yes`/`No`/`TRUE`/`false` gives the same value. Each display gives yes/no.
  - [FILT-05]/[FILT-06] property tests with yes/no properties in the arbitraries.
  - [FILT-13]: `!urgent` and `urgent = no` match a task with no value, in SQL and in the reference evaluator.
  - [INV-25] for a custom yes/no.
  - An E2E test: a yes shows as ticked in the detail pane, unticking it saves no, and `.` → Urgent → "No" works. The fixture needs a yes/no property; none exists today.

---

### Q2. Durations in filters

**What it's about.** The app shows a duration as `1h 30m` (chips, panes, picker). If you type that into a filter, `estimate < 1h 30m`, it fails with "Expected "&", "|", or end of input but "3" found". The filter only takes `1h30m` (no space), `90m` or `90`. And the filter's own summary pill writes `1h30m`, a third spelling.

**Today.**
- The filter grammar accepts `<n>h`, `<n>h<m>m` and `<n>m` (`packages/filter/src/grammar.peggy:77-79`), and a bare number for durations (`packages/filter/src/parse.ts:125-126`).
- Probe:
  - `estimate < 1h 30m` fails;
  - `estimate = 1h30` fails, although [PROP-20] accepts `1h30` everywhere else;
  - `estimate = 1h30m` and `estimate = 90` both work.
- The filter writes `1h30m` (`packages/filter/src/format.ts:107-111`).
- The app shows `1h 30m` ([UI-13]; `packages/ui/src/logic/format.ts:30-35`). The rule editor shows `90m` (`packages/ui/src/logic/editor.ts:76`), against [UI-13].
- The reader everywhere else is `parseDuration` (`packages/core/src/dates.ts:9-12`), which also takes words ("1 hour 30 minutes").
- [PROP-20] lists the places a duration is typed, and filters are not among them. ADR 041 calls filters "a stricter language".
- Help → Filter syntax shows `estimate < 60m`, "Durations in `m` or `h`" (`packages/core/src/filter-help.ts:56`).

**Options.**
1. **Stay strict.**
   - Pro: no change.
   - Con: what the app shows can't be pasted into a filter. The pill shows yet another spelling. The error message doesn't help.
2. **Accept every short form, and write `1h 30m`.** That is `45m`, `2h`, `1h30m`, `1h 30m`, `1h30` and a bare number. Not words.
   - Pro: anything the app shows reads back. The pill, chips and panes all show `1h 30m`. Small grammar change, no ambiguity.
   - Con: two spellings of the same thing in typed filters (already true: `90` and `90m`).
3. **Accept everything [PROP-20] accepts, words included** ("1 hour 30 minutes").
   - Pro: one rule for all typing.
   - Con: puts unit words into a symbol-based language. In the quick filter, plain words mean a title search ([UI-59]), so `estimate < 1 hour` mixes two readings. Lists like `[1 hour, 30 minutes]` get awkward. Nobody needs it, because the filter is typed by someone writing a filter, not dictating a task.

**Recommendation.** Option 2:
- **Accepted:** in a filter, a duration is `<n>m`, `<n>h`, `<n>h<m>m`, `<n>h <m>m`, `<n>h<m>`, or a bare number of minutes.
- **Not accepted:** words, `min`/`hr`, decimals and days. The error says "estimate needs a duration such as 45m or 1h 30m".
- **Written:** `45m`, `2h`, `1h 30m`, the same as [UI-13].
- **One reader and one writer.** `parseDuration` and `formatDuration` move to `filter`, which has no dependencies, as R-02 proposes. The grammar's duration rule recognises the short shapes and gets the minutes from that function. Core, ui and the grammar all use the same pair. `formatMinutes` (`core/src/properties.ts:141`), the copy in `filter/src/format.ts:107` and the `90m` branch in `editor.ts:76` are deleted.
- **Help.** Filter syntax shows `estimate < 1h 30m` with "Durations: `45m`, `2h`, `1h 30m`; not words".

**Why.** The rule the user can see is "what the app shows, you can type". Option 2 meets it without making the filter language looser than it needs to be. Option 1 fails that rule in the most visible place: the filter pill disagrees with the chip next to it. Option 3 adds grammar for a way of typing that only quick entry needs, and quick entry already has it.

**What it changes.**
- **Spec:**
  - New [FILT-20] listing the duration forms and the written form.
  - [PROP-20] gets a pointer: "filters accept the short forms only ([FILT-20])".
  - [UI-13]: unchanged; the rule editor starts obeying it.
  - Regenerate `docs/generated/filter-grammar.md`.
- **ADR:** yes, shared with Q1.
- **Review findings:** R-02.
- **Tests:**
  - A [FILT-20] table of accepted and rejected strings.
  - For n from 0 to 10 000 minutes, parsing the written form gives n back.
  - [FILT-05]: canonical text writes `1h 30m`.
  - [UI-13]: the rule editor shows `1h 30m`.
  - The Filter-syntax help test runs the new example.

---

### Q3. "Next week"

**What it's about.** The date pickers and the entry row's date list have a "Next week" item. It always means "next Monday". The filter's `next_week` follows the week-start setting. With weeks starting on Sunday, `do in next_week` covers Sun 4 Oct to Sat 10 Oct, but "Next week" in the picker on Saturday 3 Oct sets Monday 5 Oct, not Sunday 4 Oct.

**Today.**
- The picker shortcut is `parseDateInput('next monday', today)` (`apps/app/src/store.ts:954`).
- The completion list inserts the words `next monday` (`packages/ui/src/logic/quick-entry.ts:119`).
- The spec fixes this: [CMD-43] says "Next week (next Monday)". ADR 040 decision 4 names the list.
- The filter: `next_week` starts at `startOfWeek(today, weekStart) + 7` (`packages/filter/src/dates.ts:72-75`; [FILT-02]). Inverting `do in next_week` sets do to that first day ([INV-10]).
- The week start is a synced setting ([DATA-27]; `packages/core/src/settings.ts:20-22`). The calendar already uses it ([UI-47]; `store.ts:957`).
- Probe, chrono's reading of words:
  - `next monday` always gives the first day of next week for a Monday start. That's why nobody has noticed.
  - `next <weekday>` is wrong for other starts. For example, with a Tuesday start on Mon 28 Sep, `next tue` gives 6 Oct, while next week starts 29 Sep. This fails in 21 of the 49 combinations of today and week start.
  - Typed "next week" gives today + 7 (from Wed 30 Sep, Wed 7 Oct). That is a third meaning.

**Options.**
1. **"Next week" means the first day of next week, by the week-start setting.**
   - Pro: one meaning for "next week" across pickers, quick entry, filters and inversion. Nothing changes for Monday-start users.
   - Con: the inserted words have to be chosen with care (see below).
2. **Always Monday, but label it "Next Monday".**
   - Pro: honest and trivial.
   - Con: two meanings of "next week" remain (the item and the filter).
3. **Remove the item.**
   - Con: loses a shortcut people use, with no gain.

**Recommendation.** Option 1:
- **One function.** `filter`'s dates module gets `startOfNextWeek(today, weekStart)`, the first day of `next_week`'s range. Every "Next week" uses it.
- **Pickers.** The "Next week" shortcut's value is that date. The date pickers get the week start already (`store.ts:926`).
- **Completion list ([CMD-43]).** Label "Next week", with that date shown on the right. The inserted words are the shortest ones quick entry reads back as that date:
  - `tomorrow` when it is tomorrow;
  - the weekday's name (`sun`) when it is 2 to 6 days away;
  - `next <weekday>` when it is 7 days away.

  The probe checked all 49 combinations of today and week start: each reads back to the right date. `dateItems` gets the week start through its context.
- **Unchanged.** Typed "next week" keeps chrono's meaning for now (new question N5, below).

**Why.** The week-start setting exists so that "week" means one thing on every device and for the agent ([DATA-27]; `docs/open-questions.md:111`). A shortcut that ignores it is the odd one out. The filter, its inversion and the calendar already follow it.

Option 2 makes the label honest but leaves two meanings. Option 3 removes a feature to avoid a small fix. Picking the inserted words by distance is needed because chrono's `next <weekday>` doesn't mean "the one in next week" for most week starts.

**What it changes.**
- **Spec:**
  - [CMD-43]: "Next week (next Monday)" becomes "Next week (the first day of next week, by the week-start setting, [DATA-27])".
  - The date pickers' shortcuts get the same sentence. They are named in ADR 022 but no spec rule states them. Add it to [UI-47] or [CMD-14].
- **ADR:** yes, a short one. It amends [CMD-43] and ADR 040's list. It can go with the R-04 clock work.
- **Review findings:** R-04 (removes the two hard-coded `next monday`s and one more week-start default).
- **Tests:**
  - A unit test over all 7 × 7 combinations of today and week start: the picker item's date equals `resolveRelRange('next_week')[0]`, and the completion's inserted words read back, through `parseQuickEntry`, to the same date.
  - An E2E test with `?today=` and a Sunday week start: "Next week" in the do-date picker sets the Sunday.

---

### Q4. Property keys that shadow columns

**What it's about.** Each custom property becomes a column of `tasks_v`, named by its key. If the key equals a column the app already has, the two collide and the app reads the wrong one. Example: a text property keyed `deleted_at` with the value "hello". It is invisible, and `deleted_at = hello` matches nothing, because the filter sees the built-in column. ADR 035 will add more built-in columns (a time, a zone and an instant for due and deadline), so a key that is fine today can collide tomorrow.

**Today.**
- `isValidPropertyKey` (`packages/filter/src/fields.ts:72-74`) checks `RESERVED_NAMES` (`:65-69`). That set misses `deleted_at` and `purged_at`, which are real `tasks_v` columns (`packages/storage/src/tasks-view.ts:93`), and it lists `is_deleted`, which isn't one.
- Probe: `deleted_at`, `purged_at`, `open_descendant_count`, `now`, `due_time` and `deadline_at` are all accepted as keys today.
- `open_descendant_count` is added to every row by core (`packages/core/src/query.ts:157`). A property with that key and the value 42 reads back as 0 (probe).
- ADR 035 decision 4 adds `now` to the filter language, so a property keyed `now` would later clash with `deadline < now`.
- The `__rank`/`__own`/`__from` suffixes are blocked (`fields.ts:73`). [DATA-26] lists only `__rank` and `__own`.
- `tasksViewColumns` (`fields.ts:115-123`) is a second hand-made list. R-06 covers this.
- Synced or imported defs aren't checked at all (R-51).
- Whether the owner's own data has such a key is unknown. No code path warns about it.

**Options.**
1. **Fix the list only.** Derive it from one catalogue (R-06). Deal with future columns when they are added.
   - Con: ADR 035's columns can still collide with keys created before Phase 4. An existing collision stays silent.
2. **Fix the list, reserve what's coming, and flag any collision that exists anyway.** That covers ADR 035's columns and `now`. "Flag" means the property is shown as needing a new key, never renamed silently.
   - Pro: closes today's hole and the known future one. Has one rule for the unforeseen case, the same "flag, don't change" rule as [PROP-12].
   - Con: a little UI (one message and the existing rename).
3. **Rename colliding keys automatically**, on upgrade or when one arrives by sync.
   - Con: a write at start-up is the R-45 problem. A fresh device can overwrite another device's choice, and two devices can race the user's own rename. It also changes the user's filter text without asking.
4. **Give property columns their own namespace in `tasks_v`** (say `p_estimate`).
   - Pro: no collision, ever.
   - Con: breaks every raw `sql:"…"` that names a property ([FILT-18] and Help say keys are column names). It needs a migration of stored views and changes a documented surface.

**Recommendation.** Option 2.
1. **The rule ([DATA-26], rewritten).** A property key:
   - matches `[a-z][a-z0-9_]*` ([DATA-11]);
   - does **not contain `__`**. This is reserved for the columns the app derives from a key. It replaces the three suffix checks and covers any later ones, such as a time column for date properties;
   - is not a `tasks_v` column, a field core adds to task rows (`open_descendant_count`), or a filter keyword, including `now` from ADR 035;
   - does **not start with `do_`, `due_` or `deadline_`**. These are reserved for ADR 035's new columns, whose names that ADR leaves open, so the prefixes are reserved rather than guessed names.
2. **One catalogue.** The reserved names come from R-06's catalogue of `tasks_v` columns (built on R-01), the keywords, and the prefixes. `RESERVED_NAMES` and `tasksViewColumns` are derived from it. An integration test makes the catalogue fail loudly if someone adds a column without listing it.
3. **A key that breaks the rule anyway.** This covers today's data, a def synced from an older app, or an import. Core finds it when loading the schema, and then:
   - leaves its column out of `tasks_v` (its values stay stored, untouched);
   - keeps it in Settings → Properties, with "The app now uses this key; give it a new one" and the existing rename ([PROP-05]/[PROP-06]);
   - marks views that use it as needing repair.

   Nothing is renamed automatically.
4. **Existing data.** An existing colliding property doesn't need a rename by code. The check above shows it, and the owner renames it once. Before shipping, run the check once, read-only, on the owner's data to know whether there is anything to rename.

**Why.** The collision is silent and wrong, so it must be impossible from now on, and visible when it happens anyway.

Reserving the three date prefixes costs almost nothing: few people name a property `due_something`. It removes the one collision we already know is coming, without deciding ADR 035's column names now. Banning `__` anywhere is simpler and safer than listing suffixes one by one.

Flagging, not renaming, follows the app's rule for broken references ([PROP-12]: "flagged … not silently changed"). It avoids start-up writes under sync (R-45).

Option 4 is the cleanest in theory, but it breaks the raw-SQL surface that Help documents, for a problem that the rule and the check already solve.

**What it changes.**
- **Spec:**
  - [DATA-26] as above (it also lists `__from`, which R-06 noted).
  - [PROP-12]: add "or that use a property whose key the app now reserves".
  - New [PROP-22] for how such a property shows in Settings → Properties.
  - [FILT-18]: the list of columns raw SQL may name comes from the same catalogue.
- **ADR:** yes, shared with Q5. It also records the prefixes reserved for ADR 035, and ADR 035 should link to it.
- **Review findings:** R-06 (this is its "decide what happens", step 4), R-01, R-51 (the same check runs on synced and imported defs), R-45 (why there's no automatic rename).
- **Tests:**
  - [DATA-26]: a property test that no valid key equals a catalogue name or keyword, contains `__`, or starts with a reserved prefix.
  - An integration test on both adapters: the real projection's column names equal the catalogue plus the property-derived columns.
  - A core test: a def keyed `deleted_at`, written directly as sync would write it, is left out of `tasks_v` and reported. A view using it needs repair. Renaming the key clears both.

---

### Q5. Raw SQL on rename or delete

**What it's about.** A view can contain raw SQL, e.g. `sql:"estimate > 30"`. When you rename the property `estimate` to `effort`, the app rewrites every normal use of the key in views ([PROP-06]), but not the text inside `sql:"…"`. When you delete a property, the "which views use it" list ([PROP-11]) leaves out views that use it only in raw SQL.

**Today.**
- Rename rewrites filter conditions, sort, grouping, chips and rules (`packages/core/src/properties.ts:67-82`). It finds views with `viewFields`/`filterFields` (`:27-43`), which skip `sql` nodes.
- Probe: after renaming `estimate` → `effort`, the view's filter is still `{"sql":"estimate > 30"}`. The view then needs repair, because the raw-SQL check finds an unknown column (`packages/filter/src/validate.ts:24`, `:148-213`; [PROP-12]). So it fails safe, not silently.
- But the "needs repair" state isn't sticky. If a new property keyed `estimate` is created later, the old view quietly starts using it, a different property. (The same happens to normal conditions after a delete.)
- The delete dialog's usage list (`propertyUsage`, `properties.ts:50-58`) doesn't list raw-SQL-only views. In my probe a raw-SQL view was listed, but only because the property was also one of its chips.
- The raw-SQL check already finds every column name in a fragment, quoted (`"…"`, `` `…` ``, `[…]`) or not. It skips single-quoted strings and compares names ignoring case (`validate.ts:155-207`). So the tool to find a key in SQL exists.

**Options.**
1. **Leave to "needs repair"; list the views on delete.**
   - Pro: no rewriting.
   - Con: a rename, which [PROP-06] promises is safe for views, breaks some. A later key reuse can silently "repair" a view onto the wrong property.
2. **On rename, rewrite the key where it appears as a column name inside raw SQL. On delete, list such views and let them need repair.**
   - Pro: keeps [PROP-06]'s promise for the whole view. Precise, because SQL column names and SQL strings are different tokens.
   - Con: some code: one scanner, shared per R-08.
3. **Refuse to rename or delete while raw SQL uses the key.**
   - Con: hostile, and the user has to edit SQL by hand to do a routine rename.
4. **Rewrite on rename, and also rewrite or strip the SQL on delete.**
   - Con: there's nothing correct to rewrite a deleted property into. Changing the user's SQL to mean something else breaks "not silently changed".

**Recommendation.** Option 2.
- **Rename.** The [PROP-06] rename also rewrites every column name in every view's `sql` fragments that equals, ignoring case, the old key or the old key plus a derived suffix (`__rank`, `__own`, `__from`). Each becomes the new key, with the same suffix and the same quoting.
  - Single-quoted strings are never touched. `title LIKE '%estimate%'` and `'$.estimate'` stay as they are.
  - The rewrite uses the one SQL scanner R-08 asks for (`scanSql` in `filter`), so it can't disagree with the validator.
  - The rewritten fragment is checked again. If it fails, the whole rename fails and nothing changes ([PROP-07]).
- **Usage and delete.** "Which views use this property" ([PROP-11]) includes views that name the key, or a derived column, in raw SQL. `viewFields` gets those names from the scanner. After a delete, those views need repair, as they already do.

**Why.** [PROP-06]'s point is that a key rename is safe because the app updates every reference. Raw SQL is part of the view, and its column names can be found exactly: the validator already does it. So leaving them out is an unkept promise, not a safety measure.

Rewriting fixes the worst case too: today a broken view can come back to life on an unrelated property that reuses the old key. Option 1 leaves that trap. Option 3 makes renames hostile. Option 4 would change what the user wrote into something they didn't mean.

One honest limit, under sync: views' filters are last-writer-wins (Q27). An edit to the same view's filter on another device at the same moment can bring the old key back. The view then shows as needing repair, exactly as a normal condition would.

**What it changes.**
- **Spec:**
  - [PROP-06]: add "and every column name in a raw `sql` fragment that refers to the property (the key and its derived columns, quoted or not, in any case); text in quotes `'…'` is left alone".
  - [PROP-11]: "which views reference it, including inside raw SQL".
  - [PROP-07]: unchanged, but now covers the SQL rewrite.
- **ADR:** yes, shared with Q4.
- **Review findings:** R-08 (one scanner, one `viewFields`; this question is its open point), R-05 (use the real tree walk, not string search, to find `sql` nodes), R-15 (the store's copy of `propertyUsage` goes).
- **Tests:**
  - [PROP-06]: renaming `estimate` rewrites `estimate > 30 AND "Estimate" < 90 AND priority__rank <= 1` correctly, and leaves `title LIKE '%estimate%'` alone.
  - [PROP-07]: a rewrite that fails the check rolls back the whole rename.
  - [PROP-11]: a view that uses the key only in raw SQL is listed.
  - [PROP-12]: after a delete it needs repair.
  - R-08's shared scanner corpus covers the rewrite as well.

---

### Q8. Which order ⌘1–9 follow

**What it's about.** ⌘1 to ⌘9 open pinned views. The question is how they are counted.

Example: you make a view "Errands" in group "Home". Later you make a group "Work" and pin "Standup" into it. Then you make "Garden" and put it in "Home".
- The sidebar shows: built-ins, then Home (Errands, Garden), then Work (Standup).
- The numbers count by creation instead: Errands ⌘8, Standup ⌘9, Garden none.

So the ninth row from the top isn't ⌘9, and a view you can see near the top has no number while one below it does.

**Today.**
- The sidebar draws, in order, the pinned built-ins, then each sidebar group in its own order, then ungrouped views under "Saved views" (`apps/app/src/store.ts:390-410`). Groups are ordered by their `order_key` (`packages/core/src/views.ts:557`).
- ⌘N counts every pinned view in `state.views` order (`store.ts:507-510`), and the tooltip number does the same (`store.ts:366-370`). `state.views` is sorted by `order_key, id` (`views.ts:160`).
- A new view always gets the next `order_key` after the largest (`views.ts:507-510`, used at `:529`). Moving it into a group later doesn't change its key.
- Built-ins have keys `a0`…`a6` (`views.ts:129`, `:186`), so they come first either way. That is why ADR 031's numbers (Anytime ⌘4 … All tasks ⌘7) and [VIEW-15]'s "⌘7" hold today.
- Other places already use sidebar order:
  - "where a task went" ([UI-42], "the first view in sidebar order", `ui.md:60`) through `destinationsOf` (`store.ts:1146`);
  - Settings → Views, which groups the same way (`store.ts:1653-1671`).
- The palette shows the ⌘ number from `jumpKey` (`store.ts:981`, [CMD-31]).
- The spec only says "`⌘1…9` | Jump to pinned views" (`docs/spec/commands.md:53`). [UI-03] (`ui.md:33`) fixes the sidebar's section order, but no spec ties the numbers to it.
- The command is registered at `packages/core/src/commands/defaults.ts:409`.

**Options.**
1. **Sidebar order.** Count the pinned views from the top as the sidebar draws them: built-ins, then each group in order, then Saved views.
   - Pro: the number matches what you see. This is what every sidebar app with number keys does.
   - Pro: one ordering serves ⌘N, tooltips, the palette, destinations and Settings.
   - Con: putting a view into an earlier group renumbers the views after it. That is expected, because the rows moved too.
2. **Creation order (today).**
   - Pro: a view keeps its number when it moves between groups.
   - Con: the number has no visible logic, so you have to hover to learn it. It also disagrees with [UI-42], which already uses sidebar order.
3. **Numbers you assign.** A per-view "shortcut" setting.
   - Pro: fully stable.
   - Con: a new feature with new UI and a new synced field. Nothing asks for it.
4. **Built-ins only.** ⌘1–7 for built-ins; your views get no numbers.
   - Pro: stable.
   - Con: takes away a working feature for your own views.

**Recommendation.** Option 1.
- ⌘N opens the Nth view in the sidebar, counted from the top as the sidebar shows it:
  - the built-in views that are pinned;
  - then each sidebar group in its order, with its views in their order;
  - then the "Saved views" section.
- Views that aren't in the sidebar have no number. Only the first nine get one.
- One pure function, `sidebarOrder(views, groups)`, returns that list. It lives next to `loadViews` in core (R-12). The sidebar, ⌘N, every tooltip, the palette hint, [UI-42] destinations and Settings → Views all read it.

**Why.**
- A shortcut you can't predict without hovering isn't a shortcut.
- The sidebar is the only order the user ever sees. [UI-42] already defines "sidebar order" as the order that matters.
- Option 2's one advantage (a number survives a group move) is worth little, because the row visibly moves anyway.
- Options 3 and 4 trade a small inconsistency for a feature nobody asked for, or for losing one.
- Option 1 also deletes the duplicate ordering code R-12 lists, rather than adding a fifth copy.
- If Q33 makes the sidebar per device, Option 1 follows automatically.

**What it changes.**
- **Spec:**
  - add **[CMD-45]** to commands.md: "`⌘1`…`⌘9` open the first nine views in the sidebar, counted from the top as it shows them: built-in views, then each sidebar group in order, then Saved views. A view not in the sidebar has no number. Tooltips, the palette ([CMD-31]) and Settings → Views ([UI-58]) show the same number."
  - change the keymap row (`commands.md:53`) to "Open the Nth view in the sidebar".
  - [VIEW-15]'s "⌘7" and ADR 031's list stay true while all built-ins are pinned. No edit is needed.
- **ADR:** yes, a small one; it changes which view some keys open. It is bundled with Q9, Q10, Q12, Q15 and Q16 (see "ADRs to write").
- **Findings:** R-12, which this settles. Q33 is related.
- **Tests:**
  - a core unit test `[CMD-45]`: a view created later but in an earlier group gets the lower number; Saved views come last; an unpinned built-in is skipped; a tenth view has no number;
  - an E2E test: ⌘8 opens the first view of the first group, and its tooltip shows ⌘8.

---

### Q9. How long a toast stays, and whether it pauses

**What it's about.** After an action, a dark pill at the bottom says what happened, often with Undo: "Deleted “Plan trip” and 4 subtasks · Undo". It disappears on its own. The question is how long it stays, whether that goes in the spec, and whether it should wait while you point at it or tab into it.

Example: you hover to read a long message and reach for Undo. It vanishes under the pointer.

**Today.**
- The lifetime is `6000` inline in `toast()` at `apps/app/src/store.ts:433-439`, and no spec or ADR mentions it.
- A new toast replaces the old one (`:434`).
- `Toast.vue` (`packages/ui/src/components/Toast.vue:11-14`) has no hover or focus handling. It declares a `dismiss` event (`:6`) that nothing emits.
- Its Undo runs `edit.undo` (`App.vue:419`). ⌘Z works with or without the toast.
- `timing.ts` claims to be "the one definition" of timings but doesn't hold this one (R-14).

**Options.**
1. **Spec 6 s, no pause (today).**
   - Pro: nothing to build.
   - Con: a toast can vanish while the pointer is on its button. That fails the common accessibility guidance (WCAG 2.2.1, adjustable timing) for anything with a button.
2. **Spec 6 s; hover or keyboard focus holds it; when both leave, it gets a fresh 6 s.**
   - Pro: never vanishes while you're using it. This matches [UI-17]'s rule that a paused countdown "restarts from full".
   - Con: a little timer logic.
3. **The same, but it resumes with the time it had left** (Radix and Sonner do this).
   - Pro: the toast is gone sooner.
   - Con: hover at 5.9 s, leave, and it vanishes at once. It is also a different rule from [UI-17].
4. **No automatic dismissal for toasts with Undo.**
   - Pro: never missed.
   - Con: covers the list until the next action. ⌘Z already makes undo permanent, so this buys nothing.

**Recommendation.** Option 2.
- A toast stays 6 seconds (`TOAST_MS` in `packages/ui/src/logic/timing.ts`).
- While the pointer is over it, or keyboard focus is inside it, it stays.
- When both have left, it stays another 6 seconds from then.
- A new toast replaces the current one.
- ⌘Z undoes whether or not a toast is showing.
- The hold and restart are a small pure timer in `ui/logic`, unit-tested with a fake clock. `Toast.vue` only reports enter, leave, focus and blur.

**Why.**
- 6 s is in the usual 4–10 s range. It is long enough to read the longest messages here and act on them.
- Pausing on hover and focus is the standard answer to timed content with a button. Without it, a mouse user can lose the Undo they were reaching for.
- Restarting from full rather than resuming avoids a toast that disappears the moment you move away. It is also the rule [UI-17] already uses for lingering rows, so the app has one rule for paused countdowns.
- Option 4 loses because ⌘Z is always there, so a toast that never leaves only gets in the way.

**What it changes.**
- **Spec:** add **[UI-72]** (Toasts) to ui.md with the rule above.
- **ADR:** yes, small; it puts a duration in the spec. It can be bundled.
- **Findings:**
  - R-14: the constant moves to `timing.ts`.
  - R-28 must land with or before this. A held toast lives longer, so the stale-Undo bug (⌘Z, then the old toast's Undo undoes the step before) gets a longer window. R-28's rule "Undo is offered only while `undo.version` is unchanged" fixes it.
- **Tests:**
  - unit `[UI-72]`: the timer expires at 6 s; it holds while hovered or focused; it restarts at 6 s after leaving; a new toast replaces the old one;
  - E2E with Playwright's `page.clock`, so the test doesn't really wait 6 s: hovering keeps the toast past 6 s, and it leaves 6 s after the pointer does.

---

### Q10. The view editor's preview of what a new task gets

**What it's about.** The view editor has a box, "When a task is added or dropped here". It lists the changes worked out from the view's filter (marked "inferred"), then your own rules. Sometimes your rules plus the filter can't make a new task match.

Example: the filter is `#work & !someday` and you add the rule "Someday set yes". The editor then works the plan out again without your rules and lists "Tags add work (inferred)". That shows things a new task would never get. Creating a task there gets none of them: a top-level task goes to the Inbox, and a subtask gets nothing.

**Today.**
- `ruleCheck` (`apps/app/src/store.ts:1400-1409`):
  - plans with the full rules;
  - if that fails, plans again with `drop_rules: []` (`:1406`);
  - shows the result as inferred rows (`:1407`), rendered at `ViewEditor.vue:449-454`.
- Creation has no such fallback:
  - `newTopLevel` sends the task to the Inbox when `isDropTarget` is false (`packages/core/src/commands/defaults.ts:85-92`, [CMD-20]);
  - `createTaskInViewTx` uses no changes when the plan fails (`packages/core/src/views.ts:430`, `plan.ok ? plan.changes : []`).
- In practice the gap only shows while the editor is open with failing rules. Then the editor also shows a blocking error (`ViewEditor.vue:237`, `:470-471`; `dropRuleProblems`, `views.ts:603-617`), and Save is disabled.
- A saved view can still reach this state, for example:
  - a relative rule that fails on some days (`do set tomorrow` in a `this_week` view, on the last day of the week);
  - a deleted option.

  Reopening its editor shows the misleading list.
- [DROP-08] (`docs/spec/views.md:62`) doesn't say what to list when the rules fail.

**Options.**
1. **Keep the fallback.** List the rules from the filter alone.
   - Pro: shows what the filter wants, which might help you fix your rule.
   - Con: shows changes that no task ever gets, beside an error that says it won't work. It also keeps a second plan in the store (R-15).
2. **List nothing inferred when the plan fails.** Show only your own rules and the problem.
   - Pro: what you see is exactly what creating a task does, from one core function.
   - Con: you lose the hint about what the filter needs.
3. **List what the inverter worked out after applying your rules,** marked as not enough.
   - Pro: the most detailed diagnosis.
   - Con: still lists changes that never happen, and needs new wording and layout.
4. **Say where tasks go instead:** "New tasks go to the Inbox."
   - Pro: true for top-level tasks.
   - Con: false for subtasks (⇧N keeps the parent, [CMD-19]). It also repeats the blocking error.

**Recommendation.** Option 2.
- The box lists only what a new task added here would really get.
- When the rules can't make a new task match, it lists no inferred rules. It shows your rules and the problem, as it does now.
- One core function, `newTaskPlan(schema, view, row)`, produces that list. It is used by:
  - `createTaskInViewTx`;
  - `isDropTarget`;
  - the editor.
- The store's second plan (`store.ts:1406`) goes.

**Why.**
- The box exists to say what will happen. A preview that differs from the action is worse than no preview.
- The blocking error already tells you the rules fail. [DROP-08]'s message can be made more specific if needed, without showing changes that never apply.
- One function for "what a new task gets" is R-15's canonical fix. Keeping the fallback would keep two plans that can drift.
- Options 3 and 4 add wording and states, and still describe something other than what creation does.

**What it changes.**
- **Spec:** add to [DROP-08]: "The editor lists only what a task added here gets. When the rules can't make a new task match, it lists no inferred rules and shows the problem."
- **ADR:** small; it can be bundled.
- **Findings:** R-15 (`newTaskPlan`); R-18 (the same function is the place for rule checks).
- **Tests:**
  - core `[DROP-08]`: `newTaskPlan` equals what `createTaskInViewTx` stores for the same view, for one that works and one that doesn't;
  - E2E `[DROP-08]`: a rule that breaks the match shows no "inferred" rows, plus the error.

---

### Q11. Grouping by a non-date field

**What it's about.** A view can be grouped: by top-level task, or by a date (Upcoming is grouped by do date, with a heading per day). Core's data model accepts grouping by any field, priority say. But the app ignores any grouping that isn't do date, due date or deadline. So a view "grouped by priority" would show one heading, "No value", over every task. No screen can create such a view today. The Phase 4 agent (`create_view`), an import, or a newer app version could.

**Today.**
- Core's type is `{ by: 'field'; field: string }` (`packages/core/src/views.ts:24`). `viewProblems` only checks that the field exists (`:478-490`).
- The app keeps the grouping only for the three dates (`apps/app/src/store.ts:190-192`).
- Core's query can only group by those three (`packages/core/src/query.ts:197`, `packages/core/src/display.ts:30`).
- The row builder has a half-path for other fields. It sorts groups by raw value (option ids, for a select) and heads them "No value" (`packages/ui/src/logic/rows.ts:71-84`), but it never gets any values (`store.ts:343`).
- The view editor offers None, Top-level task, Do date, Due date and Deadline (`packages/ui/src/components/ViewEditor.vue:177-180`).
- The spec describes grouping only in date terms:
  - [FILT-14]: "a view grouped by a date field";
  - [UI-43]: "Only date groups … have headings";
  - [UI-17]: "the date group each leaving task was drawn in", in `display.ts:27`.
- The agent's `create_view` ([AGENT-03]) would pass whatever core accepts.

**Options.**
1. **Grouping is by top-level task or by do date, due date or deadline, and core enforces it.**
   - Pro: what the app does, the editor offers and the spec describes becomes the rule. The agent can't make views that are silently wrong.
   - Con: grouping by a property waits for its own decision.
2. **Allow grouping by any property.**
   - Con: it's a feature, with design the owner hasn't seen: headings for options and for "no value", their order, what dragging between groups does to the value, how [FILT-14]'s context mode and [UI-17]'s lingering work per group, and multi-select tasks in several groups.
3. **Allow selects and yes/no only.**
   - Con: the same design questions, only fewer of them.
4. **Also allow date properties.**
   - Pro: technically small.
   - Con: ADR 035 makes date properties "fixed" with a timezone, which changes what a day group means. Better decided with ADR 035.

**Recommendation.** Option 1.
- **The rule.** A view's grouping is none, top-level task, or one of `do_date`, `due_date`, `deadline`.
  - Core owns the list (derived from R-01's catalogue: the built-in date fields), and `GroupBy` narrows to it.
  - `createViewTx`/`updateViewTx` reject anything else with "Views can be grouped by top-level task, do date, due date or deadline." That covers the agent's tools in Phase 4.
- **A stored view with any other grouping** (sync from a newer version, an import) needs repair, with that reason ([PROP-12]/[PROP-18]). This is the same treatment as a sort on an unknown field today.
- **Clean-up.** The store's literal list (`store.ts:190-192`) and the row builder's non-date path (`rows.ts:75`, `:80`) are deleted. The store asks core which field to group by (R-15's `groupFieldOf`).
- **Later.** Grouping by a property stays possible, with its own ADR when it's wanted. A Board layout (ADR 008) would need it anyway.

**Why.** The real harm today is the gap between what core accepts and what the app does: an agent or an import can store a view that the app shows wrongly without saying so. Closing the gap by narrowing core costs nothing the owner uses. Every screen and spec rule already assumes date grouping.

Options 2 to 4 are new product behaviour with several open design points. They should be designed when wanted, not slipped in as a side effect of tidying.

On "needs repair" versus showing the view ungrouped: needs repair is stricter (no count, not a drop target). It is consistent with how every other bad reference in a view is handled, and such views should be rare.

**What it changes.**
- **Spec:**
  - New [VIEW-18]: "A view is grouped by nothing, by top-level task, or by do date, due date or deadline. Any other grouping is rejected when saving, and a stored one needs repair ([PROP-12])."
  - [FILT-14] and [UI-43] stay as they are.
- **ADR:** yes, short: it narrows the view model of ADR 008 and records property grouping as not yet designed.
- **Review findings:** R-15 (`groupFieldOf`), R-01, R-18 (core, not the UI, validates views), R-20 (the agent goes through these checks).
- **Tests:**
  - Core [VIEW-18]: creating or updating a view grouped by `priority` or `title` fails with the message.
  - A stored view with such a grouping (written directly, as sync would) needs repair, and the rest of the app keeps working ([PROP-18]).
  - The existing Upcoming/[FILT-14] tests are unchanged.

---

### Q12. "Due" or "Due date" in the panes, and the panes' landmark role

**What it's about.**
- **Labels.** The task's three dates are called "Do date", "Due" or "Due date", and "Deadline" in different places. The single-task pane and the several-tasks pane should read the same.
- **Landmarks.** Screen readers list page regions ("landmarks"). The single-task pane and the bulk pane are both called "Task details", but one is a "complementary" region and the other a generic "region". A screen-reader user and the tests find them differently.

**Today.**
- **The row label is already decided.**
  - [UI-05] says "Do date/Due/Deadline/Tags rows" (`docs/spec/ui.md:35`).
  - [UI-51] says "Do date, Due, Deadline" (`ui.md:67`).
  - The Deviations section records the owner's choice of 2026-09-30: "The due row stays 'Due', so the two look different at a glance" (`ui.md:143`).
  - Both panes already label the row "Due": `DetailPane.vue:102`, and `store.ts:1784` for BulkPane.

  So the "Due or Due date?" part of the question is moot.
- **The text around the label differs:**

  | | Detail pane | Bulk pane |
  |---|---|---|
  | Due tooltip | "Due date (⇧D)" (`DetailPane.vue:103`) | "Due (⇧D)" (`BulkPane.vue:40`) |
  | Empty do date | "Add date" (`DetailPane.vue:99`) | "Add do date" (`BulkPane.vue:41`) |
  | Empty due date | "Add due date" (`:104`) | "Add due" |
  | Today's date | "Today" with a star (`:97-98`) | a plain date |

  The mock agrees with the detail pane's due row: "Due" / "Add due date" (`docs/design/reference-html/paper-today-desktop.html:107`). The full field name "Due date" is used by:
  - the command "Set due date" (`defaults.ts:270`);
  - [PROP-04];
  - [CMD-37] and [CMD-43].
- **Landmarks:**
  - `DetailPane.vue:65` is `<section aria-label="Task details">` (role region).
  - `BulkPane.vue:31` is `<aside aria-label="Task details">` (complementary).
  - `HelpPane.vue:12`, in the same slot, is `role="region"`.
  - The slot is a sibling of `<main>` (`AppShell.vue:7-9`).
  - The tests find the pane three ways:
    - `getByRole('complementary', …)` in `selection-look.spec.ts:7`;
    - `getByRole('region', …)` in `quick-filter.spec.ts:138`, `inherited.spec.ts:25`, `tags.spec.ts:10` and `key-hints.spec.ts:24`;
    - `getByLabel` in about ten others.

**Options.**
- *Labels:*
  1. **Short label in the row, full name elsewhere.** The row says "Due". Tooltips and empty text use the field's name: "Due date (⇧D)", "Add due date", "Add do date". Dates read the same in both panes ("Today" with the star).
     - Pro: keeps the owner's choice, and matches the command, [PROP-04] and the mock.
     - Con: changes the detail pane's "Add date" to "Add do date".
  2. **"Due date" everywhere.**
     - Con: reverses an owner decision made the day before. It is out of scope.
  3. **"Due" everywhere, tooltips included.**
     - Con: the tooltip then disagrees with the command name "Set due date" and with [UI-61]'s pattern.
- *Landmarks:*
  1. **Both panes, and the help pane, are `complementary`**, through one shared `Pane` wrapper.
     - Pro: correct for content beside the main list; one name; one way for tests to find it.
  2. **All `region`.**
     - Con: `region` is for a section inside the page, not a side panel.
  3. **Leave as is.**
     - Con: inconsistent.

**Recommendation.**
- *Labels:* option 1.
  - Each built-in field has two names in R-01's catalogue: `label` ("Due date") and `shortLabel` ("Due").
  - A pane row shows `shortLabel`.
  - Its tooltip is "`label` (key)".
  - Its empty value reads "Add `label` in lower case" (Add do date, Add due date, Add deadline, Add tags).
  - Both panes render dates the same way through one shared date row (R-34), with "Today" and the star.
- *Landmarks:* option 1.
  - One `Pane.vue` in `packages/ui` renders `<aside aria-label=…>` and owns the 408 px width ([UI-05]).
  - DetailPane, BulkPane and HelpPane use it.
  - The single and bulk panes are both named "Task details". The bulk pane's heading "N tasks selected" already says which it is.

**Why.**
- The row label was the owner's call, and it stays.
- Everything else follows one rule from one catalogue, so the two panes can't drift again. Today they have drifted in four ways.
- `complementary` is the role for a panel that supports the main content, which is exactly what this is. It also already holds the sidebar ("Views").
- One wrapper removes the choice from each component, so the role can't diverge again.

**What it changes.**
- **Spec:**
  - [UI-05] and [UI-51] gain one sentence: "Both panes show each field the same way: its short name as the row label, its full name in the tooltip, 'Add <name>' when empty, and dates as the list reads them. Both are a complementary landmark named 'Task details'."
  - The Deviations entry at `ui.md:143` stays as it is; it is still accurate.
- **ADR:** none for the label (already decided). The "Add do date" wording and the landmark are small enough to go in the bundled ADR.
- **Findings:** R-01 (`label`/`shortLabel`); R-34 (the shared row, after R-01 and R-04); R-41 (one E2E helper `pane(page)`).
- **Tests:**
  - stories for the single and bulk panes with the same values show the same text;
  - E2E `[UI-51]`: both panes are found by `getByRole('complementary', { name: 'Task details' })`;
  - `[UI-61]`: the Due tooltip reads "Due date (⇧D)" in both;
  - every pane locator in `tests/e2e` goes through one helper.

---

### Q13. What the "View options" button runs

**What it's about.** The button at the right of a view's header opens the view editor. Its tooltip says "View options (/)", but `/` does something different: it opens the editor on the Text tab, while the button opens it on the Builder tab. The tooltip promises a key that doesn't do what the click does.

**Today.**
- The tooltip comes from `view.editFilter` (`packages/ui/src/components/ViewHeader.vue:38`). The click runs `view.edit` (`apps/app/src/App.vue:293`).
- `view.editFilter` is bound to `/` and opens the Text tab (`defaults.ts:376`; `store.ts:506`).
- `view.edit` has no key and opens the Builder tab, the default of `openViewEditor` (`store.ts:1376`; `defaults.ts:414`).
- **The spec already decides this:**
  - [UI-04]: "The view options button opens the view editor; `/` opens it on the filter text" (`ui.md:34`).
  - ADR 030 (`docs/adr/030-quick-filter.md:29`): the options button opens the editor, and `/` opens it on the filter text.
  - `docs/open-questions.md:120`: "the view options button open[s] it on the Builder tab".
- A test pins the wrong tooltip: `tests/e2e/key-hints.spec.ts:15` expects `View options (/)`.

**Options.**
1. **Click runs `view.edit` (as now); the tooltip comes from the same command, so it shows no key:** "View options".
   - Pro: matches [UI-04], ADR 030 and [UI-61] ("a hint can't disagree with the key that works").
   - Con: loses an indirect way of learning `/`. The shortcut sheet and the palette still list it.
2. **Click runs `view.editFilter`,** opening the Text tab.
   - Con: contradicts [UI-04] and ADR 030. Mouse users mostly want the Builder.
3. **Give `view.edit` a key of its own.**
   - Con: a new binding nobody asked for.

**Recommendation.** Option 1, plus the structural fix.
- The button runs `view.edit`.
- Its tooltip reads "View options" with no key.
- The control takes a single command id and gets both its tooltip and its action from it. That could be a `command` prop on the button, or a small `CommandButton`. Then a tooltip and a click can't name different commands again.

**Why.**
- The behaviour is already specified twice and was decided by the owner. Only the tooltip is wrong.
- Option 2 would change agreed behaviour to fit a bug.
- Option 3 invents a binding.
- Deriving both from one id is the canonical fix R-19 asks for, and it covers the other buttons with the same risk.

**What it changes.**
- **Spec:** none. This is a bug against [UI-04] and [UI-61].
- **ADR:** none.
- **Findings:** R-19 (tooltip and click from one id; App.vue no longer sets store state for `detail.open`).
- **Tests:**
  - change `key-hints.spec.ts:15` to expect `View options` with no key;
  - add R-19's `[UI-61]` check that every control's tooltip names the command its click runs (a unit test over the `CommandButton` uses, or an E2E sweep of header and pane buttons).

---

### Q14. Should a storage error at runtime replace the whole app?

**What it's about.** The local database (Evolu, in a background worker) can report an error while the app is running. Today any such report swaps the whole window for one line of raw JSON: "Storage error: {…}". You can't see your tasks, copy what you were typing, or do anything but quit.

The question is when, if ever, that is right.

**Today.**
- `openStorage` is given `(e) => (error.value = \`Storage error: ${JSON.stringify(e)}\`)` (`apps/app/src/App.vue:57-60`). The template shows only that text when `error` is set (`App.vue:173-174`).
- A failure to open goes the same way (`App.vue:68-69`).
- `openEvoluWeb` forwards Evolu's error store only when it holds an error (`packages/storage/src/evolu/web.ts:31-35`).
- What Evolu reports (`node_modules/@evolu/common/dist/src/local-first/Evolu.d.ts:694`):
  - `UnsupportedDbVersionError`: the data needs a newer app;
  - `OtherBuildRunningError`: another version holds the database, so wait;
  - sync errors: `ProtocolError`, `DecryptWithXChaCha20Poly1305Error`, `StorageQuotaError` (the relay's quota);
  - `UnknownError`. Any `console.error` in the database worker becomes this (`Evolu.js:135-138`).
- **Found here, not in the review:**
  - Evolu clears `OtherBuildRunningError` back to `null` when the wait ends (`Evolu.js:167-171`). The app never hears that, because `web.ts:33-34` forwards only non-null values, and `App.vue` never clears `error`. A short wait would lock the app until restart.
  - A failing query can wedge Evolu's worker (owner's tooling notes: "a query that fails at run time wedges the worker"). After some errors, writes may hang or be lost.
- Command errors take a different path: they become toasts (`store.ts:610-613`).
- The "This window can't store data permanently" banner (`App.vue:172`) is the one non-blocking storage message. It has no spec ID.

**Options.**
1. **Any storage error replaces the app (today).**
   - Pro: nothing more gets written after a fault.
   - Con: hides all data over errors that may be harmless or temporary, shows raw JSON, and never recovers from a wait.
2. **Never replace the app; show a toast** (the review's sketch in R-24).
   - Pro: the app stays usable.
   - Con: a 6-second toast is too weak for "your changes may not be saved". If the worker is wedged, you keep typing into nothing.
3. **Replace the app only when there's no usable database. Everything else gets a persistent banner, and the app stays usable.**
   - Pro: honest without being harsh. You can still read and copy your tasks.
   - Con: you can keep editing after a real fault, but the banner says so, and failed writes report themselves (below).
4. **Like 3, but the app becomes read-only after any runtime error.**
   - Pro: safest against silent loss.
   - Con: `UnknownError` is raised for any logged worker error, some harmless. Locking edits on those is too strong, and read-only is a whole new mode to design.

**Recommendation.** Option 3, written as one rule with three cases.
- **The app is replaced only when there's no database to use:**
  - opening failed;
  - `UnsupportedDbVersionError`: "Your data needs a newer version of Cinnabar.";
  - `OtherBuildRunningError`: a waiting screen ("Another version of Cinnabar has this data open. Close it to continue."). It goes away by itself when Evolu clears the error, so `openEvoluWeb` must forward `null` too.
- **Any other storage error at runtime shows a banner at the top of the window:** "Something went wrong saving your data. Recent changes may not be saved. Quit and reopen Cinnabar."
  - It uses the same banner as the "can't store data permanently" message, which gets spec'd in the same ID.
  - It stays until the app restarts.
  - The list stays visible and usable.
  - The raw error goes to the console, never onto the screen.
- **Errors from a command go through R-24's `report()`:**
  - a `CoreError` becomes a toast or a field error;
  - anything else becomes a plain toast that says the action didn't finish.

  With R-21's single queue, a write that fails or never completes is reported this way, so no write fails silently.
- **Sync errors** (decrypt, protocol, relay quota) belong to the sidebar's sync status ([UI-03]). They are designed with Phase 4, not here.

**Why.**
- Replacing the app is only right when there's nothing to show. Hiding a working list because a worker logged an error throws away the user's view of their own data.
- A toast is the wrong weight for a problem that may affect every later save. A banner that stays is the right weight, and the app already has one.
- Option 4 is safer only in theory. It punishes harmless errors and invents a read-only mode.
- With a classified error, every failure has one clear place: a screen, a banner, a toast or a field. That ends R-24's five patterns.
- The fix to forward `null` is needed in any option except 1.

**What it changes.**
- **Spec:** add **[UI-73]** (When storage fails) to ui.md: the three cases above, and the "can't store data permanently" banner.
- **ADR:** yes, "Where errors are shown". R-24 asks for it. It is a behaviour change and should be proposed on its own rather than bundled.
- **Findings:** R-24 (`report()`, split fatal from runtime); R-21 (a write that fails or hangs becomes a reported error); R-17 (the adapter classifies errors, so the app never reads Evolu's error types).
- **Tests:**
  - unit (storage): the adapter forwards an error and then `null` when Evolu clears it;
  - unit (app): each error kind maps to screen, banner or toast;
  - E2E `[UI-73]` with a dev hook that raises a storage error: the list stays, and the banner shows;
  - E2E: an error then `null` for `OtherBuildRunningError` shows and then removes the waiting screen.

---

### Q15. ↑↓ in Settings → Properties

**What it's about.** In Settings → Views and Settings → Tags, ↑ and ↓ move through the list on the left, and the panel follows. Settings → Properties has no such keys: you have to Tab or click.

**Today.**
- Views: `ViewSettings.vue:49-58`, handler on the list at `:63`.
- Tags: `TagSettings.vue:50-59`, `:64`.
- Both are component handlers, not commands, and are copies of each other (R-25, R-27).
- `PropertySettings.vue:135-161`:
  - your properties are buttons (`:137-147`);
  - built-in fields are plain, unselectable rows with an inline "inherited" checkbox (`:149-158`);
  - the list has no key handler.
- The first property is selected when the tab opens (`store.ts:1542`).
- The task list and the Trash move with the registry's `selection.up` and `selection.down` (`defaults.ts:144-145`). These dispatch to `moveSelection` (`store.ts:834-840`) or `moveInTrash` (`:1501-1506`).
- Spec:
  - [UI-58] and [UI-65] say "`↑ ↓` move through the list" (`ui.md:94-95`);
  - [UI-58] calls Views "a list and a panel, like Settings → Properties";
  - [PROP-19] (`docs/spec/properties.md:23`) says nothing about keys.

**Options.**
1. **Add ↑↓ over your properties.** Built-in fields stay unselectable, so the keys skip them; their checkboxes stay reachable with Tab. Use the same mechanism as every other list.
   - Pro: the three Settings lists behave alike, as the spec's "like" implies.
   - Con: none of note.
2. **Make built-in fields selectable too,** with a panel of their own, so ↑↓ covers the whole list.
   - Con: invents a panel the mock (`paper-properties`) doesn't have. Built-ins are shown as locked rows.
3. **Leave it.** Tab and click are enough for [CMD-06].
   - Con: the one list in Settings that behaves differently.
4. **Add a third copied handler.**
   - Con: the duplication R-25 and R-27 want gone.

**Recommendation.** Option 1, built on the shared mechanism.
- In Settings → Properties, ↑ and ↓ move the selection through your properties, and focus follows.
- Built-in fields aren't selectable, so ↑↓ skip them.
- This uses the same `ListCursor` (R-27) and the same `selection.up`/`selection.down` commands as the task list and the Trash. The store's `moveSelection` sends them to the list on screen.
- Views and Tags move onto the same mechanism, and their component handlers are deleted.
- J and K come along for free (they are bound to the same commands, `defaults.ts:144-145`). That is consistent with the list and the Trash.

**Why.**
- Three lists that the spec calls "like" each other should take the same keys.
- Built-ins have no panel, so there's nothing for ↑↓ to show there. Adding one would be new design.
- Routing through the registry commands gives one keyboard path (CMD-01). It removes two copies rather than adding a third.

**What it changes.**
- **Spec:** extend [PROP-19]: "One of your properties is selected (the first when the tab opens); `↑ ↓` move through them. Built-in fields aren't selectable."
- **ADR:** small; it can be bundled. If R-25's "Keyboard scopes" ADR comes first, this fits inside it.
- **Findings:** R-25, R-27.
- **Tests:**
  - E2E `[PROP-19]`: ↓ from the first property selects the second and updates the panel; ↓ on the last stays there;
  - `ListCursor` unit tests (shared with Q16).

---

### Q16. What gets selected after the selected item goes

**What it's about.** When the selected item disappears (deleted, restored, renamed away, removed by sync), something else must become selected. Each list picks differently today.

Example: in Settings → Tags you delete `#work`, the 15th tag. The selection jumps to `#admin` at the top, and the list scrolls away from where you were. In the task list, deleting a row selects the next one.

**Today.**
- **Task list:** the next row, or the previous one if it was last (`apps/app/src/store.ts:215-240`, `followList`). This is spec'd in [UI-48] (`ui.md:63`).
- **Trash:** the next row, else the last row (`store.ts:261-268`). With one row removed, that is the same as "else previous". No spec says which.
- **Tags:** the first tag (`store.ts:1552`). [UI-65] says so: "the first when the tab opens, or when the selected one goes" (`ui.md:95`).
- **Views:** the component falls back to the first (`ViewSettings.vue:41`), as [UI-58] says (`ui.md:94`). The store's `selectedViewId` still points at the deleted view (R-27).
- **Properties:** the first, after a change made here (`store.ts:1608-1613`). A property deleted by sync leaves nothing selected; the panel says "Choose a property, or create one." That is a fifth behaviour.

**Options.**
1. **One rule everywhere: the next item, or the previous one if it was last; nothing if the list is now empty.** Opening a list still selects the first.
   - Pro: you stay where you were, so deleting several in a row works by keyboard. This matches [UI-48] and the Trash. One `reconcile` function serves all lists.
   - Con: changes the wording of [UI-58] and [UI-65].
2. **The first item everywhere.**
   - Pro: simple.
   - Con: jumps away from your place. It would change [UI-48], where "next" is clearly right for working down a list.
3. **Keep each list's rule.**
   - Con: the four rules and the stale id stay, and every new list picks again.
4. **Select nothing after a removal.**
   - Con: the panel goes empty, and ↑↓ have no starting point. That is against [UI-48]'s "so ↑ and ↓ carry on from there".

**Recommendation.** Option 1.
- When the selected item leaves a list, the item that took its place is selected: the next one in the list as it was, or the previous one if it was last. If the list is empty, nothing is selected.
- This applies to the task list (as now, with [UI-48]'s handling of several selected), the Trash, and Settings → Views, Tags and Properties.
- Two cases are kept as they are:
  - opening a list selects its first item;
  - a rename that keeps the item selects it under its new name ([UI-65]).
- One pure `ListCursor` (`items`, `selected`, `anchor`; `move`, `select`, `reconcile(before, after)`) implements it. Each list's store state uses it, so no component keeps its own fallback.
- Place it in `packages/ui/src/logic`, not core. Which row is selected is screen state, not a domain rule. The phone app (Phase 5) reuses `packages/ui`, and the agent never needs it. R-15 lists `nextSelection` among core functions; this is the one place I'd differ.

**Why.**
- Staying in place is what keyboard work needs. It is already the rule in the two lists used most (tasks, Trash).
- The Settings lists say "first" only because each was written separately. Jumping to the top of an alphabetical tag list after a delete loses your place for no gain.
- One function fixes R-27's stale `selectedViewId` too, because the store, not the component, reconciles.

**What it changes.**
- **Spec:**
  - edit [UI-58] and [UI-65]: "(the first when the tab opens; when the selected one goes, the next, or the previous if it was last)";
  - add the same to [PROP-19] (with Q15) and to [UI-63] for the Trash.
  - State the rule once as **[UI-74]** and cite it from each.
- **ADR:** small; it can be bundled. It changes [UI-58] and [UI-65].
- **Findings:** R-27 (`ListCursor`); R-15 (where `nextSelection` lives).
- **Tests:**
  - `ListCursor` unit tests citing [UI-48], [UI-58], [UI-63], [UI-65] and [PROP-19]: removal in the middle, at the end, of the last item, of several at once (sync), and a stale id;
  - E2E `[UI-65]`: deleting a tag in the middle selects the next tag;
  - E2E `[UI-58]`: after deleting a view in Settings, the panel and the store agree on the selected view.

---

### Q17. Import and undo

**What it's about.** Undo keeps a list of what each command changed, so ⌘Z can put it back. Import writes outside that list. Example: you rename "Plan trip" to "Plan Japan trip". Then you merge-import a file that has a newer "Plan trip" row. Then you press ⌘Z. Undo writes "Plan trip" back over the imported row, although its toast says it undid the rename. Undo is acting on a world that has changed under it.

**Today.**
- `data.import` calls `importData` and emits only an `imported` event (`packages/core/src/commands/defaults.ts:600-605`). It doesn't go through `undoable()` (`defaults.ts:27-31`).
- `importData` collects upserts and writes them with one `ctx.storage.mutate(ops)` (`packages/core/src/export.ts:109`), outside any `Tx`. So no inverse is recorded, and the undo stack is neither cleared nor extended.
- Undo writes back captured old values blindly (`packages/core/src/commands/undo.ts:48-55`, `packages/core/src/tx.ts:56-67`).
- The store decides "data changed" from `undo.version` (`apps/app/src/store.ts:579-583`). An import doesn't change it, so the screen isn't refreshed at once; it waits for the live query.
- The import toast has no Undo (`store.ts:465`).
- The spec already says "One command is one undo step, however many rows it changes" ([CMD-16], `docs/spec/commands.md:103`). `data.import` is a command that changes data, so today's behaviour breaks [CMD-16].
- Also found: the "empty account" check counts every task row, including deleted ones (`export.ts:72`).

**Options.**
1. **Import is one undo step.** Run it through a `Tx` and `undoable()`, like every other data command. Pros: matches [CMD-15]/[CMD-16]. The stack stays consistent: to reach older entries, undo must first undo the import. A mistaken merge (wrong file, someone else's export) can be reversed. One write path for all commands. Cons: the inverse of a big merge holds the old rows in memory, and undoing it writes many rows (and, in Phase 4, syncs them).
2. **Not undoable, and it clears the undo and redo stacks.** Pros: simple. Older inverses can't overwrite imported rows. Cons: a special case beside the one write path. A mistaken merge can't be reversed. It doesn't help in Phase 4: an import made on another device arrives here as synced rows and clears nothing, so the stale-inverse problem returns anyway.
3. **Not undoable, stack kept** (today, plus a refresh). Cons: the bug above stays.
4. **Not undoable; make a backup export first.** Cons: invents a feature (where does the file go?), still needs option 2's stack clearing.

**Recommendation.** Option 1.
- `data.import` runs through `undoable(ctx, label, tx => importDataTx(tx, ctx, file, mode))`, with the label from [EXP-06]'s text (e.g. "Imported 42 tasks, 9 views and 3 properties"). The toast gets Undo, like every undoable command.
- `importData` becomes `importDataTx`. It keeps its rules ([EXP-02], [EXP-03], [EXP-05]) and its counts.
- `Tx` gains a bulk way to record originals for rows the caller has already read (for example `tx.upsertKnown(table, id, values, current)`). Import already reads existing rows in chunks of 500 (`export.ts:83-90`), so it must not fall back to `Tx.capture`'s one `SELECT` per row (`tx.ts:43-54`).
- The undo stack is not cleared.
- **Undo of an import, then a second import.** Undoing the import removes the rows it created. Once R-52's fix lands, those rows carry a marker meaning "creation undone". Two rules then make a later import of the same file work:
  - [EXP-02]'s empty check counts only tasks that are not deleted, purged or marked "creation undone";
  - a merge treats a marked row as missing, and inserts it.

  Without these two rules, the empty check refuses (the rows still exist). A merge then skips every row, because the undone rows have a newer `updatedAt` than the file.
- Phase 4 needs nothing special for imports. Undo after remote edits is Q30 / R-52's conditional inverse, and an undone import follows it like any command.

**Why.**
- The spec already chose this: one command, one step ([CMD-16]).
- Undo stays correct by stack order. To reach older entries you must first undo the import, which brings back what those entries expect.
- Option 2 only seems simpler. In Phase 4 the same problem comes from synced changes, which can't clear the stack. The real protection is R-52's conditional inverse, and it covers imports and sync alike.
- Option 2 also loses the one undo that matters most for import: a merge of the wrong file.
- Option 4 invents behaviour.

**What it changes.**
- Spec:
  - add **[EXP-07]**: "An import is one undoable step ([CMD-16]). Its toast offers Undo. Undo puts back what the import changed and removes what it added; Redo imports it again."
  - amend **[EXP-02]**/**[EXP-05]** with the two rules for rows whose creation was undone (written with R-52's fix).
- ADR: none of its own. It is spec plus R-28 migration step 4 ("route import through a Tx"). Mention it in the R-52 ADR, which defines the marker.
- Findings: R-28 (step 4; the refresh comes for free, because `undo.version` changes), R-52 (the marker), R-51 (import will go through core's write path, so any checks added there apply to it).
- Tests:
  - core: import, then undo, and the account equals its state before; redo equals after;
  - core: an edit, then a merge that overwrites the same row, then undo twice. The first undo restores the pre-import row, the second the pre-edit value;
  - core: undo of an empty import, then the same import in empty mode, succeeds;
  - E2E: the import toast's Undo removes the imported tasks, and the list refreshes at once without waiting for the live query.

---

### Q18. The `P` hotkey

**What it's about.** `P` opens the picker for the task's priority. The spec says "Priority (or any property marked with a hotkey in its def)", but there is no such mark. The code finds "priority" by its key, the literal text `priority`, in three places. Rename the key and `P` breaks. Worse, see below: when there is no property keyed `priority`, pressing `P` jams the keyboard.

**Today.**
- The spec: `docs/spec/commands.md:49`.
- The literal key `priority` is used in:
  - the command: `packages/core/src/commands/defaults.ts:311-319` (`fixedKey: 'priority'`);
  - the pane's hint and its accent pill: `packages/ui/src/components/PropertyEditor.vue:56`, `:58`;
  - the picker's choice of command: `apps/app/src/store.ts:1104`.
- `property_def` has no hotkey column (`packages/storage/src/schema.ts:41-50`).
- Nothing creates a `priority` property on a new install. Only the test fixture does (`packages/core/src/testing.ts:47-49`).
- **A bug the review missed** (read in the code, not run):
  - When no property is keyed `priority`, `P` still sets the picker state (`store.ts:505`, `:928`), but the picker has nothing to show (`store.ts:1016`, `App.vue:395`).
  - The global key handler ignores every key while a picker is open (`apps/app/src/App.vue:38`), and that includes `Esc`, whose handler (`store.ts:483`) is never reached.
  - So after `P`, no keyboard shortcut works until a mouse action leaves the list (Settings, Help, the Trash, the view editor).
  - This happens on a fresh install, or after the `priority` key is renamed or deleted.
- Values point to a property by id, never by key ([DATA-22]). That's what makes key renames safe everywhere else.

**Options.**
1. **A hotkey column on property definitions (the spec as written).** Any property can have a letter.
   - Pro: general.
   - Con: two devices can give the same letter to two properties, so it needs a conflict rule and UI. Letters must be checked against the whole keymap. Commands have to be built from data. And nothing asks for a second letter: most free single letters are taken (D, M, X, E, F, P, R…).
2. **Change the spec to "the property keyed `priority`".**
   - Pro: least work.
   - Con: binds a key to a property by its key, which [DATA-22] avoids everywhere else. A rename silently drops `P`.
3. **Bind `P` to a property by id, as one synced setting.** It defaults to the property keyed `priority` when never set.
   - Pro: rename-safe and delete-safe. One letter means one property by construction, so there's no sync conflict to resolve. Can grow to more letters later, as one setting per letter.
   - Con: a small settings control.
4. **Drop `P`.**
   - Con: `P` is in daily use. `.` then choosing the property takes two steps.

**Recommendation.** Option 3.
1. **The setting.** A synced setting, the [DATA-27] pattern with an id derived from its name, holds the id of the property `P` sets.
   - If it was never set, `P` sets the live property keyed `priority`, if there is one. This default is worked out when read; nothing is written at start-up. So a fresh device can't overwrite another device's choice (R-45).
   - "Unbound" is stored as an explicit empty value, so it differs from "never set".
2. **Settings → Properties.** The selected property's panel has a "Set with P" switch.
   - Turning it on for one property moves `P` to it. Turning it off on the bound property leaves `P` unbound.
   - It's a command, so it can be undone, and it has a keyboard path.
3. **When `P` has no live property** (none bound, deleted, or no `priority` by default), `task.setPriority` isn't offered.
   - `P` does nothing, and nothing jams. This fixes the bug above.
   - The shortcut sheet and the hints leave `P` out.
4. **Names.** When bound, the command's title and the [UI-61] hints use the property's name ("Priority (P)"). The three `'priority'` literals go. Core exposes which property `P` sets.
5. **One sub-point for the owner to confirm** (*settled by N4: the pill is dropped, so this point no longer applies*). The detail pane draws the priority value as an accent pill (`PropertyEditor.vue:58`, from the mocks). Suggested: the pill follows the `P` property ("the main property"), so it survives a rename too.

**Why.** The flaw is identifying a property by its key, which the data model deliberately avoids ([DATA-22]). Option 2 writes that flaw into the spec.

Option 1 fixes it but buys generality nobody has asked for, plus a real sync problem: two properties claiming one letter. Option 3 fixes the identity problem in the smallest correct way. Storing letter → property, not property → letter, makes "one letter, one property" true by construction under sync, and adding letters later costs one setting each.

The read-time default keeps today's behaviour for the owner with no migration. Option 4 removes a key the owner uses.

**What it changes.**
- **Spec:**
  - `docs/spec/commands.md:49`: "`P` | Set the property chosen with "Set with P" in Settings → Properties; by default the one keyed `priority`. Not offered when there is none."
  - New [PROP-23] for the switch.
  - [DATA-27]: name the new synced setting.
  - [CMD-07]: unchanged.
- **ADR:** yes.
- **Review findings:**
  - R-31 (the literal special case);
  - R-25 (keyboard handling: the jam comes from a picker state with nothing shown; the fix here removes the trigger, while R-25's single key scope removes the class);
  - R-45 (no start-up writes).
- **Tests:**
  - [CMD-07]: `P` opens the bound property's picker.
  - After renaming that property's key, `P` still works.
  - With no bound property, `P` does nothing and the next key, such as `D`, still works. This is the regression test for the jam.
  - The switch moves `P`, and undo moves it back.
  - The default is the property keyed `priority` when never set.
  - [UI-61]: the hint shows the property's name.

---

### Q19. Tailwind

**What it's about.** ADR 018 adopted Tailwind v4 to read the design tokens. Components never adopted it: all 36 Vue files style themselves with scoped `<style>` blocks. The question is whether to remove it or start using it.

**Today.**
- Wiring: `packages/ui/src/styles/app.css:3` (`@import 'tailwindcss'`), `:12-13` (`@source`), `:15-35` (`@theme inline`). Plugins: `apps/app/vite.config.ts:1,13`, `packages/ui/histoire.config.ts:2,13`. Dev dependencies: `package.json:48,70`. Docs: ADR 018:25 and :33, `docs/spec/ui.md:12` ("Tailwind v4 reads these variables").
- **The review is half right. No utility class is relied on, but Tailwind is not unused.** I compiled `app.css` with Tailwind's own compiler against the sources it scans (a scratch probe).
  - **Its base reset (preflight) is load-bearing.** It sets `box-sizing: border-box`, zero margins, padding and borders on everything. It strips button and input styles and list bullets, makes `svg` and `img` block-level, makes headings inherit their font, sets `line-height: 1.5` on `html`, and adds the `[hidden]` rule. Every component's CSS is written on top of that reset. Removing the import alone would shift most of the 70 visual snapshots.
  - **It generates global utility classes for words it finds anywhere in the sources.** These include `.hidden`, `.block`, `.flex`, `.grid`, `.collapse`, `.static`, `.grow`, `.filter`, `.sr-only`, `.border`, `.ring` and `.outline`. Four of these names are used as component classes:
    - `Chip.vue:11` `sr-only`;
    - `ViewEditor.vue:450-452` `static`;
    - `TagSettings.vue:96` `grow`;
    - `ViewSettings.vue:92` `filter`.

    Each component defines its own rule too, and its unlayered scoped rule beats Tailwind's layered one, so nothing is broken. But it is a latent clash: the next `class="hidden"` or `class="collapse"` silently picks up Tailwind's meaning.
  - The `--color-*` variables from `@theme inline` are used nowhere. Components use `var(--bg)` etc. directly.

**Options.**
1. **Remove Tailwind; keep its reset as our own file.** Copy preflight (MIT; keep the licence header) into `packages/ui/src/styles/reset.css`, inside `@layer base`, so the cascade is unchanged. Pros: pixel-identical; one styling method; no global utility classes; one less build plugin in two configs. Cons: we now own about 120 lines of reset (they rarely change).
2. **Remove Tailwind and switch to a published reset** (modern-normalize or similar). Cons: different defaults, so snapshots change, for no gain.
3. **Start using Tailwind utilities in templates.** Pros: it is what the original brief named. Cons: two styling systems, scoped CSS and utilities, in a codebase that has written 36 components the first way. That runs against the review's "one canonical way" theme. Class strings in templates also make the chooser's text-only rule (`scripts/test-impact/choose.ts` `isTextOnly`) treat styling changes as attribute changes.
4. **Keep it as it is.** Cons: a build dependency used for a reset, and the latent class clashes stay.

**Recommendation.** Option 1.
- Add `packages/ui/src/styles/reset.css`: Tailwind 4.3.3's preflight, verbatim, in `@layer base`, with its MIT header and the version it came from.
- `app.css`: replace `@import 'tailwindcss'` with `@import './reset.css'`. Delete the `@source` lines and the `@theme inline` block. Keep the `@layer base` rules.
- Remove `tailwindcss()` from `apps/app/vite.config.ts` and `packages/ui/histoire.config.ts`. Remove `tailwindcss` and `@tailwindcss/vite` from `package.json`.
- If stylelint objects to vendor selectors in the reset, disable those named rules for that file only.
- `docs/spec/ui.md:12`: drop "Tailwind v4 reads these variables".

**Why.**
- Scoped CSS is the method the code already uses. Adopting utilities now would create a second way and a large, mechanical rewrite for no user-visible gain.
- The reset is the only thing Tailwind contributes. Owning it keeps every pixel and removes the clash risk.
- Option 2 changes pixels for nothing. Option 4 keeps a dependency whose main effect is a hazard.

**What it changes.**
- ADR: a new ADR, "No Tailwind; the UI is styled with scoped CSS and one reset". It amends ADR 018 (its devDependency list and its Consequences line ":33"), with a back-link in 018's status line. The same ADR can carry Q20.
- Spec: `ui.md:12` wording. [UI-01] is unaffected (the reset has no colours).
- Findings: R-32 ("Tailwind is either removed or used" is settled).
- Tests: the 70 visual snapshots must pass unchanged, with no `visual-change:` line. That is the proof the reset is identical. Add a unit check (in `design.test.ts` or a lint rule) that no file imports `tailwindcss`.

---

### Q20. Component tests (`@vue/test-utils`, `happy-dom`)

**What it's about.** Both packages are installed for testing Vue components in isolation in a fake DOM. Nothing uses them. Should we start writing such tests, or remove them?

**Today.**
- `package.json:54` (`@vue/test-utils`) and `:63` (`happy-dom`). No file imports either. Vitest has no DOM environment configured (`vitest.config.ts:3-11`).
- Tests today come in three kinds:
  - unit tests for logic in `filter`, `core` and `packages/ui/src/logic/*.test.ts`;
  - 170 E2E tests (`tests/e2e`), chosen per change by recorded coverage (ADR 042);
  - 70 visual snapshots of Histoire stories.
- The big untested thing is `apps/app/src/store.ts` (1835 lines, R-30). Its only DOM use is focus: `document.activeElement` (`store.ts:470`) and two `focusin`/`focusout` listeners (`:1250-1251`). Vue's `reactive`/`computed` run in Node without any DOM.
- The large components hold real logic: `ViewEditor.vue` (996 lines), `TaskList.vue` (645), `PropertySettings.vue` (568), `EntryField.vue` (551).

**Options.**
1. **Remove both; logic leaves components.** Rule: a component's non-trivial logic lives in a `.ts` module and gets unit tests. That covers parsing, state machines, list cursors (R-27's `ListCursor`) and key maps. Components only bind. E2E covers behaviour, snapshots cover looks. Pros: one place per kind of test; the fastest tests test the logic. It matches the review's direction (R-15, R-16, R-27, R-30). Cons: until extractions happen, component logic is covered only by E2E.
2. **Adopt `@vue/test-utils` + `happy-dom` component tests.** Pros: faster than E2E for component-local behaviour. Cons: happy-dom has no layout and imitates focus and keyboard events. Reka UI's dialogs, comboboxes and teleports are where happy-dom differs from WebKit, so tests pass there and fail in the app. Most bugs found so far cross layers (progress.md patterns A, C, D: refresh vs draft, two layers handling one key, fast input vs async work), and isolated component tests can't see them. It adds a fourth kind of test and a second DOM.
3. **Vitest browser mode** (real Chromium through Playwright) for component tests. Pros: real layout and focus. Cons: a new runner and dependency; slower than happy-dom. It overlaps with E2E, which the chooser already keeps short before a commit.
4. **Keep `happy-dom` only, for store tests.** Cons: unnecessary. Once the store's focus reads go through an injected function (a small "focus" port), its modules run in plain Node.

**Recommendation.** Option 1.
- Remove `@vue/test-utils` and `happy-dom` from `package.json`.
- Write the testing layers into the ADR (with Q19):
  - (a) logic, anywhere including the store, lives in `.ts` modules with unit tests in Node;
  - (b) the store reads the DOM only through injected functions (focus now), so its modules are unit-testable as R-30 splits it;
  - (c) components are covered by E2E for behaviour and stories plus snapshots for looks;
  - (d) a component that grows logic gets it extracted, not a component test.
- Add an unused-dependency check (knip, already suggested in R-33 for unused exports) to `verify:quick`, so an unused package can't sit there again.

**Why.**
- The costly gaps are the store and component logic, and both are best tested as plain TypeScript. That is also where the review moves code.
- happy-dom tests would be fast, but they fail exactly where this app's bugs have been: focus, keys, Reka UI, cross-layer timing.
- Browser-mode component tests duplicate E2E at a different seam, and E2E is already cheap before a commit thanks to the chooser.

**What it changes.**
- ADR: the same new ADR as Q19. It amends ADR 018's devDependency list and records the test layers.
- Findings: R-32 (step 5), R-30 (store modules with an injected focus port), R-27 (`ListCursor` unit-tested), R-33 (knip).
- Tests: knip in `verify:quick`. The first store-module split (R-30) arrives with unit tests that run without a DOM.

---

### Q21. Spec-check strictness and `apps/`

**What it's about.** The rule "spec first" (CLAUDE.md) is checked by `spec:check`'s diff rule. If code changes without a spec or ADR change, the commit needs a `no-spec-change: <reason>` line. Changed snapshots need a `visual-change:` line. Today the rule is only a warning on this machine, never runs as an error anywhere (CI is off), and doesn't look at `apps/`, where `store.ts` and `App.vue` hold much of the behaviour.

**Today.**
- `codeChanged` counts only `packages/**` `.ts`/`.vue`/`.css` (`scripts/spec-check/lib.ts:189-191`). The message says "code in packages/ changed…" (`:201`).
- Errors only when `strict` (`lib.ts:206-209`). Strict needs `CI` (`scripts/spec-check.ts:40-45`). Locally it is a warning, using no commit messages (`:47-50`).
- The pre-commit hook runs `spec:check --staged` (`lefthook.yml:17-18`), before a commit message exists, so the rule can't see a waiver there.
- CI runs only by hand (`.github/workflows/ci.yml:3-5`), with an empty `SPEC_CHECK_BASE` on manual runs (`:22`).
- **Also found:** CI checks the whole pushed range against all of its messages joined together (`spec-check.ts:43-44`). So one `no-spec-change:` line in any commit waives every commit in the push.
- `docs/README.md:36` and `:56` describe the rule for `packages/*` only.
- **History** (all 149 commits): only 5 changed `packages/` or `apps/*/src` code with no spec/ADR change and no waiver. All 5 are from 2026-09-27 (the initial builds of already-written spec). Every one of the 40 snapshot commits has its `visual-change:` line. Only one commit changed `docs/spec` without a test or waiver (93189bf). Making the rule an error would not have blocked normal work.

**Options.**
1. **Error at commit time, in a `commit-msg` hook, covering `apps/`; CI checks each commit.** Pros: the rule is checked exactly where the message exists. It runs on both machines, in both tiers, from today, without waiting for CI. It covers where the behaviour now lives. Cons: one more hook. `git commit --amend` compares against the commit being replaced, so it can miss files that were already in it (CI catches that).
2. **Only cover `apps/`; keep warnings locally, errors on CI in Phase 4.** Cons: until Phase 4 nothing enforces it. Warnings scroll by in hook output.
3. **Error in pre-commit**, with the waiver in a file or env variable. Cons: invents a second waiver mechanism; the commit message is the record.
4. **Leave it.** Cons: a CLAUDE.md non-negotiable stays unenforced (R-36).

**Recommendation.** Option 1.
- **Code** means non-test `.ts`/`.vue`/`.css` under `packages/*/src/**` and `apps/*/src/**`, plus `apps/*/index.html` and `apps/*/src-tauri/{src/**,tauri.conf.json,capabilities/**}`. The Tauri files are rarely touched, but they carry security behaviour (CSP, permissions, R-55); a waiver costs one line. Scripts stay out: they implement ADR 042's tooling and have their own tests.
- **Hooks:**
  - `lefthook.yml` gets `commit-msg: spec-check: run: npm run -s spec:check -- --diff-only --message-file {1}`, with `strict = true`;
  - pre-commit keeps the ID checks only (`--no-diff`), so the same warning isn't shown twice;
  - `verify:fast`/`verify` keep the diff check as a warning (there is no message yet).
- **CI** (when switched on) checks each commit in the range separately, with that commit's own message, using the same `checkDiff`. So a waiver covers only its own commit, as it does locally.
- **Docs:** `docs/README.md:36,56` and `docs/phases.md:83,85` say `packages/*` and `apps/*`, and the hook.
- `lib.ts` gets a single `isCode(path)` predicate. R-41 wants one shared path module; put it in `scripts/lib/paths.ts`.

**Why.**
- The rule protects the owner's main non-negotiable, and it is cheap: 5 misses in 149 commits, all from the first day.
- The `commit-msg` hook is the only local place where both the staged files and the message exist, so it can be strict without a new waiver mechanism.
- Waiting for Phase 4 CI leaves the gap open for weeks.
- Checking per commit on CI fixes a loophole the review didn't mention.

**What it changes.**
- ADR: a small new ADR, "The spec/ADR diff rule is an error at commit time and covers apps/". It amends the rule's description in `docs/README.md` and `phases.md`. ADR 042's tiers stay as they are.
- Findings: R-36 (all of it), R-41 (the shared path predicates).
- Tests (`scripts/spec-check/lib.test.ts`):
  - `apps/app/src/store.ts` alone, strict: error;
  - the same with a waiver: info;
  - `apps/app/src/store.test.ts`: not code;
  - `apps/app/src-tauri/tauri.conf.json`: code;
  - CI per-commit: two commits, a waiver only in the first, the second (code only) fails;
  - `--message-file` reads the message.

---

### Q22. Seed datasets into core

**What it's about.** `?seed=fixture` and `?seed=large` fill an empty database with sample data for development and E2E tests. The data is written as raw rows by code in `tests/`. So it can hold rows the app would never write, and the app imports from `tests/`. The question is whether the seeds should move into core and be built by the same functions the commands use.

**Today.**
- `apps/app/src/dev.ts:18-31` dynamically imports `../../../tests/perf/dataset` and `../../../tests/fixtures/dataset`.
- `tests/fixtures/dataset.ts:88-121` writes `property_def`, `task`, `task_tag` and `task_prop` rows directly. It copies core's id formulas (`:107`, `:114`) and sets no `created_at` (`:100-104`). "Old idea" is `isDeleted: 1` with no `deleted_at` (`:77`, `:103`); `deleteTaskTx` always sets one (`packages/core/src/tasks.ts:351-355`).
- `tests/perf/dataset.ts` reuses the fixture's properties (`:4`) and writes raw rows too (`:30-36`, `:58-65`).
- **Readable ids matter.**
  - The executable examples in `docs/spec/filters.md` (8 `filter-example` blocks) list expected task ids such as `car-insurance`. `tests/integration/docs-examples.test.ts:31-34` compares them.
  - `tests/integration/fixture.test.ts:36-45` does the same.
  - But `createTaskTx` takes its id from `tx.insert`, which calls `ctx.storage.createId()` (`tasks.ts:141`, `tx.ts:24`). `createPropertyTx` does the same for option ids (`tasks.ts:452`). So "build through Tx" needs a way to get deterministic ids.
- **Tx can't read its own writes.**
  - `createTaskTx` checks the parent exists with a query (`tasks.ts:138`) and picks the order key from stored siblings (`:142`).
  - So the seed must commit one task at a time. Otherwise a child fails (parent not stored yet), or siblings get the same key.
- "Old idea" exists on purpose: it is the E2E subject for [UI-63]'s "Deleted earlier" (`tests/e2e/trash.spec.ts:20`, `:34`). The same text is unit-tested in `packages/ui/src/logic/format.test.ts:98`.
- **Also found:** `npm run lint:deps` cruises only `packages scripts` (`package.json:22`), so no dependency rule sees `apps/` at all.

**Options.**
1. **Move both seeds into core and build them through Tx functions.** Put them in `packages/core/src/seed/`, exported as a subpath `@cinnabar/core/seed`, not from `index.ts`. Pros: the seed uses the same functions as the app, next to them, so a change to a Tx function shows up in the seed's own tests. Core's unit tests, the integration tests, perf, docs-gen and `dev.ts` all share one dataset. The app stops importing `tests/`. Cons: test data inside a product package, kept out of the main export.
2. **Keep the seeds in `tests/` but build them through core.** Cons: the app still imports from `tests/` (needs a cruiser exception). Core's own unit tests can't use it without importing upward from `tests/`, so the six copies of the "Paper mock" properties (R-39) partly stay.
3. **A new workspace package `@cinnabar/testkit`** (seed, `createTestCore`, `fixedClock`), depending on core. Pros: product packages hold no test data. Cons: core's own tests importing testkit makes a cycle (core → testkit → core), which `no-circular` forbids. So core's tests keep their own copies.
4. **Keep raw rows, add an invariant check.** Cons: two writers of the same data stay; every core rule change must be copied into the fixture by hand.

**Recommendation.** Option 1, with these details.
- **Where.**
  - `packages/core/src/seed/fixture.ts` and `seed/large.ts`, exported as `@cinnabar/core/seed` (like `@cinnabar/storage/sqlite`). `dependency-cruiser`'s `core-allowed-deps` treats `seed/` like `testing.ts`.
  - `FIXTURE_PROPERTIES` (data only) and `FIXTURE_TODAY` move to `packages/filter/src/testing.ts`, the lowest layer, so filter's tests, core's seed, core's `testing.ts` and `scripts/docs-gen/filter-grammar.ts` all use one list.
  - Delete `tests/fixtures/dataset.ts` and `tests/perf/dataset.ts`.
- **How.**
  - The seed runs core's Tx functions (`createPropertyTx`, `createTaskTx`, `completeTaskTx`, `deleteTaskTx`), one `inTx` per task.
  - It uses its own context:
    - a settable clock, so `completed_at` and `created_at` get the fixture's fixed instants (each task a distinct `created_at`, so the Inbox's newest-first order is stable);
    - `device` set per task ("hermes" where the fixture says so);
    - a deterministic id source.
  - For the ids, add an `ids: () => string` option to `createContext` (default `storage.createId`), used by `Tx.insert` and `createPropertyTx`. The seed passes a sequence: `storage.idFromString('seed:<dataset>:<n>')`.
  - The seed returns a name ↔ id map. `docs-examples.test.ts` and `fixture.test.ts` translate ids to names through it, so `filters.md` keeps its readable names. Option ids come from the schema (`optionId(schema, key, label)` already exists in `core/src/testing.ts:62`).
  - This removes `mapId` and the copied id formulas.
- **The legacy row.** "Old idea" is created and deleted through `deleteTaskTx`, so it gets a `deleted_at`.
  - [UI-63]'s "tasks deleted before the Trash existed come last as 'Deleted earlier'" is then covered by a core test of `listTrash` with an explicit legacy row, written raw and labelled as pre-[DATA-37] data, and by the existing `format.test.ts:98`.
  - `trash.spec.ts` expects a date for "Old idea" instead.
- **The app.**
  - `dev.ts` begins with `if (!import.meta.env.DEV) return;` before the dynamic `import('@cinnabar/core/seed')`, so the production build leaves the seed out.
  - Add `apps` to `lint:deps` and a cruiser rule "apps never import tests/".
- **Speed.**
  - One commit per task costs time. On SQLite in Node (perf, 10,000 tasks) that is a few seconds.
  - For `?seed=large` on Evolu in the browser (2,000 tasks), measure it. If it is too slow for the 30 s wait in `layout.spec.ts:141`, lower the count for the browser. Don't go back to raw rows.
- `choose.ts` `SHARED` gets `packages/core/src/seed/` and `packages/filter/src/testing.ts` in place of `tests/fixtures/`.

**Why.**
- Pattern G in progress.md ("test data not made the way the app makes it") and R-51 (rules enforced only by the writer) both say test data must come from the app's own write path. Phase 4's import and sync tests need data that obeys core's rules.
- Core is the only home where both core's own tests and the app can use the seed without cycles or upward imports.
- A subpath export keeps it out of the main API, as `testing.ts` already is.
- A deterministic id source keeps the readable docs and reproducible runs, without giving product commands a "choose your id" argument.

**What it changes.**
- ADR: a short ADR, "Seed datasets live in core and are built through its Tx functions" (R-39 asks for one). It records the `ids` option on `createContext` and the subpath export. Nothing in an existing ADR is amended.
- Spec: none (dev-only hooks). `CLAUDE.md`'s "Dev-only URL hooks" line stays true.
- Findings: R-39 (all of it), R-55 (the id formulas stop being copied), R-38 (`SHARED`), R-41 (helpers), R-04 (`fixedClock` is the seed's clock).
- Tests:
  - every seeded row passes what command-written data passes: deleted ⇒ `deleted_at`; every task has `created_at`; tag and value row ids match core's formulas. One check over the whole seed, on both adapters once R-40's contract suite exists;
  - the seed is deterministic: two runs give identical rows;
  - `listTrash` orders a legacy row last;
  - a cruiser rule "apps ↛ tests".

---

### Q23. Docs-only commits and `docs/spec`

**What it's about.** ADR 042 has two tiers: a fast check before each commit and a full background run after it. Each has a "docs only, nothing to run" rule, and the two rules define "docs only" differently. Example: you edit one sentence of `docs/spec/ui.md`. The fast tier runs every check and unit test, plus the E2E tests named after the IDs you touched. The full run then skips the commit. Is that right?

**Today.**
- **Fast tier.** `isDocsOnly` excludes `docs/spec/` and `docs/generated/` (`scripts/test-impact/choose.ts:76`). Docs mode runs only `docs:check` and `spec:check` (`choose.ts:138`, `scripts/verify-fast.ts:34-36`). A `docs/spec` change instead goes through `verify:quick` and picks E2E tests whose titles name a changed ID (`choose.ts:164-166`).
- **Full run.** `onlyDocsChanged` counts all of `docs/`, spec included (`scripts/test-impact/analysis.ts:114`, tested at `analysis.test.ts:39`). `verify-commit.ts:30-43` skips the run when only `docs/` changed since a passed full run.
- **This matches ADR 042 as written**: §2 "the tests named after spec IDs whose rules changed in docs/spec/", §3 "outside docs/spec/ and docs/generated/" for the fast tier, and "everything … is in docs/" for the full run. So the question isn't a contradiction between code and ADR. It is whether the ADR's choice is right.
- **What actually reads `docs/`:**
  - `tests/integration/docs-examples.test.ts:10` reads `docs/spec/filters.md` (a unit test);
  - `spec:check` reads `docs/spec`;
  - `docs:check` compares `docs/generated` with the code.

  No E2E test, story or app code reads `docs/`.

**Options.**
1. **Docs-only changes never run E2E or snapshots, in either tier. A change that touches `docs/spec` also runs the unit tests.** The full run, for a docs-only range, runs just the docs and spec checks, plus the unit tests when `docs/spec` changed, in its checkout, and records the result. Pros: runs exactly what can change. The full run stays the authoritative gate even if `verify:fast` was skipped. Cons: a small change to ADR 042 and to `verify-commit.ts`.
2. **Keep ADR 042 as is.** Cons: on a spec-only commit the fast tier runs E2E tests on unchanged code and unchanged tests, so they can only repeat their last result. And if `verify:fast` was skipped, a broken executable example in `filters.md` reaches a "passed" session end, because the full run skipped it.
3. **Never skip the full run for `docs/spec`.** Cons: about 4 minutes (Mac) or 20 (VPS) of E2E and snapshots for a sentence. The skip was the owner's request (ADR 042 §3).

**Recommendation.** Option 1.
- **One path classifier** in `scripts/lib/paths.ts` (R-41), used by `choose.ts`, `analysis.ts` and `spec-check`. It sorts paths into `docs` (anything under `docs/`), `spec` (`docs/spec/**`), `app code`, `test`, `shared`, and so on.
- **Fast tier**, when every changed path is under `docs/`:
  - run `docs:check` and `spec:check`;
  - if any is under `docs/spec/`, also run `npm test` (unit tests only, no typecheck or lint: nothing typed changed);
  - no E2E, no snapshots.
- **Spec-ID selection** of E2E tests applies only when the change also touches app code. There it is a second route to the tests, for code lines the coverage map misses.
- **Full run**, when only `docs/` changed since a passed full run:
  - no checkout build, no E2E, no snapshots;
  - if `docs/spec/` is in that range, run `npm test`, `spec:check` and `docs:check` in the verify checkout, and log a `full` record with `mode: 'docs'`, so the session-end rule still rests on a recorded result;
  - otherwise skip as today.
- The session-end rule in CLAUDE.md stays as written.

**Why.**
- E2E and snapshots test code, and none of them reads `docs/`. On unchanged code and unchanged tests they can only repeat their last result.
- The one test that reads the spec is a unit test. So the right run for a spec edit is the unit tests, in both tiers.
- Doing it in the full run too removes the only way a spec-only commit could end a session with a red test.
- Option 3 spends minutes on a known result.

**What it changes.**
- ADR: a new ADR amending ADR 042 §2 (spec-ID selection only alongside code) and §3 (what a docs-only change runs in each tier), with a back-link in 042's status line.
- Findings: R-41 ("docs only" three ways becomes one classifier), R-38 (the same classifier marks unknown paths as "run everything").
- Tests:
  - `choose.test.ts`: a `docs/spec`-only change gives mode `docs` with "unit tests" and no E2E; a `docs/spec` plus code change still adds the ID-named tests;
  - `analysis.test.ts`: a docs range with spec gives "unit tests", without spec "skip";
  - one classifier test table shared by the three callers.

---

### Q24. Struck-through completed rows after ADR 036

**What it's about.** Before ADR 036, a task you completed stayed in the list, struck through, until its countdown ended. ADR 036 made completing instant. The review suspects the struck-through path is now dead, kept alive only by an old core test, and asks whether it can be deleted.

**Today.**
- The path is **not dead**. Core marks a row `completed: true` whenever it is done **and** lingering (`packages/core/src/display.ts:111`, and flat mode `:127`). The list passes that on as `struck` (`packages/ui/src/components/TaskList.vue:420`), and the row draws the title muted and struck through (`TaskRow.vue:248-251`).
- The store no longer lingers a task *because* it was completed: `Linger.kind` is only `'moved'` (`apps/app/src/store.ts:43-44`), and `task.toggleComplete` is excluded from lingering (`:1183`). But two paths still reach the branch. I found them by reading the code; I didn't run them.
  1. **A completed task edited out of a view that lists completed tasks.** For example, a view `#work` shows done tasks too. Remove `#work` from a done task there.
     - `matchedInView` doesn't filter by status, despite its comment "The open tasks…" (`store.ts:1187-1188`), so the task counts as matched before the edit.
     - `lingerIfLeft` then lingers it (`:1191-1203`), and it draws struck through with "→ Logbook" and the ring.
     - [UI-46] (`docs/spec/ui.md:61`) says such a task is "dimmed, with → destination". The strike is extra, and the task wasn't struck a moment earlier.
  2. **Completing a task while its countdown runs.** Edit an open task so it leaves the view (it lingers), then press `X` on it.
     - Nothing stops its linger: `pruneLingering` keeps it, because it still doesn't match and is still present (`store.ts:1128-1136`).
     - It is now done and lingering, so it stays, struck through, until the ring ends.
     - That contradicts [CMD-33] (`docs/spec/commands.md:71`): "Completing … tasks that the view then no longer shows removes them at once, with no countdown."
- `packages/core/src/display.test.ts:135-145` still asserts the pre-036 behaviour ("a task completed during this visit stays visible, struck through"), tagged [UI-17].
- No E2E test or story covers a struck row.
- **ADR 036's Consequences** say "the struck-through look remains for completed tasks a view still lists". The code has no such look: done rows in the Logbook or All tasks show a checked box, not a struck title. The strike exists only in the lingering branch.

**Options.**
1. **Delete the strike entirely and fix path 2.** Remove `OutlineItem.completed`, its two set sites, the `struck` prop and `.row.struck`. Completing a lingering task ends its countdown, so it leaves at once. Path 1 then looks like any edited task, as [UI-46] says. Pros: code matches [UI-46] and [CMD-33]; dead styling is gone. Cons: a tiny visible change in path 1.
2. **Keep the strike for path 1 only, fix path 2.** Pros: a done task leaving reads as "done". Cons: it is a look the spec doesn't describe, for a rare case, and that a completed task in a list doesn't otherwise have.
3. **Leave it.** Cons: path 2 is a spec deviation, and the old test pins pre-036 behaviour.

**Recommendation.** Option 1.
- Core:
  - delete `completed` from `OutlineItem` (`display.ts:18-19`) and both places that set it (`:111`, `:127`);
  - replace `display.test.ts:135-145` with a test that a lingering done task is laid out like any lingering task (present, not counted, no extra flag).
- UI: delete the `struck` prop (`TaskRow.vue:32`, `:119`), the binding (`TaskList.vue:420`) and the CSS (`TaskRow.vue:248-251`).
- Store: when `task.toggleComplete` (or the subtasks-asking variant, ADR 044) completes or reopens a task that is lingering, stop its linger before the refresh. It then leaves at once ([CMD-33]), with the "Completed …" toast and [UI-48]'s selection rule.
- Fix the `matchedInView` comment to "the tasks the view shows as matches", since it does include done ones. Done tasks lingering after an edit is correct per [UI-46].
- Spec: no rule changes; the code now meets [UI-46] and [CMD-33]. To make the edge explicit, add to [CMD-33]: "This includes a task whose countdown is running ([UI-17]): its countdown ends and it leaves at once."
- ADR 036: correct the Consequences sentence to "Completed tasks never show struck through; a view that lists completed tasks shows them with a checked box." Do it as a dated correction note in the ADR, the way ADR corrections are done under R-33.

**Why.**
- The struck look was the completion linger's mark, and ADR 036 removed that linger.
- What remains is a leftover that adds a look [UI-46] doesn't describe (path 1) and keeps a completed task on screen against [CMD-33] (path 2).
- Option 2 would keep a special look for a rare case and need a spec rule to justify it.

**What it changes.**
- Spec: one clarifying sentence in [CMD-33]. Correction note in ADR 036.
- Findings: R-42 (the mis-tagged test is replaced, not just retagged), R-33 (dead code and the stale comment).
- Tests:
  - E2E [CMD-33]: edit a task so it lingers, press `X` on it, and it is gone at once with "Completed “…”";
  - E2E [UI-46]: in a view that lists done tasks, edit a done task out, and the row shows "→ destination" and is not struck (`text-decoration` isn't `line-through`);
  - core: the replacement layout test above.
- Since `TaskRow.vue` changes, delete and re-record its story snapshots and those containing it, per progress.md pattern K. They should come out identical, because no story shows a struck row.

---

### Q25. Where a task goes when a cycle is repaired
*Discussed with the owner in conversation, 2026-10-01.*

**What it's about.** On the Mac you move task A under task B. Meanwhile, offline, the phone moves B under A. After they sync, A is inside B and B is inside A. That loop can't be drawn. The app detects it and repairs it: it takes the task with the lowest id in the loop and gives it a new parent. The question is which parent.

**Today.**
- The spec says "its last known non-cyclic parent", that is, where it was before the move that made the loop (`docs/spec/hierarchy.md:29`, [TREE-09]).
- Finding that parent needs the history of the task's `parent_id` (`packages/core/src/cycles.ts:70-81`).
- That history comes from an optional adapter method, `columnHistory` (`packages/storage/src/adapter.ts:73`). Only the SQLite test stand-in implements it (`packages/storage/src/sqlite-adapter.ts:171`). The Evolu adapter doesn't.
- So in the real app the history is always empty and the task always goes to the top level. The spec promises one thing and the app does another.
- The repair query reads rows with no `ORDER BY` (`packages/core/src/cycles.ts:18`). With several loops, devices could repair them in a different order.

**Options.**
1. **Read the history from Evolu's internal `evolu_history` table** (`node_modules/@evolu/common/dist/src/local-first/Db.js:439`).
   - Pro: the spec stays as it is, and the task goes back where it was.
   - Con: that table isn't part of Evolu's public API. Its layout (binary ids, encoded timestamps) can change in any upgrade, and Evolu's own comment says history storage will change.
   - Con: a lot of code for a rare case.
2. **Amend the spec: move it to the top level.**
   - Pro: simple and predictable, and identical on every device. It's what the app already does.
   - Pro: the optional `columnHistory` method can be removed.
   - Con: the task ends up somewhere you didn't put it.
3. **Store the previous parent in a new column (`prev_parent_id`).**
   - Pro: uses no Evolu internals.
   - Con: a schema change for a rare case.
   - Con: it remembers only one step back, and the concurrent move can overwrite it, so it isn't reliable.

**Recommendation.** Option 2.
- [TREE-09] becomes: "the task with the lowest id in the cycle is moved to the top level; a warning is logged and a toast says so".
- The toast reads: "Moved 'X' to the top level to fix a conflict between devices".
- The repair query is ordered by id.
- `columnHistory` is removed from the adapter interface and from the SQLite adapter.

**Why.** A loop needs two devices to move tasks into each other's subtrees before syncing, which is very rare for one person. When it happens, a predictable result is easier to understand than a restore that depends on undocumented Evolu internals. Option 3 adds a column and still isn't reliable. The toast keeps the repair from being a silent surprise.

**What it changes.**
- **Spec:** [TREE-09] reworded as above. [TREE-10] (convergence) unchanged.
- **ADR:** yes, amending [TREE-09].
- **Findings:** R-47 shrinks to the `ORDER BY` fix, removing `columnHistory`, and the toast.
- **Tests:**
  - [TREE-09]: the lowest-id task goes to the top level and a toast event is emitted;
  - [TREE-10] on two Evolu replicas (R-40);
  - two loops repaired in the same order on both replicas.

---

### Q26. Two devices give tasks the same order key
*Discussed with the owner in conversation, 2026-10-01.*

**What it's about.** Each task has an `order_key`, a short string such as `a0` or `a1V`. Sorting by it gives the list order. Inserting between two tasks makes a key that sorts between theirs. The generator is deterministic: the same neighbours always give the same new key. So if the Mac and the phone both add a task at the end of the same list while offline, both get the same key. After sync they are "twins".

They still display in a stable order, because ties are broken by id. The trouble comes on the next insert. With no room between two equal keys, a new task (or ⌥↑/⌥↓) lands after both twins instead of between them. Views, sidebar groups and properties use the same kind of key.

**Today.**
- `between()` quietly switches to "after a" when `a >= b` (`packages/core/src/tasks.ts:111`); `orderKeyFor` is at `tasks.ts:113-122`.
- Keys are made in five places:
  - task siblings (`tasks.ts:113-122`);
  - SQL `max(order_key)` for views (`packages/core/src/views.ts:507-510`);
  - the last property in memory (`tasks.ts:453-456`);
  - `groups.at(-1)` (`views.ts:563`);
  - hand-written `a${i}` keys for built-ins (`views.ts:129`, `:186`), which stop being valid past ten.
- Display sorts by (key, id) (`packages/core/src/display.ts:73`).

**Options.**
1. **A random suffix ("jitter") on every new key.**
   - Pro: twins practically never happen. Figma and others do this.
   - Con: keys get a few characters longer, and existing twins stay twins.
   - Con: two devices that each add several tasks at the same spot offline can see the batches interleave after sync. Each device's tasks keep their own order. For a todo list this is harmless.
2. **Treat (key, id) as the position, and re-key one twin before inserting between them.**
   - Pro: handles existing twins.
   - Con: an extra write per such insert. That write is made offline too and could collide again.
3. **Both.**

**Recommendation.** Option 3.
- One core `ordering.ts` provides:
  - `compareOrder(a, b)` by (key, id);
  - `appendKey`;
  - `keyBetween(prev, next)`, which adds a random suffix that keeps the key valid for the fractional-indexing library and re-keys a twin first when the neighbours are equal;
  - `siblingsOf`.
- Tasks, views, groups and properties all go through it.
- Built-in seed keys come from `generateNKeysBetween`.

**Why.** Jitter removes almost all collisions at the source. The tie handling is a cheap safety net for twins that already exist or still slip through. Display already sorts by (key, id). Neither option alone covers both new and existing twins.

**What it changes.**
- **Spec:** [TREE-05] (`docs/spec/hierarchy.md:20`) gains "keys are unique with high probability; ties are broken by id; an insert between equal keys first re-keys one".
- **ADR:** yes (order keys under sync).
- **Findings:** R-49 is implemented as decided.
- **Tests:**
  - a property test where two replicas append and insert-between concurrently, and order and placement are as intended;
  - eleven or more built-ins get valid keys;
  - an insert between twins lands between them.

---

### Q27. Which synced values may lose a concurrent edit?
*Discussed with the owner in conversation, 2026-10-01.*

**What it's about.** Evolu merges per column: when two devices change the same column of the same row, the later write wins whole. That is fine for one value such as a title. It loses data when one column holds several independent things, or when a save rewrites columns it didn't change.

**Today.**
- **The inherited-fields setting.** Which built-in fields inherit is one JSON map. `setInheritedTx` reads it, changes one key and writes it all back (`packages/core/src/settings.ts:38-42`). Toggling "Due inherits" on one device and "Do inherits" on another keeps only one toggle.
- **View saves.** `updateViewTx` writes the name, filter, layout, sort, grouping, chips and rules on every save (`packages/core/src/views.ts:535-551`). Rename a view on the Mac and change its filter on the phone, and the later save also writes back the old name.
- **Property options.** `property_def.options` is written whole (`packages/core/src/properties.ts:105-114`). The "option in use" check sees only this device's data.
- **Key renames.** A key rename rewrites five JSON columns per view (`properties.ts:74-81`).

**Options.**
- **A. One row or column per independent value.**
  - Pro: concurrent edits to different values both survive.
  - Con: more rows, and a large redesign for option lists or filters.
- **B. Write only the columns that changed.**
  - Pro: small and general.
  - Con: no help when two devices edit the same JSON column.
- **C. Accept "later edit wins"** for values edited as one unit in one editor.
  - Pro: no work, and the result is always a complete earlier version.
  - Con: a rare concurrent edit disappears silently.

**Recommendation.** A mix:
- **B as a general rule:** every update compares with what it loaded and writes only the changed columns.
- **A for inherited fields:** one setting row per field (`inherited:<field>`, deterministic id), with a read fallback to the old map for existing data.
- **C for option lists and a view's filter, sort, rules and chips.**
- An option removed on one device while set on a task on another shows as "unknown option" (needs repair) instead of breaking. See Q29.

**Why.** B fixes the most likely loss (two different edits to one view) at almost no cost. The inherited toggles are truly independent switches, so they deserve separate rows. Filters, rules and option lists are each edited as one thing in one place, so a concurrent edit is very unlikely, and redesigning them as rows would be large.

**What it changes.**
- **Spec:** [DATA-27] (settings rows), [DATA-31] (the setting is per field), [DATA-12] (removed options on tasks show as "unknown option").
- **ADR:** yes, extending ADR 014's G6 decision.
- **Findings:** R-50, and R-51 for the unknown option.
- **Tests:**
  - two replicas toggle different inherited fields, and both survive;
  - two replicas rename and re-filter one view, and both survive;
  - an option removed while in use elsewhere shows as unknown.

---

### Q28. Multi-select values under sync, and "add an option" to an inherited value
*Discussed with the owner in conversation, 2026-10-01.*

**What it's about.**
- **Part 1, storage.** A multi-select value (say Context = Home, Office, Phone) is one JSON list per task. Adding Office on the Mac while removing Phone on the phone, before they sync, loses one change. Tags had exactly this problem and got one row per tag. Hermes writing while you edit makes overlaps more likely.
- **Part 2, inherited values.** A parent has Context = [Home], and its subtask inherits it. You add Office to the subtask. The own value overrides the inherited one entirely, so what the add writes decides what you see.

**Today.**
- One row per tag exists for exactly this reason ([DATA-24], `docs/spec/data-model.md:103`; OQ-11 in `docs/open-questions.md:81`). Multi-select values are one JSON value in `task_prop.value`.
- Drop and add rules read the *effective* value and write it plus the new option as the own value (`packages/core/src/views.ts:353-360`).
- The row editor unions with the *own* value only (`packages/core/src/quick-entry.ts:374-381`), so the inherited Home disappears.
- [DATA-31] defines the effective value as the own value if set, otherwise the nearest ancestor's (`data-model.md:57`).

**Options.**
- **Part 1, A. One row per chosen option, like `task_tag`.**
  - Pro: concurrent adds and removes all survive, consistent with tags.
  - Con: a new table, a `tasks_v` change, moving existing values, and select ↔ multi-select ([PROP-08]) becomes a real conversion.
- **Part 1, B. Keep the JSON list, later edit wins.**
  - Pro: no work.
  - Con: silent loss, the problem tags already solved.
- **Part 2, (i) Add to what you see:** own = inherited options plus the new one.
  - Pro: matches "add".
  - Con: the subtask stops following later changes to the parent's value.
- **Part 2, (ii) Add only the new option.**
  - Con: the visible inherited options vanish.
- **Part 2, (iii) Inherit as "own plus inherited combined".**
  - Pro: adds never copy.
  - Con: an inherited option can't be removed on a subtask, and [DATA-31] changes.

**Recommendation.** **A** and **(i)**.
- Multi-select values are stored as one row per (task, property, option), live or deleted, like `task_tag`.
- `tasks_v` builds the list from them.
- An empty own set means "not set, so inherit". Like dates, a multi-select can't be overridden with nothing.
- Adding an option anywhere (row edit, drop or add rule, picker, agent) writes own = effective value + new option.

**Why.** The reason tags got rows applies equally to any set of values. Doing it before sync starts avoids migrating synced data later. "Add" should never make visible options disappear, and every path must behave the same way.

**What it changes.**
- **Spec:**
  - new [DATA-40] for multi-select rows, next to [DATA-24];
  - [DATA-12] stays (values store option ids);
  - [DATA-31] says how adding to an inherited multi-select works;
  - [PROP-08] says that select ↔ multi-select converts between storage forms.
- **ADR:** yes.
- **Findings:** R-50, R-02, R-16.
- **Tests:**
  - two replicas add and remove different options concurrently, and both survive;
  - adding to an inherited value gives inherited + new, by row edit, by drop rule and by picker;
  - select ↔ multi-select round-trips.

---

### Q29. Two devices create the same property key

**What it's about.** Property keys must be unique ([DATA-11]). Only the device that writes checks this, so two devices can each create one. Example: on the Mac, offline, you create `priority` as a select with P1–P3. On the phone, also offline, you create `priority` as a number. They sync. There are now two live `property_def` rows with key `priority`, different ids, different types. Filters, chips, sorts, quick entry and views all name a property by key, so "`priority`" no longer says which one.

The same thing happens when one device renames a property to a key that another device just created, and when a merge import brings in a property whose key already exists.

**Today.**
- The rule: `docs/spec/data-model.md:65` ([DATA-11]). Nothing in the spec says what happens after a merge.
- The checks are local only: `packages/core/src/tasks.ts:451` (create) and `packages/core/src/properties.ts:71` (rename). Import upserts raw rows with no check (`packages/core/src/export.ts:91-105`).
- Twins get the same `order_key`, because `createPropertyTx` appends with the deterministic `generateKeyBetween(last, null)` (`tasks.ts:453`, `:456`). `loadProperties` orders by `order_key, id` (`packages/core/src/query.ts:33`), so the lower id comes first, until someone reorders the list.
- **Every property command finds its property by key and takes the first match:** `find` (`properties.ts:9-13`, used by rename, edit, type change and delete) and `setPropertyTx` (`tasks.ts:237`). The second twin can't be edited, renamed, deleted or given a value from the app. The user can't fix the problem by hand.
- **`tasks_v` gets two columns with the same name** (`packages/storage/src/tasks-view.ts:68`). I checked SQLite's behaviour (node:sqlite): in a CTE, the second column is silently renamed `priority:1`. So the second twin's values vanish from every list, filter and chip. The review marked this a suspicion; it is real.
- **Worse, with inheritance on, values mix.** `carriedIndex` is a `Map` keyed by property key (`tasks-view.ts:49`), so both twins look up the *second* twin's carried value (`:64-65`). The visible `priority` column then shows the first twin's own value, or else the second twin's inherited value. The review missed this.
- `decodeTaskRow` also decodes multi-select columns by key (`query.ts:122`).

**Options.**
1. **Deterministic property id from the key** (`idFromString('property:<key>')`), so both devices write the same row.
   - Pro: no duplicate ever exists.
   - Con: the two creations merge column by column. The Mac's `type: select` can win while the phone's `options` win, or the reverse. Values from each device then don't fit the merged type.
   - Con: it breaks with rename. A property created as `prio` and renamed to `priority` keeps the id of `prio`. Creating a new `prio` later collides with it. Deleting and re-creating a key also revives the old row's id.
   - Converges (one row, last-writer-wins per column), but to a state that may be invalid.
2. **Lowest id keeps the key; each other twin is renamed by a repair** (to `priority_2`, …).
   - Pro: nothing is lost. Both properties work, each with its own values, type and options. The user can see both and clean up.
   - Pro: the same shape as cycle repair (Q25): lowest id, deterministic, run on every replica.
   - Con: views that name `priority` now mean the winner, even if a view was made on the losing device. If the types differ, such a view may stop compiling and show "needs repair" ([PROP-12]). That is visible, not silent.
   - Converges: every replica computes the same renames from the same rows and writes the same values. If replicas see different sets of twins at first, they may pick different suffixes. Last-writer-wins then picks one value per row; if that leaves a new duplicate, the next pass fixes it. Each pass reduces duplicates, so it ends.
3. **Merge the twins into one**: move the loser's values into the winner (matching options by label, converting types), then delete the loser.
   - Pro: probably what the user meant.
   - Con: a repair that rewrites many value rows on every device at once. A device still offline keeps writing to the loser's rows, so the merge has to run again and again, and a late value can overwrite a newer one on the winner. Types that don't convert need `orphaned` ([PROP-10]). Option ids differ, so options must be matched by label. Much code, much risk, for a rare event.
   - Converges only if every replica sees the same rows when it merges, which sync doesn't promise.
4. **Read-side only**: no writes. The reader treats the lowest id as owning the key and shows the others under a computed name.
   - Pro: no writes at all; converges trivially.
   - Con: the computed name isn't stored, so it can change when another twin arrives, and a view saved with it can later point somewhere else. Commands still address properties by key, so the computed name must be resolved everywhere. It postpones option 2 without removing it.

**Recommendation.** Option 2, plus a read-side guard.
1. **Repair rule (new [DATA-39]).** When several live `property_def` rows share a key, the one with the lowest id keeps it. Each other one, taken in id order, gets the key `<key>_<n>` with the smallest `n ≥ 2` that no live property uses, and its name gets ` (<n>)` added (so pickers, which show names, can tell them apart). The repair writes only `key` and `name`, and only on the losing rows. It never touches values (they reference the id, [DATA-22]) and never rewrites views (views that say `priority` keep meaning the property that still has that key).
2. **Where it runs.** In core's maintenance pass, next to cycle repair, on every replica (the app and the agent). Like cycle repair, it is a system write: not on the undo stack. Ordered by id. Repeat until no key is shared. The same rule covers concurrent renames and merge imports.
3. **Readers tolerate twins before the repair runs** (R-51's "readers tolerate"). `loadProperties` keeps only the lowest id for each key, so `tasks_v` never has two columns with one name and inherited values never mix. A hidden twin reappears under its new key once repaired.
4. **Tell the user**, as Q25 does for cycles: a toast on the device that made the repair, e.g. "Two devices each made a property “priority”. One is now “priority_2”." The agent only logs it.
5. Choosing "lowest id", not "created first": ids are stable and need no clock; creation times come from device clocks and can tie or lie.

**Why.** Option 1 merges two different definitions into one that may be invalid, and it can't survive rename or delete-and-recreate. Option 3 is the friendliest result but the riskiest code: a repair that moves user data on every device at once can't be made safe while some devices are offline. Option 4 leaves an unstable name in place. Option 2 loses nothing, needs two column writes, converges by the same argument as cycle repair, and leaves the judgement (merge, rename, delete) to the user, who now has two working properties to act on. Duplicate keys need two devices offline creating the same key, which is rare; a rare event should get a simple, safe repair.

**What it changes.**
- Spec: new [DATA-39] (the repair rule above, the read-side guard and the toast). [DATA-11] gains "…; when sync or import produces two, [DATA-39] repairs it." [PROP-05] notes that the repair may change a key.
- ADR: part of the "Invariants under sync" ADR that R-51 asks for (with Q25's cycle repair and Q32's orphan repair).
- Findings: R-51 (this is its first deterministic repair), R-06 (the suffixed key must pass the same key validation), R-47 (shares the maintenance pass), R-23 (repairs belong in one maintenance step, not inside refresh).
- Tests:
  - `[DATA-39]` two replicas create `priority` offline, one select and one number, and each sets values; after sync both converge to `priority` (lowest id) and `priority_2`, with every value intact.
  - `[DATA-39]` three replicas sync in a staggered order and still converge to one assignment.
  - `[DATA-39]` a rename to `priority` on A races a create of `priority` on B.
  - `[DATA-39]` a merge import with a duplicate key.
  - `[DATA-39]` before repair, `loadSchema` with twin rows exposes one `priority` column, and with inheritance on its values come only from that property.
  - All on the two-replica Evolu harness (R-40).

---

### Q30. Undo after another device changed the same thing

**What it's about.** Undo keeps a local list of "inverse" writes ([CMD-15]). Under sync, something else may change the same field between your action and your undo. Example: on the Mac you set "Plan trip" due Friday. A minute later Hermes moves it to Monday, and that syncs to the Mac. You press ⌘Z. Should the due date go back to what it was before Friday (wiping Hermes's Monday), or stay Monday?

**Today.**
- The inverse holds the old value of every column the command wrote, captured before the write (`packages/core/src/tx.ts:43-54`, `:56-67`). Undo writes it back without looking at the current value (`packages/core/src/commands/undo.ts:48-55`). Redo writes the forward ops back the same way (`undo.ts:57-63`). Undo and redo bypass `Tx` (`packages/core/src/commands/defaults.ts:608-620`).
- Correction to the review's framing: only the columns the command wrote are restored. If Hermes changed the *title* and you undo a due-date change, Hermes's title survives today. The conflict is only on the same columns.
- **But nearly every command writes `updated_by`**, so undo also restores the old device label (`tx.ts:63`). The footer ([UI-05], `docs/spec/ui.md:35`) then names the wrong device, against [DATA-09] (`docs/spec/data-model.md:49`).
- **Undoing a creation writes only `isDeleted: 1`** (`tx.ts:58`), so the task shows in the Trash (R-52, a present bug).
- **Lifecycle columns can end up inconsistent.** Example: you delete a task; the phone deletes it forever (`purged_at`); you undo. The inverse writes `isDeleted: 0` and leaves `purged_at` set: visible and purged at once (the R-48 state), made by undo.
- [CMD-15]–[CMD-17] (`docs/spec/commands.md:102-104`) say nothing about concurrency.

**Options.**
1. **Undo always wins (today).** Write the old values back regardless.
   - Pro: simple and predictable on one device.
   - Con: silently destroys a newer edit you may never have seen, including the agent's. Can create invalid lifecycle states (above).
   - Converges: undo is an ordinary write with a later timestamp.
2. **Skip what changed since, undo the rest, and say so.** For each row, compare the current values with what the command left. Undo the row only if they still match; otherwise keep it.
   - Pro: never discards someone else's later work. Each skip keeps a row in a state another device chose, so invariants hold.
   - Con: a partial undo, which the toast must explain. Needs the command's "after" values (already in `forward`).
   - Converges: it is an ordinary write of a subset.
3. **All or nothing.** If anything the command wrote changed since, refuse the whole undo.
   - Pro: never partial.
   - Con: one small conflict blocks a large undo. Example: "Complete all" on a branch of 20, and Hermes edits one subtask's status; nothing can be undone.
   - Converges.
4. **Ask** each time there is a conflict.
   - Pro: the user decides.
   - Con: a dialog in the middle of ⌘Z, about changes the user may not remember; heavy for a rare event.

**Recommendation.** Option 2, defined per row and per column group.
1. **What is compared.** For each row the command changed, compare the columns it wrote, minus bookkeeping (`updated_by`; Evolu's own `updatedAt` is never written), with the values the command left (the last forward write of each column). Columns that must move together are compared as a group, even if the command wrote only part of the group:
   - lifecycle: `isDeleted`, `deleted_at`, `purged_at`;
   - completion: `status`, `completed_at`;
   - position: `parent_id`, `order_key`.
   Values are compared as stored. A remote write of the *same* value counts as unchanged.
2. **What undo does.** A row whose compared columns all still match is reverted (its whole inverse for that row). A row where any differs is left as it is. Every reverted task row is stamped with this device's `updated_by` ([DATA-09]), never the old label.
3. **Undoing a creation** removes the task for good: it sets `isDeleted` and `purged_at` (with `deleted_at`, per R-48's full lifecycle set), so it never appears in the Trash or an export ([UI-63]). It is skipped, and the task kept, if since then another device or a repair changed any column the creation wrote, or added a subtask under it.
4. **Redo** follows the same rule in the other direction: it re-applies a row only if the row still holds what the undo left.
5. **What the user sees.** All reverted: the usual behaviour. Some kept: the toast says so, e.g. "Undid “Set due date”, except 1 task changed on another device since." Nothing reverted: "Can’t undo “Set due date”: it was changed on another device since." The undo entry is then dropped, so the next ⌘Z undoes the step before. After a partial undo, the redo entry holds only the rows that were reverted. (Wording to be settled in the ADR.)
6. **Scope of "since".** The check uses what this device has received when you press ⌘Z. A remote edit still in flight is settled by last-writer-wins, as for any two edits. The spec should say so.
7. Writes by repairs (Q25, Q29, Q32) count as changes, so undo never undoes a repair.

**Why.** Undo is meant to take back *your* action, not someone else's. Option 1 makes ⌘Z a way to silently overwrite the agent, which matters more once Hermes edits all day. It can also write lifecycle states that no command would. Option 3 is too blunt for multi-row commands. Option 4 asks a question the user usually can't answer. Option 2 keeps undo exact when nothing changed (the normal case) and safe when something did. Comparing by row and group, not by single column, prevents half-states such as "parent restored, order key from elsewhere" or "visible but purged". Comparing by value works the same on both adapters and needs no timestamps from Evolu.

**What it changes.**
- Spec: extend [CMD-15] with points 1, 2, 6 and 7. Extend [CMD-17] with point 4. New [CMD-46] for point 5's toasts. [UI-63]: "a task whose creation was undone never appears in the Trash." [DATA-09]: undo stamps the undoing device.
- ADR: one ADR "Undo under sync" (amends ADR 013), or a section of R-52's ADR.
- Findings: R-52 (all of it), R-48 (undo must write the full lifecycle set), R-28 (the toast for a partial undo; the undo version still changes).
- Tests:
  - `[CMD-15]` core: undo a creation; the Trash and the export stay empty (fix now; it is a present bug).
  - `[CMD-15]` two replicas: A sets due Friday, B sets Monday, sync, A undoes; due stays Monday and A is told.
  - `[CMD-15]` two replicas: A deletes, B purges, sync, A undoes; the task stays purged (never visible-and-purged).
  - `[CMD-15]` A completes a branch of three, B edits one subtask's status, A undoes; two reopen, one is kept, and the toast says so.
  - `[CMD-17]` redo after a remote change keeps the remote value.
  - `[DATA-09]` after undo, `updated_by` is this device.

---

### Q31. The device label: where it comes from, and must it be unique

**What it's about.** Every write records which device made it (`created_by`, `updated_by`, [DATA-09]). The detail pane's footer shows it ("rescheduled by Hermes 2h ago", [UI-05]), and a filter can use it (`created_by = hermes`, [INV-16]). Today every install writes `mac-studio`. Once the phone and Hermes sync, the label must differ per device. Example: you restore your account on a second Mac. What does it call itself, who chooses, and what if it's also "Mac"?

**Today.**
- Hard-coded: `apps/app/src/App.vue:64` uses `mac-studio` in production; dev builds take `?device=`.
- It feeds every write through `ctx.device` (`packages/core/src/context.ts:27`, `tasks.ts:134`, `:149-150`, `:165`, `views.ts:304`, `:341`) and cycle repair (`cycles.ts:36`).
- The footer maps only `hermes` to "Hermes" and shows any other label raw (`apps/app/src/store.ts:1802`, `:1808`).
- The agent's label is fixed: `hermes` (`docs/spec/sync-security.md:48` [SYNC-13]; `docs/spec/agent-api.md:36` [AGENT-06]). ADR 010 gives Hermes "its own device identity".
- Onboarding ([UI-23], `docs/spec/ui.md:104`) asks for create/restore and the relay URL, not a label.
- The account key is still stored under the pre-rename name `todos:owner` (`apps/app/src/storage.ts:7`).
- **Evolu already gives each install a unique identity.** Every write carries a timestamp with a random per-install `nodeId` (`node_modules/@evolu/common/dist/src/local-first/Timestamp.js:394-396`). So the app's label never has to be an identity.
- Missed by the review: the Mac that exists today never goes through onboarding (it already has an account), so it needs its own path to a label. And `docs/spec/ui.md:85` and Phase 4 in `docs/phases.md` promise a "devices screen" listing "linked devices", which nothing in the data model can supply (new question N1).

**Options.**
1. **Derived from the platform, automatically**: "Mac", "iPhone", "Linux" from the browser's platform string (what `App.vue:19` already reads); `hermes` for the agent.
   - Pro: no question to answer.
   - Con: two Macs are both "Mac". A host name would need a Tauri OS plugin (a new dependency, so an ADR), and the PWA has no host name at all.
2. **Chosen at onboarding, with the platform name filled in**; stored local-only on the device; changeable in Settings.
   - Pro: one Enter for the usual case, and a real name when you have two Macs. Works the same in Tauri and the PWA.
   - Con: one more field in onboarding; a label can still repeat.
3. **A synced device table**: each install gets a random id stored in `created_by`/`updated_by`, and a synced `device` row maps id to label.
   - Pro: renaming a device relabels history everywhere; uniqueness by construction; it would also feed a "linked devices" list.
   - Con: changes what `created_by` holds, which breaks `created_by = hermes` filters and the `mac-studio` rows already stored. Adds a synced table, which is permanent under [DATA-23]. Labels still have to come from somewhere (option 1 or 2).
4. **Uniqueness enforced** (on top of any of these).
   - Con: it can't be enforced offline, a restore of the same Mac should be allowed to reuse "Mac", and nothing in the app needs the label to be unique.

All options converge: the label is just a value written with each change.

**Recommendation.** Option 2, labels not unique, `hermes` reserved.
1. **Onboarding** ([UI-23]) asks "Name this device", filled in from the platform ("Mac", "iPhone", "iPad", "Linux", "Windows", else "This device"). Enter accepts it. This applies to both "create" and "restore".
2. **Stored local-only** through `LocalState` (never synced, [DATA-13]), read in one place in the app and passed to core as `ctx.device`. A restore starts empty, so it asks again.
3. **The label is a name for people, not an identity.** It may repeat. No code may use it to decide anything (undo, repair, ownership). The identity is Evolu's per-install node id. Write this into [DATA-09].
4. **`hermes` is reserved** (any case) for the agent, so nothing else can sign as Hermes.
5. **Written as typed** into `created_by`/`updated_by` (trimmed, non-empty). The footer shows it as stored; only `hermes` is shown as "Hermes", via one display map next to `app-info.ts`.
6. **Changeable later** in Settings → sync and devices. A change affects only later writes; older rows keep the old label, like the name on an old email.
7. **The existing Mac** has no onboarding. If it has data but no label, it adopts `mac-studio`, the label it has written all along, so history and filters stay continuous. The owner can rename it in Settings.
8. Rename the key `todos:owner` to `cinnabar:owner` (with a one-time read of the old key) in the same change, before the first synced write.

**Why.** Option 1 can't tell two Macs apart and would need a new dependency for host names. Option 3 solves renames, which nobody has asked for, at the cost of a permanent table and a change in what an existing column means. The label's only jobs are the footer and an occasional filter, so a typed name is enough. Uniqueness can't be enforced offline, would block the legitimate "restore my Mac as Mac", and protects nothing, because Evolu already identifies devices. Reserving `hermes` is the one uniqueness that matters: it keeps the agent's work recognisable.

**What it changes.**
- Spec: [UI-23] adds the name step. [DATA-09] says where the label comes from (onboarding, local-only), that it is not unique and not an identity, and that `hermes` is reserved. `data-model.md:35`'s examples follow. A UI rule for renaming in Settings.
- ADR: "Device label" (Phase 4 entry), accepted before the first synced write.
- Findings: R-53 (all of it), R-55 (identity: timestamps and labels are display only).
- Tests:
  - `[DATA-09]` two app instances with different labels write different `updated_by`.
  - `[UI-23]` the name field is filled from the platform; Enter accepts it.
  - `[DATA-09]` `hermes` is refused as a typed label.
  - An install with data and no label starts as `mac-studio`.
  - The footer shows the stored label; `hermes` shows as "Hermes".

---

### Q32. A subtask added to a branch that another device deleted (and to one being completed)

**What it's about.** Deleting and "Complete all" act on the subtasks that device can see at that moment. Another device may add a subtask at the same time.
- Deletion example: on the Mac you delete "Plan trip" (it and its 4 subtasks go to the Trash). Meanwhile, offline, the phone adds "Book hotel" under "Plan trip". After sync, "Book hotel" is live, but its parent is in the Trash.
- Completion example: on the Mac you complete "Plan trip" with "Complete all". Meanwhile the phone adds "Book hotel" under it. After sync, "Book hotel" is open under a done parent.

**Today.**
- `deleteTaskTx` deletes the descendants it can see (`packages/core/src/tasks.ts:351-355`). A child that arrives later stays live.
- `tasks_v` makes such a child a root of the tree (`packages/storage/src/tasks-view.ts:84`). It shows as a top-level task with depth 0. It also loses everything it inherited from the deleted branch (inbox, someday, dates). So it isn't in the Inbox and may appear in no view but All tasks: silent.
- The Trash row for "Plan trip" doesn't count it (`listTrash`, `tasks.ts:417-433`). Restoring "Plan trip" does make the tree whole again, since the child still points at it.
- Cycle repair ignores it (`cycles.ts:18` reads live rows only).
- "Complete all" completes the open descendants it can see (`tasks.ts:340-345`, via `openDescendantIds`, `:326`).
- But an open subtask under a done parent is a *legitimate* state: "Only this one" makes it on purpose ([TREE-11], `docs/spec/hierarchy.md:34`; ADR 044).
- [TREE-13] and [TREE-16] (`hierarchy.md:39`, `:41`) are silent on both cases.
- Missed by the review:
  - The same race happens with a *move*: the phone moves an existing task into "Plan trip" while the Mac deletes it.
  - A child can arrive before its parent's row does, so "parent row missing" must not be read as "parent deleted".

**Options (deletion).**
1. **The child joins the deletion.** A live task whose parent is in the Trash is put in the Trash too, with the parent's `deleted_at`.
   - Pro: matches what the deleting device meant: "this branch, gone". It keeps `parent_id`, so restoring "Plan trip" brings back "Book hotel" with it (same `deleted_at`, [TREE-16]). Nothing is lost; the Trash is where you look for deleted things.
   - Con: the phone's user sees their new subtask vanish into the Trash; a toast must say why.
   - Converges: every replica writes the same two values (`isDeleted = 1`, the parent's `deleted_at`).
2. **The child becomes a top-level task in the Inbox** (what [TREE-16] does for a restored task whose parent is gone).
   - Pro: nothing disappears from view.
   - Con: changes `parent_id`, so restoring "Plan trip" no longer brings it back; the branch is split for good. The new `order_key` depends on each device's siblings; it converges by last-writer-wins, but by chance.
3. **The child brings its parent back** (the add wins over the delete).
   - Pro: never hides the new subtask.
   - Con: undoes a deliberate delete on another device, and has to revive the whole chain of ancestors. Surprising.
4. **Leave it as today.**
   - Con: a silent, half-orphaned top-level task that lost its inherited values.

**Options (completion).**
1. **Leave it open.** It is a valid state that the app already shows.
2. **Complete it too, by repair.**
   - Con: a repair can't tell this case from "Only this one", which leaves exactly the same rows.
   - Con: telling them apart needs a new synced column recording the choice. Even then it would complete a task the user has just added.

**Recommendation.** Deletion: option 1. Completion: option 1 (no repair).
1. **New rule [TREE-18] (orphan repair).** A live task whose parent row exists and is in the Trash or deleted forever is moved to the Trash. It gets `isDeleted = 1` and the parent's `deleted_at` (whatever it is, null included). It never gets `purged_at`: a task you never saw deleted is never deleted forever by a repair. If the parent is deleted forever, the child shows in the Trash as a row of its own, and restoring it brings it back top-level in the Inbox, as [TREE-16] already says.
2. **It cascades.** The child's live descendants follow in the same pass, with the same `deleted_at`.
3. **A missing parent row is not deleted.** Leave the child alone until the parent arrives.
4. **Where it runs.** In core's maintenance pass with cycle repair (Q25) and key repair (Q29), on every replica, as a system write (not on the undo stack), ordered by id, until nothing changes. It covers new subtasks and tasks moved into a deleted branch alike.
5. **Tell the user**, as for cycles: "“Book hotel” was added to “Plan trip” on another device after it was deleted. It’s in the Trash with it."
6. **Completion.** Add to [TREE-11]/[TREE-12]: "A subtask added on another device while its parent is being completed stays open. An open subtask under a done task is a normal state (as after Only this one)." No code change.

**Why.** For deletion, option 1 is the only choice that respects both devices: the deleting device's branch stays deleted as a unit, and the adding device's work is kept and recoverable in one step, together with its branch. Option 2 recovers less (the branch is split) and invents a new place for the task. Option 3 overrides a deliberate delete. Copying `deleted_at` makes the existing Trash grouping and Restore work unchanged, which is cheaper and more correct than adding new rules for them. Never purging by repair keeps "deleted forever" a human decision.

For completion, a repair would need to guess intent from data that doesn't record it, and the guess would complete something the user has just created. The resulting state is already valid and visible, so the honest answer is to leave it.

**What it changes.**
- Spec: new [TREE-18] (points 1–5). [TREE-13] gains "…and anything another device adds to the branch meanwhile ([TREE-18])". [DATA-37] gains: "a live task never has a parent in the Trash; [TREE-18] repairs it." [TREE-11]: the sentence in point 6.
- ADR: the "Invariants under sync" ADR (with Q25 and Q29).
- Findings: R-54 (all of it), R-55 (`deleted_at` as branch identity is relied on deliberately; if an explicit deletion-batch id ever replaces it, the repair copies that instead), R-47 and R-23 (one maintenance pass), R-48 (the lifecycle helper treats "parent in the Trash" consistently).
- Tests:
  - `[TREE-18]` two replicas: A deletes a branch, B adds a subtask to it offline; after sync both have the subtask in the Trash with the branch's `deleted_at`, and restoring the branch brings it back.
  - `[TREE-18]` A moves a task into a branch that B deletes.
  - `[TREE-18]` the parent is deleted forever: the child is in the Trash on its own and restores top-level in the Inbox.
  - `[TREE-18]` a child whose parent row hasn't arrived is left alone.
  - `[TREE-18]` a new sub-subtree is moved as one.
  - `[TREE-11]` A completes all, B adds a subtask; after sync it is open under the done parent on both.

---

### Q33. Should the sidebar be the same on every device?

**What it's about.** Which views are in the sidebar (`view.pinned`), their order (`view.order_key`), and the sidebar groups (`sidebar_group`, `view.sidebar_group_id`) all sync today. Example: on the phone (Phase 5) you might want only Today and Inbox, while the Mac shows twelve views. If you unpin "Reading list" on the phone, should it also leave the Mac's sidebar?

**Today.**
- All of it is in synced tables: `data-model.md:71` (`pinned`, `sidebar_group_id`, `order_key` on `view`), `:116-118` (`sidebar_group`), `packages/core/src/export.ts:6` (`SYNCED_TABLES`).
- The sidebar is built from them (`apps/app/src/store.ts:406-409`).
- Views whose group was deleted fall back to "Saved views" (`store.ts:408`), so a racing group delete is already tolerated.
- ⌘1–9 number the pinned views in order (`store.ts:367-369`).
- Sidebar order is also domain behaviour: a new task that leaves the view is labelled with "the first view in sidebar order that it matches" ([UI-42], `docs/spec/ui.md:60`).
- The phone's layout is a separate "view list screen" ([UI-24], `ui.md:105`), Phase 5. Hermes has no sidebar but can create views (`agent-api.md:30`).
- No spec or ADR says per device.

**Options.**
1. **One sidebar everywhere (today).**
   - Pro: one source of truth. ⌘ numbers and [UI-42]'s "→ Upcoming" agree on every desktop. Nothing new to store.
   - Con: the phone shows what the Mac shows, in the same order.
   - Converges, once Q26 (order keys) and Q27 (changed-column writes, so a pin doesn't undo a rename) are built.
2. **Everything per device** (pinned, order and groups in local-only tables).
   - Pro: each device fully its own.
   - Con: a view made on one device appears in no sidebar elsewhere until pinned there. "Pin as view" on the Mac doesn't show on the Linux desktop. The agent's new views go nowhere. [UI-42]'s destination differs by device. Groups lose their meaning as shared structure. The synced columns stay forever anyway ([DATA-23]), now unused.
3. **Shared sidebar, plus a per-device "hide here"** (a local-only list of views this device leaves out).
   - Pro: fixes the phone case without splitting anything else; can be added later, because local tables don't touch the synced schema.
   - Con: two kinds of "unpin" to explain; [UI-42] would still use the shared order.
4. **Two synced sidebars, desktop and phone** (e.g. a `pinned_phone` column).
   - Pro: the phone gets its own list on every phone.
   - Con: a permanent column for a guess about how the phone will be used.

**Recommendation.** Option 1: the sidebar (pinned, order, groups) is the same on every device. Record that the phone's needs are decided in Phase 5, with option 3 as the expected extension if it is needed.

**Why.** Phase 4's devices are the Mac and Hermes; Hermes has no sidebar, so nothing yet needs a per-device sidebar. A shared sidebar keeps the ⌘ numbers, [UI-42]'s destination and "Pin as view" consistent, and needs no new storage. Option 2 breaks several existing behaviours to solve a phone problem that doesn't exist yet. Option 4 commits permanent schema to a guess. Option 3 is cheap and additive later, so waiting costs nothing. Under sync, option 1's correctness comes from decisions already taken (Q26, Q27), plus R-46's change signal covering `sidebar_group`.

**What it changes.**
- Spec: one sentence in `data-model.md` under `view`/`sidebar_group`: "the sidebar (which views are pinned, their order, groups) is the same on every device; theme, expanded rows and the last view stay local ([DATA-13])." [UI-24] gains a Phase 5 note to decide per-device hiding.
- ADR: none needed if the owner accepts "as today"; a short note in the Phase 4 sync ADR is enough.
- Findings: R-50 (a view save must not undo a pin, now Q27), R-49 (view and group order keys, Q26), R-46 (`sidebar_group` must trigger a refresh), R-12 (one sidebar-order function, used by ⌘ numbers and [UI-42]).
- Tests:
  - two replicas: A pins a view while B renames it; both changes survive.
  - a group created on B appears on A without a manual refresh (R-46).
  - two replicas append a view to the same group offline, and the order is stable and the same on both (Q26).

---

### Q34. The agent's `complete_task` and subtasks

**What it's about.** In the app, completing a task with open subtasks asks: Complete all, Only this one, or Cancel ([TREE-11], ADR 044). The agent has no dialog. Example: you tell Hermes "I've booked the flights, mark Plan trip done". "Plan trip" has 4 open subtasks. Should the agent silently complete all 4, only the parent, or be made to choose?

**Today.**
- `agent-api.md:28` lists `complete_task(id)` with no argument for subtasks. [AGENT-04] (`:34`) says writes go through core.
- Core's `completeTaskTx` defaults to completing the whole branch (`packages/core/src/tasks.ts:340-345`). The command asks only when there is a UI (`packages/core/src/commands/defaults.ts:226`). ADR 044's Consequences say "without a UI (core tests, a future agent) it completes the whole branch, as before".
- Missed by the review:
  - **`update_task(id, patch)` is a second way to complete.** `updateTaskTx` accepts `status` (`tasks.ts:157-166`) and completes only that task, never asking. An agent could reach "only this one" without meaning to.
  - The tool table has no reopen tool, so reopening goes through `update_task` too.
- R-20: commands act on the UI selection (`registry.ts:70`), so the agent can't call them as they are.

**Options.**
1. **Always complete the whole branch** (core's current default).
   - Pro: simple; same as the app's default button.
   - Con: the agent completes subtasks it may not know exist. The model often acts on a title alone. There is no undo across devices, and once completed, the subtasks that were already done can't be told from those the agent just completed.
2. **A `subtasks` argument, required only when there are open subtasks.**
   - Without the argument, and with open subtasks, the call fails with a clear message (how many, which ids) and changes nothing. The agent then asks the user or chooses.
   - Pro: the exact equivalent of the app's dialog, for a caller that can read: it asks only when it matters, as ADR 044 decision 3 says.
   - Con: sometimes one extra tool call.
3. **An optional argument, defaulting to "all".**
   - Con: in practice the same as option 1, because the model will usually omit it.
4. **An optional argument, defaulting to "only this one".**
   - Pro: never completes more than named.
   - Con: differs from the app's default. It quietly leaves open subtasks under a done parent, which then turn up in Today with a finished parent.

All options converge; the question is only about intent.

**Recommendation.** Option 2.
1. **The tool.** `complete_task(id, subtasks?: "all" | "only_this")`. If the task has open subtasks and `subtasks` is missing, the tool returns an error and writes nothing, e.g.: "“Plan trip” has 4 open subtasks. Call complete_task again with subtasks: "all" to complete them too, or "only_this" to complete only this task." The error includes their ids. Without open subtasks the argument is ignored. On success it returns the ids it completed (which [AGENT-07] logs).
2. **One way to complete.** `update_task` refuses `status: "done"` and points to `complete_task`. `update_task` with `status: "open"` reopens (reopening never asks, [TREE-11]).
3. **Core, not the tool, holds the rule** (with R-20's id-addressed operations): `completeTasks(ids, { subtasks })` needs `subtasks` whenever open subtasks exist, and otherwise returns a "choice needed" result naming them. The app's command turns that result into the ADR 044 dialog. The agent turns it into the error above. Core no longer completes a branch by default; core tests pass the choice explicitly.
4. **What "all" means under sync:** the open subtasks the agent's replica has at that moment (Q32: a subtask added elsewhere meanwhile stays open).

**Why.** ADR 044's whole point is that completing a parent shouldn't silently decide for its subtasks. An agent acting on a short instruction is exactly the caller most likely to complete more than intended, and its writes can't be undone from the Mac. Option 2 gives the agent the same question the app asks, only when it matters, at the cost of one extra call. Options 1 and 3 hide the decision. Option 4 hides a different one. Making core require the choice puts the rule in one place for the app, the agent and any later client, which is what R-20 asks for. Closing the `update_task` back door keeps one path to completion.

**What it changes.**
- Spec:
  - `agent-api.md`: the table row becomes `complete_task(id, subtasks?)`.
  - New [AGENT-11]: points 1 and 4.
  - New [AGENT-12]: `update_task` refuses `status: "done"` and reopens with `status: "open"`.
  - [TREE-11] gains "the agent chooses through `complete_task`'s `subtasks` argument ([AGENT-11])".
- ADR: amend ADR 044's Consequences ("without a UI it completes the whole branch" is replaced by "core needs the choice"). Fold into R-20's operations-layer ADR, which must exist before `apps/agent`.
- Findings: R-20 (the operation is where the rule lives), R-15/R-16 (no copy of the rule in the store).
- Tests:
  - `[AGENT-11]` core: completing with open subtasks and no choice changes nothing and names the subtasks.
  - `[AGENT-11]` with `"all"` and with `"only_this"` gives the expected states.
  - `[AGENT-11]` a task without open subtasks completes with no argument.
  - `[AGENT-12]` `update_task` with `status: "done"` is refused.
  - `[TREE-11]` the app's dialog still appears (existing E2E), now driven by core's "choice needed" result.

---

### Q35. Retries on CI

**What it's about.** Playwright can re-run a failed test. Locally the project never does, because a retry that passes hides a real race (ADR 042 mechanism C: "no automatic retries hide it"). On CI the config retries once. When CI takes over the full run in Phase 4, the two would disagree.

**Today.**
- `playwright.config.ts:27`: `retries: process.env.CI ? 1 : 0`. The comment at `:24` says "No local retries: they would hide real races". The visual config has no retries (`playwright.visual.config.ts`).
- The run log keeps only the last attempt's status (`scripts/test-impact/runlog.ts:58-68`), so a fail-then-pass would be logged as a pass.
- Flaky detection (`analysis.ts:40-66`) needs a pass and a failure on the *same tree*. Each commit's tree normally runs once in the full tier, so it rarely fires. In practice a flake shows up as a plain FAILED full run. If it hits a test the fast tier didn't choose, it is also reported as an ESCAPE (`analysis.ts:20-25`), which wrongly blames the chooser.
- CI is manual for now (`ci.yml:3-5`). progress.md notes [CMD-27] was flaky once in WebKit, and a CI run takes 11–16 minutes.
- Playwright 1.63 supports `failOnFlakyTests` (and `--fail-on-flaky-tests`). It retries, but still fails the run if a test needed the retry. The report then marks that test "flaky", not "failed".

**Options.**
1. **No retries anywhere.** Pros: simplest; the same on every machine. Cons: a flake and a real failure look the same until someone re-runs by hand. Flakes keep showing up as false ESCAPEs.
2. **Keep one retry on CI only** (today). Cons: CI goes green on a flake, against ADR 042 C. CI and local results then mean different things, which matters once CI is the full run.
3. **One retry everywhere, but a test that needed it fails the run** (`retries: 1`, `failOnFlakyTests: true`), and the run log records it as `flaky`. Pros: never hides anything (the run is still red). It classifies each failure on the first run: failed twice means real, failed then passed means flaky. ADR 042 C's "fails and then passes on the same commit" is detected at once instead of almost never. Flakes stop being misreported as ESCAPEs. One config for CI and both machines. Cons: a real failure costs one extra attempt of that test.
4. **Retry only on CI, with `failOnFlakyTests`.** Cons: the same classification would be missing locally, where the background full run lives until Phase 4.

**Recommendation.** Option 3, the same everywhere.
- `playwright.config.ts`: `retries: 1`, `failOnFlakyTests: true`, with no `CI` condition. Update the comment: a retry here classifies a failure and never turns it green. Apply the same to `playwright.visual.config.ts`.
- `runlog.ts`: `TestResult.status` gains `'flaky'`, used when an earlier attempt failed and the last one passed (Playwright's per-test `status: 'flaky'`).
- `verify-commit.ts` prints `FLAKY:` for those at once, and lists them under "Failed steps" as `e2e (flaky)`, not "verify (see the log)" (`:73`).
- `checkEscapes` ignores flaky results. A flake isn't the chooser's fault; it is reported as FLAKY.
- `flakyTests` counts a `flaky` result directly, as well as the existing same-tree rule.
- `verify:fast` uses the same config, so a flaky chosen test is named as such before the commit too.
- Coverage recording keeps only the passing attempt: `record.ts` already overwrites per test id, so the last attempt wins. With R-38's "map only after a passing run", a flaky run records no map.
- When CI is switched on in Phase 4, it inherits this. Nothing CI-specific remains in the retry settings.

**Why.**
- ADR 042 forbids retries that *hide* flakes, not retries as such.
- With `failOnFlakyTests` a retry only adds information: it turns "something failed, re-run it to see" into "this test is flaky" or "this test fails", on the first run. That is what mechanism C wanted, and today it almost never fires.
- One setting for every environment means a CI result and a local result mean the same thing, which matters once CI takes over the full run.
- Option 1 is honest but loses the classification and keeps blaming the chooser for flakes. Option 2 breaks the rule.

**What it changes.**
- ADR: a new ADR amending ADR 042 mechanism C ("one retry classifies a failure; a test that needed it fails the run and is logged as flaky"). It belongs with ADR 042's "Revisit if" for CI.
- `docs/phases.md:85` (CI) and progress.md's line "no local retries, so real races still show" get updated.
- Findings: R-38 (the map is written only after passing runs; visual failures are named), R-41 (one test-result parser).
- Tests:
  - `runlog.test.ts` (new): a Playwright JSON with a failed-then-passed test gives `flaky`, and the id matches `record.ts`'s (R-41's round trip);
  - `analysis.test.ts`: a flaky result isn't an escape and is listed by `flakyTests`;
  - `verify-commit`: a flaky-only run is FAILED with `e2e (flaky)`.
