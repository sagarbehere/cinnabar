# 261. The phone's date picker opens without the keyboard; while typing, the calendar steps aside

- Status: **accepted (by owner, 2026-12-18, in conversation: "Yes, I accept it as it stands")**; decision 4 amended 2026-12-21 by the owner (*Amendment*)
- Date: 2026-12-18
- Amends: D87 as [UI-88] states it (a picker's field takes the focus within the tap), for a date picker on the phone only; [UI-47] (the calendar always under the shortcuts)

## Context

The owner, on the iPhone (2026-12-18, two screenshots): tapping a task's Do date opens the date picker with the keyboard up; the shortcuts (Today, Tomorrow, Next week, Clear) can't be seen, the time box is hidden until a little scroll, and only after the keyboard's ✓ does the whole picker show. A person who never presses ✓ never learns the shortcuts exist.

The cause, read in the code: every picker's field is focused as it opens ([UI-88], D87: within the tap, so iOS raises the keyboard). Above the keyboard the sheet has about a third of the screen, and [UI-88]'s rule there is that the list shrinks and scrolls so the field stays (`Combobox.vue`'s `.pk-content`, `min-height: 0`). In the date picker the calendar and the time box sit under the list and don't shrink; together they need more than that room, so the list shrinks to nothing and the time box falls under the keyboard. Other pickers (tags, *Move to…*, the palette) have nothing under their list, so the rule serves them. The Mac and the iPad have the room.

Options weighed (rendered on the iPhone in WebKit, the keyboard's room simulated by the app's own `--keyboard-inset`, light and dark: `~/cinnabar-renders/2026-12-18-date-picker-phone/`):

| Option | Verdict |
|---|---|
| 1. Open with no keyboard | cheapest; fixes the first sight, but tapping the field brings the same squeeze back |
| **2. Option 1, and while the keyboard is up the calendar steps aside** | recommended: each state shows what it is for, tapping with the calendar, typing with the list |
| 3. The whole sheet scrolls, the list never below a few rows | rejected: still cramped, the time box below the fold |

## Decision

1. **On the phone, a date picker opens with nothing focused:** the shortcuts, the calendar and the time box all show (render 2), and the keyboard stays down. A tap in its field, or in the time box, focuses it and raises the keyboard. Every other picker keeps opening with its field focused ([UI-88]). A date picker is one with a calendar (`PickerDialog`'s `calendar`: the built-in dates and date properties, [UI-47], [CMD-57]).
2. **While the keyboard is up, a phone's date picker hides its calendar:** the field, the list (with nothing typed, the shortcuts; with text, what it reads as first, [CMD-14]) and the time box show above the keyboard (renders 3 and 4). When the keyboard goes down, the calendar is back, and what was typed stays.
3. **A calendar icon at the right end of the field's row, shown while the keyboard is up** (renders 3 and 4, `Date picker on the iPhone - with the calendar icon.png`; the app's own `calendar` icon in the accent, a finger's press area, [UI-32], named "Calendar" to a screen reader): it closes the keyboard (the field loses the focus) and the calendar is back, what was typed kept. The way back is in sight where the eye is, as the way in is; iOS's ✓ and a swipe down do the same. An icon, not the word (the owner, 2026-12-18, after both were rendered: in a date picker a calendar's icon says what it does). It exists only in the state it ends: with a hardware keyboard the on-screen one never comes up, so the calendar never steps aside and there is no key to give it.
4. **"The keyboard is up" is what the app already measures** (`keyboard.ts`'s inset, [UI-88]), read through one owner, not a second measure.
5. **The desktop and the iPad are unchanged:** the field focused on opening, the calendar always shown.
6. **With nothing focused, the sheet itself has the focus,** so a screen reader starts in the picker and Esc and Back still close it.

**Settled at the design review** (2026-12-18, the owner: "Yes to both", after the plan's independent review, `docs/reviews/2026-12-18-adr-261-plan.md`):

7. **"On the phone" is the phone's arrangement under a finger** (phone and finger): the iPhone, and an iPad in a narrow Split View. A narrow Mac or browser window, the phone's arrangement with a mouse and no on-screen keyboard, keeps the field focused on opening, so a date typed and return still work there.
8. **A day tapped while the time box holds what isn't a time** doesn't move the focus into the box on the phone's date picker: the box shows its problem in place and the calendar stays; the person fixes the time or chooses *No time*. (Elsewhere the box takes the focus, as now.)
9. **With a hardware keyboard,** iOS may still show its shortcut bar, which the app's measure could read as the keyboard: no threshold for now; the owner's iPhone check looks for it, and the spec doesn't claim the calendar never steps aside with one.

## Amendment (2026-12-21): the keyboard is up however far iOS scrolled to a field

- Status: **accepted (by owner, 2026-12-21, in conversation: "Yes", to the amendment of decision 4)**

The owner, on the iPhone (TestFlight build 2976): tapping the Time box raises the keyboard but the calendar stays, so the sheet's bottom, with the box, sits behind the keyboard's accessory bar. The cause, read in the code: decision 4's measure was the inset (`keyboardInset`: what of the layout viewport lies under the visual viewport's bottom, `layoutHeight - height - offsetTop`). For a field at the page's bottom iOS scrolls what is shown down by the keyboard's whole height (`offsetTop` ≈ the keyboard), so the inset reads 0 while the keyboard is up, and the calendar never steps aside. The tests had faked only a partial scroll.

**Decision 4, as amended:** the keyboard counts as up while it takes any height of what is shown, however far iOS scrolled to a field: `round(layoutHeight - viewport.height) > 0` (`keyboardShown`, beside `keyboardInset` in `packages/ui/src/logic/keyboard-inset.ts`, the one owner of the keyboard's measure). `followKeyboard` derives whether it is up, and the root's `data-keyboard` mark ([UI-88] K1: a dialog in the desktop's arrangement moves to the top of what is shown), from it. The inset that places the sheets (`--keyboard-inset`, `--shown-top`, so `--screen-bottom`) is unchanged: with the whole scroll nothing of the layout viewport lies under the keyboard, and the sheet at the layout viewport's bottom is at what is shown's bottom.

Not handled now: a pinch-zoom also makes the visual viewport shorter than the layout viewport, so it reads as the keyboard up, as the inset could before (B-280's question 3 decides it).

## Where this lives

- `PickerDialog.vue` (the date picker's arrangement) and `Combobox.vue` (its field's focus on opening becomes a choice, on by default); the keyboard's state from `apps/app/src/keyboard.ts`, passed in as the `phone` arrangement is, so ui reads no DOM measure of its own.
- Spec: [UI-88] (the exception to the focus on opening), [UI-47] (the calendar while the keyboard is up), edited before the code.
- Tests: an end-to-end test in the phone's project that a date picker opens with nothing focused and its shortcuts and time box in view, and that with the keyboard's inset set the calendar hides, the list and the calendar icon show, and the icon brings it back; the visual snapshots of the phone's date picker. The sweep at the build: every sheet on the phone with parts under a shrinking list (today the date picker alone has any).

## Sync impact

None: it writes nothing.

## Consequences

The shortcuts and the time box are in sight when the picker opens on the phone, and stay in sight while typing. Typing a date takes one more tap (the field). D87's "return pressed while the list loads" no longer applies to a phone's date picker on opening, as nothing is focused then.

## Revisit if

A hardware keyboard's shortcut bar hides the calendar on a device (decision 9). iOS gives web views a way to keep the keyboard from covering a sheet (a resizing viewport), or the date picker grows something else under its list.
