# The owner's iPhone check, 2026-10-31

The installed app (Home Screen), build 29455b7, with about 10,000 tasks (the large example export). Passed: the lifecycle ([UI-90]: the sheet's title back after a swipe-close; a title edit saved on switching away), the keyboard on the fields tried, a long-press on the row pressed, *Join*'s scanner, a Safari tab's separate data. Found, in the owner's words where quoted; each is to be reproduced, fixed by its class, and closed here with its commit (`- **Status:**`).

## Speed at 10,000 tasks (the speed bar: seconds are egregious)

- **P1. Adding a task in All tasks takes about 8 s:** "4 seconds for the toasts to appear and then a Working toast… almost 8 seconds for everything to go back to the tasks list." Measure on the real stack (WebKit, 10,000 tasks); the command, the refresh, the counts. - **Status:** fixed on the Mac (to confirm on the iPhone) in 1e1c22c: each change to the list scanned the list once for every row (`entry.ts`'s `rowOf`), 10,000 × 10,000; on the Mac, WebKit, 5–8 s before, 0.4–0.9 s after (the sheet closed), 456 ms by `perf:browser`'s new budget (900 ms). The same class in `followRows` (all selected, rows leaving). Found on the way: N in a long view drew the entry row without the focus (its row drawn a frame after the scroll)
- **P2. Switching views by Back:** from Someday, Back shows Upcoming highlighted on the views screen "for a second", then the highlight jumps to Someday; the delay seems to grow with the tasks in the view left. Likely the views screen drawn before the open view's state settles. - **Status:** open. Cause (2026-10-31): iOS's back-swipe picture of the views screen, taken as the history entry is added in the tick the view opens, before the new highlight is drawn): a first fix is on the local branch `p2-wip` (be70f0d: the view pressed marked from `pointerdown`), not pushed; its review found it partial: (F1) Enter/Space on a link, ⌘1–9 and the palette's view pick aren't covered: fix it in the owner (`openView` or the history's), e.g. mark the view, let a frame draw, then show its list; (F2) the same on a task's screen (`openTaskNow` selects and opens in one job; the swipe back shows the task opened before marked); (F3) the mark sticks after the editor's *Stay*, a mouse released on another link, a finger moved off without a scroll: tie it to the open request; (F6) ask whether P2 was the edge swipe.
- **P3. The views screen (from All tasks) goes blank white for a few seconds** before its contents appear. - **Status:** open
- **P4. A view's link on the views screen sometimes does nothing for a few seconds, then the view opens; a view's list takes "a noticeable second or so".** - **Status:** open
- **P5. A tap on a task sometimes does nothing** (slow); a second tap then opened a date picker instead of the task's screen: likely the second tap landing on a control drawn after the first tap's screen appeared (a stale tap reaching a new screen). - **Status:** open

## Layout on the phone

- **L1. The top bar ("‹ Views", "⋯") is half under the status bar in the installed app only** (not in a Safari tab): its top half looks blurred, as under a translucent bar. The standalone page's safe area (`env(safe-area-inset-top)`, `apple-mobile-web-app-status-bar-style`): [UI-88]'s safe areas. Taps on it may miss. - **Status:** fixed in 54b0de7 (D86: a solid status bar, the page below it); to confirm on the iPhone after removing the installed app and adding it again (iOS reads the style when the app is added)
- **L2. A task's screen's "‹" is "comically small"**: under a finger's 44px ([UI-32]); the owner swipes instead. Must be fixed. - **Status:** fixed in 54b0de7 (a drawn chevron at a heading's height, `BarBack`)
- **L3. The views screen's bottom row (Help ?, Trash, Settings) is cramped:** easy to press the wrong one ([UI-32]: press areas apart). - **Status:** open. Measured (2026-10-31), one class with B-78: the views screen is the sidebar unsized for a finger: its links 32px, quick find 34px, New view 23px, the footer's icons 21px and 6px apart; Help's × and tabs 30–32px; no phone test judges the views screen, Help, the Trash or the editor: one over every `Screen`, and `smallTargets` in `ipad.spec.ts`

## Input

- **I1. Quick find opens the palette without the focus in its field**, so no keyboard; a second tap focuses it. The second time it opens focused. Also "new task" appears selected. - **Status:** fixed in the commit that names I1, to confirm on the iPhone: the palette was drawn only after its tasks were read, a round trip to the storage worker, so its field took the focus outside the tap, when iOS no longer raises the keyboard; a picker is now drawn first and its lists load after (a return pressed meanwhile waits for them). "New task" highlighted is the item the keyboard's return picks, kept (D87)
- **I2. With the keyboard up, the palette's field can scroll off the top**, so what is typed can't be seen until the list is scrolled back ([UI-88]: a sheet keeps its field in sight). - **Status:** fixed in the commit that names I2, to confirm on the iPhone: iOS scrolls the visual viewport down to the field as the keyboard comes up, and a sheet's height left that scroll out, so a tall sheet's top (its field) was above what is shown; `--shown-top` (`keyboard.ts`) now bounds it

## Timing

- **T1. Toasts stay a couple of seconds too long on the phone**, where a toast is large ("in your face"); the desktop's duration suits a small toast. A phone's shorter duration is a spec change ([UI-72]): ask the owner the length, or propose one. - **Status:** decided by the owner (2026-10-31): 3 s on the phone, and 3 s after a hold ends ([UI-72], ADR 060's amendment); built in the commit that names T1

## Compared with few tasks (the owner, a Safari tab with a handful of tasks)

- Adding a task, the views screen and switching views are "much, much snappier": P1, P3, P4 and P5 are the 10,000 tasks' cost.
- **P2 still happens with few tasks** after switching views a while: the views screen highlights the view before last, then jumps. So P2 is a state-order bug (what the views screen highlights, read before the open view settles), not only speed.

## Not yet checked

- The iPad (OQ-27).
