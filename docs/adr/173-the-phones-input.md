# 173. The phone's input: a tap opens, a long-press is the menu, swipes, a selection mode, and a touch path for every command

- Status: accepted (by owner, 2026-10-22, in conversation: Q93, Q94, Q95, Q102, Q104, Q105, Q106 and Q108 of `docs/reviews/2026-10-22-phase-5-decisions.md`, each as recommended); the details below the choices (a swipe's distance, the input mode's rule, the selection bar's items) accepted (by owner's delegation, 2026-10-20), D38; amended by ADR 191 (a finger drags a row: decision 2)
- Date: 2026-10-22

## Context

The desktop's input is a mouse and keys: a click selects, a second click on the title edits in the row ([UI-69]), a drag re-nests ([UI-18]), a right-click opens the row's menu ([UI-50]), and every hint is a key ([UI-61]). On the phone there is no hover, no right-click, no keys, and a press is also how the list scrolls (R-205). [UI-26] said a long-press starts a drag; R-206 showed a long-press is also iOS's way to a menu, and the owner fixed it as the menu (Q93). The owner accepted every input recommendation of the Phase 5 decisions.

## Decision

1. **A tap on a row opens the task's screen** ([UI-84]); the checkbox completes; nothing is edited in the row on the phone (Q106). A tap doesn't select: selecting is the selection mode's.
2. **A long-press opens the row's menu**, for the row pressed (R-206), and is never a drag: there is no drag on the phone in v1 (Q93). *Amended by ADR 191: a finger's hold lifts the row, a move then drags it, and a lift without moving opens the menu.* Every result a drag gives on the desktop is a command in that menu: *Move to…*, already in it, re-nests under a task or applies a view's rules as a drop on it does ([CMD-11], `moveToView`: Q103 is met by it, D39); on the phone the menu also has *Indent* and *Outdent*, and *Move up* and *Move down* in a manual sort ([CMD-09]).
3. **Swipes** (Q102): a swipe right across at least a third of the row's width does what the row's checkbox does (completes an open task, reopens a done one), with the toast's Undo; a swipe left as far opens *Move to…* for that task. A shorter swipe springs back and does nothing, and so does any swipe in the selection mode. A swipe is never the only path: the checkbox and the menu do both.
4. **Several tasks: a selection mode** (Q94). *Select* in the view's "⋯" menu (and the palette) enters it; a tap then adds or removes a task; a bar at the bottom offers *Complete*, *Move to…*, *Delete* and *More* (the pane for several, [UI-51]); *Done* or Back leaves it, and the selection goes. [UI-48] and [UI-74] are unchanged (`list-cursor.ts`).
5. **Undo and Redo** are in the view's "⋯" menu on the phone (Q104), over the same stack ([CMD-15]); the toast is unchanged, but "while the pointer is over it" reads "while it is touched".
6. **Creating** (Q105): the floating + opens a sheet with the entry row's quick entry ([UI-25]); *Add* creates and closes, *Add another* creates and keeps it open (the desktop's ⇧⏎); the task goes where [CMD-29] says. *New subtask* in the row's menu and the task's screen opens the same sheet under that task.
7. **No key glyphs on touch** (Q108): an input mode beside the platform (`packages/ui/src/logic/key-hints.ts`), set by the last input: a touch or pen press sets touch, a key press sets keys, so an iPad with a keyboard shows them again; a mouse press changes nothing. Before any input it is keys where the main pointer is fine (`pointer: fine`), else touch, so a phone opens without glyphs. A meaning shown only in a `title=` (why a chip is muted, why a view needs repair, why the quick filter's text isn't a filter) is also shown as text where touch can reach it (R-209).
8. **Every command has a touch path on the phone** (Q95): a control, a menu item or the palette, and CLAUDE.md's fixed point "every user action has a command and a keyboard path" says so. A registry test puts every command in one of three groups and fails on one in none: in the palette (read from the registry); run by a phone control or menu (a list naming the component, which the phone's smoke tests press); or not on the phone, with its reason (the `keyOnly` ones: the cursor's moves, extending a selection, `Mod+1`–`9`; the drag's own, whose results are menu commands there; one no control runs on any device yet). A command Esc runs is reached on the phone by Back, which closes in Esc's order. The registry can't see a component, so the test checks the lists, not the controls: **a phone screen isn't done until its `@phone` test presses each control the list names for it** (a reviewer item for each screen's unit).

## Where this lives

- `packages/ui/src/logic/click-intent.ts` (the tap, in the phone arrangement), `long-press.ts` (the menu, R-206), a new `swipe.ts` beside them (the distance, on injected timers and points, unit-tested), `key-hints.ts` (the input mode).
- `packages/core/src/commands/`: *Select* and the selection mode's commands; the touch-path test, `packages/core/src/commands/touch-paths.test.ts`.
- Spec: [UI-25], [UI-26] rewritten; [UI-85], [UI-86], [UI-88] and [UI-89] new. [UI-18] and [UI-50] unchanged on the desktop.
- The tests that name [UI-26] today: none (it was untested); the long-press tests name [UI-50].

### Amendment, 2026-10-26 (by owner's delegation, D78)

Decision 7's key press, as built: not one an on-screen keyboard sends into a text field (a character without ⌘, Ctrl or Alt, Enter, Backspace), nor a modifier alone, or the phone would show glyphs after every title typed. The rule is `glyphsAfter` in `key-hints.ts`, fed by `apps/app/src/input-mode.ts`; it gates the one formatter (`keyOfFor`: the store's `keyOf`, which `KEY_OF` provides and the drag's hint uses; R-281), so a glyph leaves a tooltip, a menu and an accessible name alike; a hint made only of keys asks the fact by name (`useKeyGlyphs`, the store's `keyGlyphs`). Help's pages keep their keys (`useHelpKeys`).

## Sync impact

None new: a swipe and the menus run commands that exist (completing, *Move to…*), already on two-replica tests; the selection mode and the input mode are this window's.

## Consequences

- Re-ordering many tasks on the phone is slower than a drag; if daily use shows it, Q93's option 3 (the long-press turning into a drag) is the upgrade, on the same menu.
- The input mode is one more state the hints read; it is the device's, never synced.

## Revisit if

Daily use on the iPhone shows a gesture firing by accident (a swipe while scrolling), or re-ordering by menu is too slow.

### Amendment, 2026-10-30 (by owner's delegation, D80)

Decisions 1 and 4, as built: a tap is `click-intent.ts`'s in the phone's arrangement (it opens the task, `openRow`; in the mode it adds or takes out, with no wait). The mode is `state.selecting`, entered by `selection.start` (*Select*, in a view's "⋯" and the palette) with nothing selected, left by `selection.done` (*Done*, in "⋯"'s place), Back (the last of `OVERLAYS`, after the pane *More* opens), another view, the views screen or the desktop's arrangement, each emptying the selection. In it a row's checkbox takes no press. The bar (`SelectionBar.vue`, its items `selectionBar` in `menus.ts`) stands in the floating +'s place: "N tasks selected", *Complete*, *Move to…* and *Delete*, which end the mode in their job, and *More*, which keeps it. A menu whose component goes while it is open reports itself closed (`ContextMenu.vue`), so Back never closes a menu nobody can see. Amended by D82 and R-292 (2026-10-30): the bar's three end the mode once a command on their target has changed data, so cancelling their picker or question keeps it (`Target.endsMode`); in the mode the checkbox is drawn, not a control.

Decision 3, as built (2026-10-30, by owner's delegation): a press on a row in the phone's arrangement is `row-press.ts`'s: it picks its axis once it has moved `DRAG_START_PX` (across: a swipe, the row drawn after the finger; along: the list's scroll, the rows taking only `touch-action: pan-y pinch-zoom`), and let go a third of the row's width across runs `SWIPE_COMMANDS` on the row as its checkbox's control does (`swipe.ts`). It replaces the drag a horizontal press started there before (Q93: the phone has no drag). In the selection mode a swipe draws nothing and runs nothing, and its lift is no tap. A press that a long-press has made the menu's never swipes, and a swipe's lift sends no click, to the row or a control in it (review F1, F3 of 8930167).


### Amendment, 2026-11-02 (by owner's delegation, D96; R-316)

What a press means follows the main pointer, not only the arrangement: `touchFirst` (core, `commands/registry.ts`: the phone's arrangement or a finger, `ctx.finger` from `windowPointer`, kept in the store's state) decides the selection mode (decision 4: *Select* offered, its bar at the bottom of the list's column in the desktop's arrangement, the mode ended when neither holds any more) and the row menu's *Indent*, *Outdent*, *Move up*, *Move down* (decision 2). A finger's press never drags, in either arrangement (`row-press.ts` by the press's `pointerType`; a mouse's or a trackpad's still does), and the list's rows take `touch-action: pan-y pinch-zoom` under a finger too. A tap in the entry row's text places the caret under a finger, as the sheet's does. Not taken (D96, for the owner's iPad check): a tap opening a task outside the mode in the desktop's arrangement (a double tap does), and the swipe there.
