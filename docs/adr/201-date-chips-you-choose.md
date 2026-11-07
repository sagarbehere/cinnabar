# 201. Do date, Due date and Deadline as chips you choose

- Status: **proposed** (2026-11-08). The owner chose "all three choosable" (B-123, the week of use: "Doesn't the do date appear as a chip on any task? … which of the default properties shows up as chips is baked in and cannot be changed?"); questions Q1–Q3 below are open.
- Date: 2026-11-08
- Builds on: ADR 190 (Notes as a chip), ADR 100 (a view's chips), ADR 200 decision 8 (chips with times)
- Amends (once accepted): [UI-08], [PROP-04], [PROP-13], [PROP-14], [UI-21]

## Context

Today a row shows Due and Deadline as fixed chips at its end on every view ([UI-08]); the do date shows only as the red "Overdue" chip when it is past. Notes is the one built-in a person can choose as a chip (ADR 190), in Settings → Properties (the default chips) or in a view's own list (`chip_props`, the view's `chips = 'chosen'`). The owner wants all three dates choosable, with Due and Deadline on by default so nothing changes until they're unticked.

The catch: every view with chosen chips holds a list that never names Due or Deadline, since they were always shown. Read as "exactly the list", those views would lose both chips the day this ships.

## Decision (proposed)

1. **The three dates are chip-able built-ins.** The catalogue's `chip` entry (ADR 190 decision 1) gains `look: 'date'`; `do_date` (`byDefault: false`), `due_date` and `deadline` (`byDefault: true`). Settings → Properties shows the chip box on their rows, each its own synced setting row `chip:<field>` (`settings.setBuiltinChip`, as Notes'); the view editor's *+ Add* offers them.
2. **A view's list from before this keeps its fixed dates (Q1).** The view's `chips` gains a value: `'listed'`, the chips exactly as `chip_props` lists them, dates included. A view still `'chosen'` (written before this) shows its list and then Due and Deadline at the end, as today. Saving a view's chips in the editor writes `'listed'`, with the dates where the person put them (the editor opens a `'chosen'` list with Due and Deadline added at its end). No view is rewritten at start-up. An older build reads `'listed'` as default chips ([PROP-14]'s tolerant reader), covered by ADR 200's deploy rule.
3. **Where the dates sit (Q2).** Among the default chips: the built-ins marked come first as for Notes, except the dates, which come last, Do, Due, Deadline, so the default row looks as it does now. In a listed view: where the list puts them. The Overdue chip stays first ([UI-08]).
4. **How a date chip looks (Q3):** the date as the row shows it now, with times from ADR 200 decision 8 (`Due Fri 17:00`, `Deadline Sat 3 Oct`), and the do date as `Do Mon 9 Nov` (`Do 09:30` today, a floating time); an effective (inherited) date as today's chips show it.

## Questions for the owner

- **Q1.** Recommended: decision 2 (a new `'listed'` value, so existing views keep their Due and Deadline chips until edited). Alternative: rewrite every chosen list once with the dates appended (a write of synced data at upgrade, racing older builds).
- **Q2.** Recommended: dates last among the default chips (today's look). Alternative: first, with Notes.
- **Q3.** Recommended: `Do Mon 9 Nov`, worded like Due's chip. Alternative: a calendar icon with the date.

## Where this lives (when built, with ADR 200's unit 2)

`packages/filter/src/fields.ts` (the catalogue's `chip` entries); `packages/core/src/view-chips.ts` (`viewChips`, `chipChoices`, the `'listed'` reading); `packages/core/src/views.ts` and the view's checks (`chips`' values); `rowChips` (`packages/ui/src/logic/format.ts`); `Chip.vue`; Settings → Properties' built-in rows; the view editor's chooser.

## Sync impact

New `chip:<field>` setting rows, one value each (§4 rule 2). `view.chips` gains a value; a reader that doesn't know it reads default chips. `chip_props` stays an approved whole value (ADR 084 decision 2) that may now hold `do_date`, `due_date`, `deadline`. Nothing written at start-up.
