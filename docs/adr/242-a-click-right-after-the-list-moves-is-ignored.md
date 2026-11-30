# 242. A click right after the list's rows change is ignored

- Status: **accepted (by owner, 2026-12-01, in conversation)**: "Yes, do so", on the guard, ADR 241's hold removed, and the rows another device's changes move included; then "2" (only moves the person didn't cause) and "Proceed" (input and paint times, so a busy machine judges a click right); decision 1 widened after review (a click made before a move but handled after it), the swipe guarded, decision 5 on what is not guarded
- Date: 2026-12-01
- Supersedes: ADR 241
- Amends: ADR 192 ([CMD-33]'s guard), ADR 036
- Relates to: [CMD-33], [UI-17], [UI-46], [CMD-61]

## Context

A completed task stays 2 seconds, then its row goes and the rows below move up ([CMD-33], ADR 192). The owner (2026-11-30): aiming at a task a few rows down as the 2 seconds ended, the rows moved under the pointer and the click completed the wrong task. The same happens when a countdown ends ([UI-17]), a held series row goes ([CMD-61]), another device's change adds, removes or moves a row, or the day turns. [CMD-33]'s guard ignored only a checkbox click at the same spot as the last one, half a second after a row left: a quick double-click.

ADR 241 held rows while a mouse was over the list; a finger has no "over", so it left the phone as it was, and was reverted. Other apps were checked: Things behaves as Cinnabar did (a moment, then the rows slide; the owner, on his Mac), Todoist removes the row at once, Microsoft To Do moves it to a Completed section; none guards the click.

## Decision

1. **A click that acts on a task, aimed at the open list's rows as they were before a move, is ignored**, anywhere in the list: a checkbox, a click that selects a row, a double-click that opens one, on the phone a tap or a swipe (timed from the finger's touch). "Aimed before" means the click is handled after the move and its input happened before half a second (`CLICK_GUARD_MS`) after the moved rows were painted: one made before the move but handled after it (a busy page) was hit-tested on the moved rows, so it counts too. A deliberate click a moment later works; a click handled before the move lands where it was aimed.
2. **Only a move the person didn't cause opens that window:** a completion's 2 seconds or a countdown ending, a held row going, another device's change, the minute's or the day's turn (a row appears, leaves or changes place). The person's own command moves rows at their own click, so it opens none, and it closes one open: acting, they had seen the rows as they are. Opening another view closes it too (another list).
3. **Judged by when things happened, not when the page got to them:** the click by its input event's time (`timeStamp`), carried through the wait a row's click makes for a possible second one; the window's end by the paint of the moved rows. A busy machine then judges a click as a quiet one does. The same on every device and input. A row's click made just before a move whose selection completes after it (its double-click wait) is ignored too: harmless, the person clicks again.
4. Ignoring, not redirecting: a click is never applied to the task that was under the pointer before the change, which would act on the wrong task when the person had already re-aimed.
5. **Not guarded, and why:** keys (they act on the selection, not on a place); the chevron, the row's menu, the row editor's wait and a drag's start, which change nothing by themselves and show on screen what they act on before anything changes. Known limits: another device's change that arrives while the person's own command runs is drawn as part of it, so it opens no window; and a row whose height changes (another device's longer title, wrapping) moves the rows below with no row appearing, leaving or changing place, so it opens none either. Both are rare; a guard for them would need the rows' drawn sizes, not their order.

## Consequences

- The 2 seconds, the countdown, and the rows' moves stay as they were; only the clicks right after a move change.
- A click on a task within half a second of a move the person didn't cause does nothing; the person clicks again. Their own actions never swallow a click.
- B-234 (rows moved by another device's changes) is done by this ADR.

## As built

2026-12-01: `packages/ui/src/logic/rows-moved.ts` (whether the rows changed); `apps/app/src/state/click-guard.ts` (`clickGuard`, told of each move by `loading.ts`, the window's end set when an unasked job's rows are painted: `unasked`, the window from the move to `CLICK_GUARD_MS` after its paint, `aimedBefore`), with `unasked` around the change tracker's job for changes from elsewhere (`changes.ts`), a row's time ending (`linger.ts`) and the minute's turn; the paint alone from `windowPainted({ picture: false })`; the click's time through `click-intent.ts`, `TaskList.vue`, `TaskRow.vue` and `CommandButton.vue` (`inputAt`) to `controls.ts` and the store's `rowClicked`/`rowOpened`. Tests: `rows-moved.test.ts`, `click-guard.test.ts` (a row's time ending, a task arriving from storage, the person's own command, a click handled late, another view), `click-intent.test.ts` (the time carried through the wait), `controls.test.ts`, `painted.test.ts`, `complete.spec.ts` (clicks aimed at the old rows ignored; one a moment later works). E2E tests that click right after a move they didn't make wait it out (`pastClickGuard`).
