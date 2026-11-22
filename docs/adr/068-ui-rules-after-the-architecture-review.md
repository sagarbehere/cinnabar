# 068. UI rules settled after the architecture review: field names, panes, ⌘ numbers, the new-task preview, list selection

- Status: accepted (by owner: decisions 1–7 on 2026-10-01, in conversation, as Q8, Q10, Q12, Q15, Q16, N4 and N8 of `docs/reviews/2026-10-01-decisions.md`; decision 8, the three names of every built-in field and where each is shown, on 2026-10-11, in conversation, as proposed; two readings of decisions 6–7 on 2026-10-13, in conversation, see "Clarified when built"); amended by ADR 102; amended by ADR 218 (sidebar groups as items in Settings → Views)
- Date: 2026-10-11
- Amends: [UI-58] (the panel's ⌘ number, N8), [UI-65] (selection after removal, Q16), [DROP-08] (the preview lists only what a new task gets, Q10)

Q9 (toasts) is already built (ADR 060), so it isn't repeated here.

## Context

The architecture review found field names written about ten ways ("Do date", "do date", "Do"; "Due date", "Due"), a sidebar order and a ⌘ number order that disagree, the view editor's preview listing rules a new task wouldn't get, and each list choosing its own next selection. The owner decided each point on 2026-10-01 (decisions file). This ADR records them before the findings that build them: R-01b (names), R-12 (sidebar order), R-15 (the new-task plan), R-27 (`ListCursor`), R-34 (panes).

## Decision

1. **⌘1–9 follow the sidebar's visual order** ([CMD-45], Q8): pinned built-in views, then each sidebar group in order with its views in order, then "Saved views". Views not in the sidebar have no number; only the first nine get one. One core function, `sidebarOrder(views, groups)`, feeds the sidebar, ⌘N, tooltips, the palette, [UI-42] destinations and Settings → Views.
2. **Settings → Views shows both a group and a ⌘ number when a view has both** ([UI-58], N8): "in the 'Home' group · ⌘8", "in Saved views · ⌘8"; past the ninth, only the group; a built-in keeps "⌘3".
3. **The view editor lists only what a new task really gets** ([DROP-08], Q10); when the rules can't make a new task match, no inferred rules. One core `newTaskPlan(schema, view, row)` for `createTaskInViewTx`, `isDropTarget` and the editor.
4. **Pane labels** (Q12): a pane row shows the field's `shortLabel` ("Due"); its tooltip is "`label` (key)" ("Due date (⇧D)"); an empty value reads "Add " + `label` in lower case ("Add do date", "Add due date", "Add deadline", "Add tags"). Both panes render dates the same way ("Today" with the star), through one shared date row (R-34).
5. **One `Pane.vue`** (Q12): an `<aside aria-label=…>` (`complementary`) owning the 408 px width ([UI-05]), used by the detail, bulk and help panes; the task panes are both named "Task details".
6. **↑↓ in Settings → Properties** (Q15) move through your own properties (built-ins skipped), through `ListCursor` and the `selection.up`/`selection.down` commands, as in the list and the Trash; Views and Tags move onto the same mechanism.
7. **Selection after removal** ([UI-74], Q16): the next item, or the previous if it was last; nothing if empty. Opening a list selects its first item; a rename that keeps the item keeps it selected ([UI-65]). One `ListCursor` in `packages/ui/src/logic`. **N4:** the detail pane shows every property value alike; the accent pill for Priority goes (a Deviations entry in `docs/spec/ui.md`).
8. **Proposed: every built-in field has three names in the catalogue** (`packages/filter/src/fields.ts`), and each place shows one of them:

   | Field | `label` | `shortLabel` | `word` |
   |---|---|---|---|
   | `title` | Title | Title | title |
   | `notes` | Notes | Notes | notes |
   | `status` | Status | Status | status |
   | `completed_at` | Completed | Completed | completed |
   | `do_date` | Do date | Do date | do |
   | `do_time` | Do time | Time | time |
   | `due_date` | Due date | Due | due |
   | `deadline` | Deadline | Deadline | deadline |
   | `tags` | Tags | Tags | tags |
   | `inbox` | Inbox | Inbox | inbox |
   | `someday` | Someday | Someday | someday |
   | `parent_id` | Parent | Parent | parent |
   | `created_at` | Created | Created | created |
   | `updated_at` | Updated | Updated | updated |
   | `created_by` | Created by | Created by | created by |
   | `updated_by` | Updated by | Updated by | updated by |
   | `depth` | Depth | Depth | depth |
   | `child_count` | Subtasks | Subtasks | subtasks |
   | `open_child_count` | Open subtasks | Open subtasks | open subtasks |

   - `label`: the view editor's field lists (filter, sort, group, rules), Settings → Properties, picker titles, tooltips, "Add …" (lower case), the filter pill's grouping ("by due date": today it shows the column name, "by due_date").
   - `shortLabel`: pane rows only (decision 4).
   - `word`: running text that the spec already words this way: the drop toast ("do → Mon 28 Sep", [DROP-09]) and the quick-entry summary, capitalised ("Do Mon 28 Sep · Due Fri 2 Oct", [UI-68]). No spec'd text changes.
   - Custom properties use their name for all three ([UI-21]; today the rule editor shows the key). One exception for now: the drop toast keeps a property's key ("priority → P1"), as today, because the toast's wording has no schema to look names up in; giving it one is R-13's (wording in core).

   **What changes on screen:** the detail pane's empty do date reads "Add do date" (was "Add date"); the bulk pane's due tooltip "Due date (⇧D)" (was "Due (⇧D)") and its empty due "Add due date" (was "Add due"); the filter pill's grouping by due date or deadline reads "by due date" / "by deadline" (was the column name); the view editor's lists show "Inbox", "Someday" (was "inbox", "someday") and a property's name (was its key, in the rule editor). Nothing else.

### What makes each rule true

- Decision 8 (R-01b): the catalogue's three names (`packages/filter/src/fields.ts`), with a test that every built-in field has them and that a property reads by its name (`fields.test.ts`); a property becomes a field only through `propertyField` (`findField`, the editor, the generators); every place listed reads them: `builtinName`, `paneText`/`builtinPropertyRows` (`packages/ui/src/logic/fields.test.ts`), the editor's lists (`editor.test.ts`, [UI-21]), the pill (`format.test.ts`); the panes' wiring in `tests/e2e/bulk.spec.ts`. The signature `builtin-field-list` (`scripts/arch/signatures.ts`, tested in `arch.test.ts`) refuses literal lists, unions and label maps of the dates and flags outside the catalogue, at zero when added (two reasoned exceptions: Help's example codes). No E2E test quoted a changed text, and the re-recorded pane snapshots came out identical (no story shows an empty do date or the bulk due tooltip). (`fieldsFor(schema)`, which the decisions file names, isn't needed: `findField` with `propertyField` already gives a property's names.)
- Decision 3 (Q10, R-15 unit 2): `newTaskPlan` in `packages/core/src/drop-rules.ts` is the one plan for a new task; `createTaskInViewTx` and `isDropTarget` (`packages/core/src/views.ts`) call it, and the editor's list comes from `newTaskRules`, built on it, so the store has no plan of its own (`ruleCheck` in `apps/app/src/store.ts` only words the changes). Tests: [DROP-08] in `packages/core/src/drop-rules.test.ts` (the Q10 example lists nothing inferred and creating a task gets nothing; for every built-in view the list is what creating a task gets, less the view's own rules).
- Decisions 1 and 2 (R-12): `sidebarOrder(views, groups)` (the pinned views) and `viewSections` (any views, for Settings → Views) in `packages/core/src/sidebar-order.ts` lay views out once; `jumpNumber` gives the ⌘ number from that layout, and `viewPlaceText` words where a view sits ([UI-58]). The store reads them for the sidebar, `jumpToPinnedView`, every tooltip and the palette (`jumpKey`), [UI-42]'s destinations (`placesOf`) and Settings → Views (`settingsViews`), with no ordering of its own. Tests: `packages/core/src/sidebar-order.test.ts` ([CMD-45]: a later view in an earlier group gets the lower number, Saved views last, an unpinned view skipped, a tenth without; [UI-58]'s wording), `tests/e2e/sidebar-order.spec.ts` (⌘8 and ⌘9, and their tooltips), `tests/e2e/settings-views.spec.ts` ("in the “Admin” group · ⌘8").
- Decisions 6–7 (R-27): `packages/ui/src/logic/list-cursor.ts` is the one cursor: `moveCursor` (↑ ↓, clamped; from nothing the first or last), `successor`/`reconcile` (the next, else the previous, else nothing), `reconcileOrFirst` and `listCursor` (a Settings list: opens on its first), `extendRange` (⇧↑ ⇧↓) and `followRows` (the task list's reconcile, [UI-48]). The task list (`moveSelection`, `selectNow`, `followList`), the Trash (`moveInTrash`, `loadTrash`) and the three Settings lists (`viewCursor` in the store, `tag-list.ts`, `property-settings.ts`) call it and keep no selection rule of their own; Views and Tags no longer fall back in the component, so the store's `selectedViewId` is the one shown. `SettingsList.vue` is the one Settings list: its ↑ ↓ (while it has focus) run `selection.up`/`selection.down`, which the store sends to the open list (`settingsCursors`), and focus follows the item marked `aria-current`. `closeInnermost` (`apps/app/src/escape.ts`) clears the anchor with the selection. N4: `PropertyEditor.vue` has no `primary` class. Tests: `packages/ui/src/logic/list-cursor.test.ts` (clamping, from nothing, a stale id, extending, removal in the middle, at the end, of the last item, of several at once, a Settings list's cursor), `apps/app/src/escape.test.ts` (the anchor), the screens' specs since R-192 (`settings.spec.ts`, `settings-views.spec.ts`, `tags.spec.ts`: Settings → Properties, Views and Tags by keyboard and after a delete; Esc then ⇧↓), `tests/e2e/trash.spec.ts`.
- Decisions 4–5 are built by their findings (R-34, R-31), each naming its tests then.

### Clarified when built (by owner, 2026-10-13, in conversation)

- **Opening a list** (decision 7) keeps each list as it was: a Settings list opens on its first item (or the one still selected there); the task list and the Trash open with nothing selected, and the first ↓ selects the first row ([UI-74]).
- **↑ ↓ in Settings** (decision 6) run `selection.up`/`selection.down` while the list has focus, as the component handlers did. `J`/`K` and keys anywhere on a Settings screen wait for R-25's keyboard scopes: today App.vue sends no registry key to Settings, and which ones should go there is that ADR's question.

## Where this lives

- Since R-56 (2026-10-17): a view's rule changes are carried out once, by `afterRules` (`packages/core/src/rule-changes.ts`), for a task created in a view and for a drop or "Move to…" (`createTaskInViewTx`, `applyChangesTx` in `views.ts`, which writes the difference from the task's own values); filter's `applyChanges` stays the prediction, held to it by a property test (`rule-changes.test.ts`).

The "Built-in fields" row of `docs/architecture.md` §1 (names in the catalogue); "Sidebar order and ⌘ numbers" (`sidebarOrder`); "View membership … what a new task gets" (`newTaskPlan`); "List selection" (`ListCursor`); "Side panes" (`Pane.vue`). Spec: [CMD-45], [UI-58], [UI-74], [DROP-08], [UI-05], a Deviations entry (N4). Decision 8 changes no spec text: [UI-05] and [UI-51] already name the rows "Do date", "Due", "Deadline".

**Decisions 4–5 built (2026-10-14, R-34):** `packages/ui/src/components/DateFieldRow.vue` draws a date field's row in both task panes (the short name, "Today" with the star, a deadline in red, "Mixed", "Add …", where an inherited value comes from); `packages/ui/src/components/Pane.vue` is the `complementary` frame, 408px, of the detail, bulk and help panes; the end-to-end tests find a task pane one way (`taskPane`, by that landmark). Tests: the panes' stories (`DetailPane.story.vue`, `BulkPane.story.vue`, the same dates) and every pane test through `taskPane`.

## Sync impact

None: names and screen state, nothing written.

## Consequences

- One place to name a field; ADR 035's new time and zone columns get their names there.
- The few wording changes above are visible; the pane snapshots change.

## Revisit if

The owner wants pane rows to use the full names, or the toast and summary words to match the labels.
