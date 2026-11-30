# 239. A task opened from outside the list, and what a notification opens

- Status: **accepted (by owner, 2026-11-30, in conversation)**: the jump's place ("go ahead as you proposed"), then rules 1–3 with *Open its series* included ("yes, go ahead as you suggest")
- Date: 2026-11-30
- Amends: ADR 238 (reminders and *Open its series* join the palette's way of opening a task)
- Relates to: [UI-55] (a chosen row scrolled into view), [CMD-31] (the palette's tasks), [UI-110] (a reminder's click), [UI-103] (*Open its series*), [UI-84] (the phone's task screen)

## Context

Every row the list brings into view moves it the least it can, so a row below the list's edge stops at its bottom edge. For a step (an arrow key, a task just made, the entry row) that is right: the person's place stays. For a task picked in Quick find it is wrong: the owner (2026-11-30) found the task at the list's bottom edge, its subtask and a New subtask's entry row below the edge, and had to scroll before adding a subtask.

The same day, the morning summary: a click opened Today with the first task it named selected, its details open ([UI-110], the owner's choice of 2026-11-13), where he expected Today alone, since the notification is about Today's tasks. A reminder of one task opened Today when Today listed it, else the task's details over the open view, with no list holding it: the gap ADR 238 closed for the palette alone, reminders and *Open its series* left on `openTask`.

## Decision

1. **A step and a jump.** A row chosen by a step (an arrow key, a task just made, the entry row as it moves, undo) is scrolled into view as today, the least that shows it whole. A row chosen from outside the list (a jump: a task picked in Quick find, a reminder of one task, *Open its series*) is placed about a quarter of the way down the list, its parent and neighbours above it and room below for its subtasks and an entry row.
2. **A jump moves only a list that needs it.** A row already drawn whole with its top in the list's top two-thirds stays where it is. A row taller than the list starts at its top. Near the list's start or end the row sits where the scroll stops (the list never scrolls past an end); near the end everything below it is shown anyway. The person scrolling, a finger or a click on the list while it settles stops it, as any reveal stops ([UI-55], R-331). On the phone, the list under the task's screen places it so when it is shown again (Back).
3. **A notification opens what it is about.**
   - About a list of tasks, **the morning summary: Today opens at its top, nothing selected, no details**, however many tasks it names (one included: it is Today's summary still, and the task a click away).
   - About **one task** (a reminder): the task shown in a list that holds it, as Quick find shows one (ADR 238), Today tried first: Today when Today lists it, else the open view when its list as drawn holds it, else All tasks; its collapsed ancestors expanded, selected alone with its details, placed as a jump.
   - About **a view** (Today's notice, ADR 225): as now, Today's editor while Today needs repair, else Today.
   What stays: a task done or deleted since says so; an occurrence completed since says "Already completed · next …"; a dialog or screen in the way closes, the view editor with unsaved changes asks first.
4. ***Open its series*** (on a done occurrence) opens the series' task as Quick find opens a task (ADR 238): in the open view when its list holds it, else All tasks, placed as a jump. Every way of opening a task from outside the list is then one way.

## Consequences

- Spec: [UI-55] gains the step and the jump; [CMD-31]'s pick is placed as a jump; [UI-110]'s click follows decision 3; [UI-103]'s *Open its series* decision 4.
- Code: the list's reveal takes the place (`keep-in-view.ts`: the jump's shift a pure function, tested for each case of decision 2); the store asks for a jump or Today's top by a counter, as identity is (§4 rule 5's spirit); `openPicked` becomes the one way to open a task from outside the list (the palette, reminders, *Open its series*), `openTask` retired; core's `clickOutcome` selects nothing for the summary.
- A summary clicked while Today is open and scrolled moves Today to its top.

## As built

Decisions 1–4 (2026-11-30): `packages/ui/src/logic/keep-in-view.ts` (`jumpKeeps`, `jumpShift`; `keepInView` and the revealer take `step` or `jump`, a jump past its first frame placing its row until the frames end; `listRevealer`'s `toTop`); `TaskList.vue`'s `jump` prop, the store's `state.listJump` asked by `selection.ts`'s `jumpList`; `picked-task.ts`'s `openPicked` the one opener from outside the list (the palette, `reminders.ts`'s click, the registry's `openTask` for *Open its series*), `selection.ts`'s `openTask` retired; core's `clickOutcome` selects nothing for the summary. Tests: `keep-in-view.test.ts` (each case of decision 2, a jump owed while hidden), `picked-task.test.ts` (the jump asked, *Open its series* from the Logbook), `reminders.test.ts` in core and the app (the summary: Today, nothing selected, its top), `large-list.spec.ts` (Quick find near the end of 2,000 tasks, on the desktop and the phone after Back).
