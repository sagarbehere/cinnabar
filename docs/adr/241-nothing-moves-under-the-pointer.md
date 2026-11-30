# 241. Nothing moves under the pointer while it is over the list

- Status: **superseded by ADR 242** (the owner, 2026-12-01): accepted 2026-11-30 and built (791d9b1, 13f0928, cf54402), then reverted: a finger can't hold without a timer, so the phone kept the old behaviour, two behaviours the owner never chose; ADR 242's guard covers every device and every cause.
- Date: 2026-11-30
- Amends: ADR 192 (a completion's stay), ADR 036 (the countdown)
- Relates to: [CMD-33], [UI-17], [CMD-61]

## Context

A task completed out of the view stays 2 seconds, then its row goes and every row below moves up one ([CMD-33], ADR 192). The owner (2026-11-30): aiming at another task's checkbox a few rows down as the 2 seconds ended, the rows moved up under the pointer and the click completed the wrong task; Undo put it right. [CMD-33]'s guard ignores a click at the same spot just after a row leaves (a quick double-click), not a click lower down. A countdown's end ([UI-17]) and a repeating task's held row ([CMD-61]) move rows the same way.

The first proposal held rows while the person was "working in the list" by rest timers (a second without moving the pointer, a couple of seconds after a touch); the owner asked for no fiddly timing, which tends to break.

## Decision

1. **While a mouse or trackpad pointer is over the list, a row whose time is up keeps its place.** Its time still runs (the task is done, the countdown over); only its leaving waits. Every row waiting goes together, in one move, when the hold ends.
2. **Events alone decide the hold, no timer.** A mouse (a trackpad's too) entering or moving over the list holds it. It ends when the pointer leaves the list, the person scrolls it (the wheel, a trackpad's swipe; a scroll the app makes, bringing a row into view, keeps it), a key the list or screen takes is pressed (the person is using the keyboard, not aiming; ⇧, ⌘, ⌥ and Ctrl alone are no such key, being held for a ⇧- or ⌘-click), or the page is hidden. Switching to another app with the pointer resting over the list keeps the hold until the pointer moves off it. A dialog over the list ends it too, the pointer leaving the list for the dialog. Leaving the view ends every stay at once, as before.
3. **A finger never holds**, nor a pen (which long-presses as a finger does, D96): wherever the main pointer is a finger ([UI-96]: the phone, an iPad) nothing holds, whatever an event calls itself, since iOS's WebKit sends a mouse's move at a tapped point while a finger is down (R-351). A finger has no "over", and nothing but a timer would say it is done; "until the next scroll" was weighed and dropped, since a short list that can't scroll would keep done rows until the view changed. The phone keeps today's behaviour and [CMD-33]'s guard.
4. **What the person does goes at once:** a task created, moved, dragged or deleted is drawn where it goes; only rows leaving on a timer wait. Rows that arrive, change or leave by another device's changes, or when the day turns (the list drawn again for the new day), are a second unit (B-234: the refresh path), on the same principle.

## Consequences

- A done row stays visible while the pointer rests over the list, checked, in place; it goes when the pointer moves off the list, a key is pressed or the person scrolls. Checking several tasks in a row moves the list once, at the end.
- End-to-end tests that click in the list move the pointer off it (`pointerAway`) before waiting for a row to leave, as a person does.

## As built

2026-11-30: `packages/ui/src/logic/list-hold.ts` (`holdAfter`, the list's events' rule, and `useListHold`, its listeners), `TaskList.vue`'s `hold` event, the store's `state.listHold` (`holdList`), let go also by a key the screen takes (`App.vue`'s `screenKey`, beside [UI-31]'s cursor) and the page hidden (`createPageLife`'s `onHidden`), their owners; `linger.ts`'s `lingerTimers` keeps a countdown ended while held waiting, and `release` sends every one waiting at once, the list drawn again once. Tests: `list-hold.test.ts` (each event), `linger.test.ts` (waiting, release together, undo and editing while waiting, leaving the view), `complete.spec.ts` (the owner's case: a click two rows down lands on its task; the pointer leaving closes the rows up).
