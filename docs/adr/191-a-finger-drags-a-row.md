# 191. A finger drags a row: hold to lift, move to drag, lift without moving for the menu

- Status: accepted (by owner, 2026-11-03, in conversation: decisions 1–3 and 6, B-114; decisions 4 and 5 by owner's delegation, 2026-10-20, D103). Amends Q93's answer, ADR 173 and [UI-26]: a finger now drags.
- Date: 2026-11-03

## Context

Since the Phase 5 spec pass (Q93, ADR 173), a finger never drags: a finger's press on a row scrolls the list, a long-press opens the row's menu, and every result of a drag is an item of that menu (*Move to…*, *Indent*, *Outdent*, *Move up*, *Move down*). The owner reorders and indents a lot, and on the phone the menu takes several taps where a mouse takes one drag (2026-11-03). iOS gives a web page no drag gesture of its own: the page sees a press, its moves and its lift, and decides what they mean; a press that moves is taken by iOS as a scroll unless the page claims it. Native apps (Reminders, Things) lift a row under a held finger and drag it with the same finger. The first idea (the menu opening at the hold, closing when the finger moves) would show a menu and take it away again; the owner asked for the menu only when no drag follows.

## Decision

1. **Hold to lift.** On the phone and wherever the main pointer is a finger ([UI-32]: an iPad held in the hand), a finger held still on a row for `LONG_PRESS_MS` lifts the row: it is drawn raised (a shadow, a token), so the person sees it can be dragged. Safari gives a web app no haptic, so the cue is only seen.
2. **Move to drag.** Once lifted, the finger moving past `DRAG_START_PX` drags the row, as the mouse's drag does ([UI-18], [UI-19]): up and down place it among the rows, across indents or outdents it, with the same drop indicator, the same rules (a drop on a task re-nests under it, a drop on a view in the sidebar isn't offered on the phone, whose sidebar is a screen of its own) and one undo step. The list scrolls by itself while the finger is held near its top or bottom edge, so a row reaches anywhere in a long list.
3. **Lift without moving for the menu.** A lifted row let go without moving opens the row's menu ([UI-50]), at the lift: the menu never shows and then goes. The hold before the lift is the only timing.
4. **What came first wins.** Before the lift, a press that moves is what it is today: across, a swipe ([UI-26]); down or up, a scroll. Once the row is lifted, the press is the page's: iOS's scroll doesn't take it (the lifted press's `touchmove` is prevented, which `touch-action` set after the press began can't do), until it lifts or is cancelled.
5. **The selection mode.** In the selection mode ([UI-85]) a lifted row drags what the mouse would: the selected tasks when the row is one of them, else that row alone ([UI-18]); a lift without a move toggles the row as a tap does, and opens no menu (the mode's bar holds the actions).
6. **The menu keeps its moves.** *Move to…*, *Indent*, *Outdent*, *Move up* and *Move down* stay in the row's menu: a touch path for anyone who finds dragging fiddly, and for screen readers.

## Consequences

- [UI-26] and [UI-50] change: "there is no drag by a finger" and "moving the same finger afterwards drags nothing" go; the long-press menu opens on the lift. The phone's e2e tests that hold and then move (`pressAndMove`, `tests/e2e/support/touch.ts`) are rewritten for the drag.
- The long-press owner (`long-press.ts`) gains a stage: lifted, then dragging or let go; the drag's pointer (`drag-pointer.ts`) and the store's `startDrag`, `dragOver`, `endDrag` are reused, not copied (lesson 3). Auto-scroll is new for the mouse's drag too (it has none today), one owner for both.
- Playwright's WebKit only approximates iOS's touch (B-107 showed a tap delivered differently), so the owner checks it on the iPhone: a hold lifts, a move drags with the list scrolling at the edges, a lift opens the menu, a swipe and a scroll as before.
- Revisit if the owner's use shows the lift arriving too early while scrolling slowly (then a longer hold), or a grip handle (≡, dragging at once) wanted instead.

## Where this lives

- Spec: [UI-18] (the drag, by a finger too; the scroll at the edges), [UI-19] (no view on the phone), [UI-26], [UI-50], [UI-85], [UI-32].
- `packages/ui/src/logic/long-press.ts`: `holdToLift` (the hold, the one timing) and `longPressAsRightClick`'s `holdsOwn` (the menu's long-press leaves a lifting row alone). `row-press.ts`: a finger's press on a row (lifted, then a drag through the click intent's tracker, or let go: the menu, or a tap in the selection mode); `touchMove` keeps a lifted press's moves from the scroll; `held` and `withKept` keep the held row drawn by the virtual list (WebKit sends a touch's later events nowhere once its element goes). `edge-scroll.ts` (the scroll at the edges, on injected frames), driven by `drag-pointer.ts`; `TaskList.vue` (the raised row, `box`, `scrollBy`); `apps/app/src/drag.ts` (the phone's hint).
- Tests: `long-press.test.ts`, `row-press.test.ts`, `edge-scroll.test.ts`, `drag-pointer.test.ts`, `apps/app/src/drag.test.ts`; end to end `tests/e2e/phone-drag.spec.ts`, `drag.spec.ts` (the scroll), and the lift's menu in `phone-menus.spec.ts`.

## Sync impact

None: a drop runs the moves the mouse's drop runs (`moveTasks`, its block form, B-103).
