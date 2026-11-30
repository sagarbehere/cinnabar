# 238. A task opened from the palette is shown in a list that holds it

- Status: **accepted (by owner, 2026-11-29, in conversation)**: the approach ("Option 1"), then decisions 4–6 "as recommended"; amended by ADR 239 (reminders and *Open its series* open a task this way too, placed as a jump)
- Date: 2026-11-29
- Relates to: [CMD-31] (the palette's tasks), [UI-48] (a task opened from the palette that the view doesn't show stays open), [CMD-19] (New subtask's entry row below its parent), [VIEW-15] (All tasks), [UI-59] (the quick filter), [UI-84] (the phone's task screen), [DATA-13] (local state)

## Context

Choosing a task in Quick find (the palette, `⌘K`) selects it and opens its details, in whatever view was open ([CMD-31]); when that view doesn't show the task, the pane shows it alone ([UI-48]'s last sentence). The owner (2026-11-29): searching for a task to add a subtask under it, he got its details but no list holding it, and had to work out by hand which view showed it. Acting on a task in place (New subtask below it, indent, drag, its neighbours) needs it in a list; [CMD-19] places a subtask's entry row "directly below the parent", a parent the list doesn't draw.

The options shown to the owner: (1) open the task in a view that shows it; (2) the pane lists the views that hold it, each a link; (3) more actions in the pane (a New subtask button), which fixes the example but still shows the task apart from its siblings. He chose (1); (2) stays a possible later addition, not decided.

## Decision

1. **Choosing a task in the palette shows it in a list.** If the open view's list shows it, the view stays; otherwise **All tasks** opens ([VIEW-15]: every task, completed included, in its tree), so the answer is one predictable view rather than a guess among several that might hold it.
2. **There, the task is selected alone, its details open as now** ([CMD-31]), **its collapsed ancestors expanded and its row scrolled into view.** Expanding is this device's own state ([DATA-13]): the pick writes nothing that syncs (§4 rule 4's spirit: reading never writes).
3. **Everything then works on it in place**, with no special case: New subtask (`⇧N`, the row's menu), indent, drag, Move to…. [UI-48]'s "a task opened from the palette that isn't in the view stays open" no longer arises from the palette and is reworded to the cases that remain (if any; found when building).
4. **"Shows" means the list as drawn**, the quick filter included: a task the open view holds but the quick filter hides opens All tasks, which clears the quick filter as opening any view does ([UI-59]). The alternative, clearing the quick filter and staying, keeps the view but makes the pick undo the person's filter silently.
5. **With All tasks deleted or hidden from the sidebar**: hidden, it still opens (a view not in the sidebar is still a view); deleted, the open view stays and the task opens alone in the pane, as today (as [UI-66]'s *Show tag* falls back to the open view).
6. **On the phone** the task's screen opens over All tasks' list ([UI-84]), so Back lands on the list with the task selected and in view.

## Consequences

- A pick may change the open view, which it didn't before; the view's name in the header and the sidebar's highlight say so.
- Spec: [CMD-31]'s "choosing a task selects it and opens its details" gains decisions 1, 2 and 4–6; [UI-48]'s last sentence follows decision 3. Tests: core or app unit tests for which view a pick opens (shown, hidden by the quick filter, All tasks gone) and the ancestors expanded; one end-to-end test by keyboard (pick a subtask hidden under a collapsed parent from another view, then `⇧N`).

## As built

Decisions 1–6 (2026-11-29): `apps/app/src/state/picked-task.ts` (`openPicked`), the palette's pick in `pickers.ts`; "holds it" is the open view's outline, which the quick filter narrows; All tasks (`builtinViewId(…, 'all')`) opened when it exists, which clears the quick filter; each ancestor expanded through `folding.ts`'s `openParent`; then `openTaskNow`, the selection and its scroll as a click's, the phone's task screen over that list. Reminders and *Open its series* keep `openTask`. [CMD-31] and [UI-48] reworded; tests `picked-task.test.ts` (the view kept, All tasks with the parent expanded, the quick filter, All tasks deleted) and `palette.spec.ts` (a hidden subtask picked from Today, then `⇧N` under it).
