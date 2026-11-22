# Scoped review, 2026-11-22, the second (ADR 170)

Reviewed up to: `b819ba1a`

**The sweep** (`npm run perf:sweep`, ADR 186 decision 4) was run by the author, alone, at b819ba1's code. It **passed**, desktop and phone. The longest tasks were all excused steps that write every task (B-101): on the desktop, *Empty trash* took 836 ms and its undo 620 ms; on the phone, *Empty trash* took 514 ms. No unexcused command went over 500 ms. The first run, at 516614e, failed only its coverage check: none of the sweep's contexts offered ADR 218's group commands. b819ba1 added a context for them (`middleGroupView`, `tests/e2e/support/perf.ts`), and the rerun passed. Nothing in it is a finding.

Range: `b5a61d47..b819ba1a`, docs included. The product commits are:
- **ADR 217, time limits judged by the machine's load:** 07d3ecc, 166f19d.
- **The fixes for the 2026-11-22 report:**
  - R-516: a4f2468, with its review fixes 26ae295, 3f23536 and 5f21a41;
  - R-517 and R-518: 1f15120.
- **ADR 218, arranging the sidebar:**
  - (a) positions and operations: aefe2e9, 0b21198;
  - (b) commands and targets: c1e2e2b, 47812fe;
  - (c) Settings → Views: a4e93b2, 390cdea, 82088c9, 966b90c;
  - (d) the menus: 79e88d1, a036531;
  - (e) drag: eab814b, 516614e.
- **A visual baseline:** aacffaa.
- **The sweep's context for the group commands:** b819ba1.
- **Docs only, read as context:** ADR 218 and ADR 219 (proposed, revised, accepted), B-182 and B-183, the filter-language review, progress.

The concepts reviewed, each searched across the repo:
- **Positions for three tables.** `keysAmong`, `keyAmong`, `rekeyTwins` and `insertionIndex` (`ordering.ts`) serve the tasks (`blockPositionKeys`, `blocksPositionKeys`), the views (`moveView`, `moveViewToGroup`) and the groups (`moveSidebarGroup`). No other caller of `keyBetween` makes a key between neighbours for a view or a group; `nextViewOrder` and `nextSidebarGroupOrder` still only append.
- **A view's group and place.**
  - `sidebar_group_id` is written only by `createView` (and `pinTaskAsView` through it) and `moveViewToGroup`. It is gone from `ViewPatch`, `viewInputOf` and `updateView`, so an old caller doesn't compile.
  - The pair is a `COLUMN_GROUPS` entry (`tx.ts:93`), and `undo-rows.ts` compares it.
  - The section a view is shown in has one owner, `shownGroup`. `groupViews`, `sectionViews`, `viewGroupOf`, `commandGroup`, `viewSections`, the pickers' tick and Settings' group name all go through it. No second copy of "a deleted group reads as Saved views" was found in `apps/` or `packages/ui`.
- **The list a move counts in.** `Arrangement`, `movePlace`, `sidebarOrder` (with the dragged item), `settingsLayout`, `jumpNumber` and `jumpRangeText`. `Target.arranging` is set by every builder of a target: `pinTarget`, `onView`, `viewTarget`, `onGroup`, and the controls' `view` and `group`.
- **The group commands and their names.** `groups.ts`, `CommandArgs`, `group.create`'s move out of `tasks.ts`, `shownOf` beside `offeredOf`, and the menus (`groupMenus`, `viewChanges`). Also the sidebar-group picker (`sidebarGroupPicker`, `inNewGroup`), `editSidebarGroup` and `pickSidebarGroup`'s purpose.
- **Settings → Views.** `view-settings.ts` (the list, the cursor's items, `moveNow`, the group fields) and `ViewSettings.vue`. Also `SidebarGroupPanel.vue` and `VIEW_SETTINGS_KEYS` on the shortcut sheet.
- **The sidebar drag.**
  - In core: `sidebarDrop`.
  - In `packages/ui/src/logic/sidebar-drag.ts`: `sidebarMark`, `pressedItem`, `createSidebarPress` and `sidebarSpotAt`.
  - In the app: `sidebar-drag.ts`, `useSidebarDrag` and the drag layer's Esc.
  - In `Sidebar.vue`: its parts and marks.
  - What it shares with the task drag: `useDragPointer` (the lift's click swallowed), `DragOverlay` and `DRAG_KEYS`.
- **The fixes for the last report:**
  - R-516's `decidingOf`, on all three paths: `writtenChanges`, `decidedDrop` and `previewDecision`;
  - R-517's `wentTo` and `destinationName`;
  - R-518's `isTimed`, now used by `drag.ts` (twice) and `entry-place.ts`, with no other copy left.
- **ADR 217.** `load-limits.ts` (the one place for its settings), `load-judge.ts`, `judged-by-load.ts`, and their use in `playwright.config.ts`, `vitest.config.ts` and `full-run.ts`.

Read first:
- **The backlog:** no entry was closed by the range without its commit.
  - B-156 was closed by 07d3ecc, whose message names it.
  - B-184 was added and closed inside the range (47812fe, a4e93b2).
  - B-182 was closed by 0719cea, after ADR 218 (e).
- **The 2026-11-22 report:** R-516, R-517 and R-518 are fixed as their statuses say; each was checked in the code.
- **The design records:** ADR 218, and ADR 068's link to it. The spec rules [DATA-44], [DATA-66], [DATA-67], [CMD-62], [UI-57], [UI-58], [UI-114] and [UI-115]. Architecture §2 and §4 (rule 6's new pair). Lessons 2, 3 and 7.
- **The derived guards cover the five new operations:** `tests/sync/operations.test.ts` (each is driven in `tests/sync/sidebar.test.ts`) and `tests/integration/decision-operations.test.ts`.
- **Checks:** none run here (read-only).

#### R-519 The sidebar's press that becomes a drag is written a second time beside the task row's, rather than built from its parts
- **Severity:** minor (two copies of one gesture's rules, which have each needed a fix before: R-351, R-357)
- **Evidence:**
  - `createSidebarPress` (`packages/ui/src/logic/sidebar-drag.ts:48-79`, eab814b) holds the press's own pointer (`ownPointer`, `:50`). It adds and removes the window's `pointermove`, `pointerup` and `pointercancel` by hand (`:52-58`, `:75-77`) and ends the press on a lift by its own pointer. It starts the drag once the press has `movedPast` its point (`:59-65`).
  - The task row already has each part:
    - `pressListeners` (`packages/ui/src/logic/row-press.ts:143-160`) listens on the window only for the press's own pointer, with `hold` and `forget`;
    - `pressTracker` (`packages/ui/src/logic/click-intent.ts:53-79`) turns a press into a drag past `DRAG_START_PX`, and ends it if a menu opens meanwhile ([UI-50]).
  - The sidebar's copy checks neither the menu nor the press's kind beyond `byMouse`. It is correct today, because a right-click isn't button 0 and the sidebar never drags under a finger. But a later fix to the press (B-92's class, R-351) has two places to go.
- **Canonical:** one press-to-drag piece in `packages/ui/src/logic`:
  - `pressListeners`, exported (from `row-press.ts`, or moved to `press-kind.ts` beside `ownPointer`);
  - the threshold step of `pressTracker` (press at a point, move past `DRAG_START_PX`, start once).

  `createSidebarPress` is then `down` (what was pressed: `pressedItem`, and whether it drags) over those two.
- **Steps:** export the two pieces, rebuild `createSidebarPress` on them, and keep `sidebar-drag.test.ts`'s cases unchanged. A press by another pointer and a short press that stays a click must still behave as they do now.
- **Spec or ADR:** none.
- **Guard:** a reviewer item. jscpd doesn't see a 30-line idiom written with other names.
- **Status:** done (the commit naming R-519–R-522): `pressListeners` and `dragThreshold` in `press-kind.ts`; the row's press (`pressTracker`, `createRowPress`) and `createSidebarPress` built on them.

#### R-520 Two small pieces of the sidebar drag repeat what already exists: the hint's "Esc cancels", and what a press in the sidebar is on
- **Severity:** minor
- **Evidence:**
  - **The cancel hint.** It is written twice, character for character:
    - `apps/app/src/sidebar-drag.ts:54`: ``d.keyGlyphs() ? [{ text: `${d.keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`) ?? ''} cancels` }] : []``;
    - `apps/app/src/drag.ts:190-192`: the same, with `key` the same `?? ''` wrapper.

    It gates on [UI-86] and formats by [CMD-07]. A change to either rule, or to the words, now has two homes.
  - **What a press is on.** `Sidebar.vue`'s `onContextMenu` (`packages/ui/src/components/Sidebar.vue:128-132`) reads `closest('[data-view-id]')`, then `closest('[data-group-id]')`. That is `pressedItem` (`packages/ui/src/logic/sidebar-drag.ts:32-37`), added in the same unit for the drag. The right-click and the drag answer "a view, else a group's heading" separately.
- **Canonical:**
  - **The hint:** one `cancelHint(keyOf, keyGlyphs)` in `apps/app/src/drag.ts`, beside `dragHint`, used by both drags.
  - **The press:** `pressedItem` for the right-click too. `onContextMenu` emits `context` or `group-context` from its answer.
- **Steps:** both are moves of existing lines. `drag.test.ts`, `sidebar-drag.test.ts` and `menus.test.ts` pass unchanged.
- **Spec or ADR:** none.
- **Guard:** a reviewer item. Neither is long enough for jscpd.
- **Status:** done (the same commit): `cancelHint` in `drag.ts`, both drags' hints; `Sidebar.vue`'s right-click asks `pressedItem`.

#### R-521 Settings → Views decides for itself whether *Move … up* and *down* are offered, and whether a rename changes anything, beside the registry, which decides both for the menus
- **Severity:** minor (they agree today, both ending in `movePlace` and the same trim; they would part with the next condition added to a command's `when`)
- **Evidence:**
  - The commands decide in `when`: `view.moveUp`/`view.moveDown` at `packages/core/src/commands/groups.ts:105`, and `group.moveUp`/`group.moveDown` at `:86`, through `placeOf` (`:35`). `group.rename` drops a name equal to the group's, spaces aside (`:59`).
  - The menus ask the registry. `shownOrDisabled(menuItem, shownOf(ids, [...]))` (`apps/app/src/state/menus.ts:149`, `:201`) works over `d.commandsOn(target)`. a036531 made this "one owner of a view menu's order".
  - Settings → Views asks core's `movePlace` directly:
    - `movesOf` (`apps/app/src/state/view-settings.ts:34-37`) is used for every row and every group (`:57`, `:65`);
    - the buttons' `:disabled` read it (`packages/ui/src/components/ViewSettings.vue:187`, `:195`; `SidebarGroupPanel.vue:70`, `:78`);
    - `moveNow` gates `⌥↑ ⌥↓` on it (`view-settings.ts:133`) before running a command whose `when` gates the same thing again.
  - `SidebarGroupPanel.vue:27` writes `group.rename`'s "the name it has" a second time (`draft.text.value.trim() === props.group.name`).
- **Canonical:**
  - Whether a command is offered on a target is the registry's answer (`commandsOn`, or one command's offered state, on `viewTarget(…, 'settings')` / `onGroup(…, 'settings')`), as the menus use it. The panel's `moves` come from that answer for the selected item. `moveNow` runs the command and lets its `when` decide.
  - The rename's "unchanged" is also one rule. Either `group.rename`'s check moves to a core helper the panel imports (`renameChanges(name, group)`), or the button stays enabled and the command's no-op answers.
- **Steps:**
  - give `ViewsPanelDeps` the registry's offered check (`commandsOn`, as `MenuDeps` has);
  - build `moves` from it;
  - drop `movesOf` and `moveNow`'s `item.moves[dir]` gate;
  - share or drop the panel's trim compare.

  The cases in `settings.test.ts` and `settings-views.spec.ts` stay as they are.
- **Spec or ADR:** none. [UI-58] and [CMD-62] already say "not offered at its ends".
- **Guard:** a `settings.test.ts` case where a command's `when` refuses for a reason other than an end. A stub registry whose `view.moveUp` is never offered must leave Settings' button disabled. It fails while Settings computes the answer itself.
- **Status:** done (the same commit): Settings' moves and ⌥↑ ⌥↓ ask the registry (`commandsOn`, as the menus); `renamesGroup` in core, for `group.rename` and the group panel; the guard, a `settings.test.ts` case on a registry that refuses.

#### R-522 *Pin as view* into a sidebar group doesn't ask `viewGroupProblem`, so a pick made after another device deleted the group pins silently into "Saved views", where the same pick in *Move view to sidebar group…* is refused
- **Severity:** minor (no data is lost: the view reads as [DATA-67] says. But one check of "may this view go in this group" is bypassed by the other writer of a view's group: lesson 7)
- **Evidence:**
  - `moveViewToGroup` (`packages/core/src/operations/views.ts:285-297`) refuses a deleted or unknown group through `viewGroupProblem` (`packages/core/src/sidebar-order.ts:70-77`), as [DATA-66] and ADR 218 decision 11 say.
  - `createView` (`operations/views.ts:99-122`) writes `sidebar_group_id: input.sidebar_group_id ?? null` (`:115`) with no check. `pinTaskAsView` (`:300-317`) passes the picker's `groupId` to it.
  - Both pickers list `d.state.groups` as loaded when the picker opened (`apps/app/src/state/picker-props.ts:198-213`). A group deleted by sync while the picker is open has two outcomes:
    - picked under *Move view to sidebar group…*, the toast says "That sidebar group doesn't exist.";
    - picked under *Pin as view*, a new view is pinned that names the deleted group. It shows under "Saved views" with no word of why, and it moves into the group if that delete is undone.
- **Canonical:** `viewGroupProblem` is the one check for every writer of a view's group. `createView` asks it when given a group, against `loadSidebarGroups`. A built-in view is never made there, so only the group half applies.
- **Steps:**
  - call `viewGroupProblem` in `createView` when `sidebar_group_id` is a string;
  - add an operation test: `pinTaskAsView` into a deleted group is refused with "That sidebar group doesn't exist.", and into `null` it still pins into Saved views.
- **Spec or ADR:** [VIEW-05] or [DATA-66] gains a clause: pinning into a group that is deleted or unknown is refused, as moving into one is.
- **Guard:** that operation test.
- **Status:** done (the same commit): `createView` asks `viewGroupProblem`; [DATA-66]'s clause; `pinTaskAsView` into a deleted group refused, in `sidebar-arrangement.test.ts`.
