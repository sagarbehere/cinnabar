# 201. Do date, Due date and Deadline as chips you choose

- Status: **accepted (by owner, 2026-11-08, in conversation)**: "all three choosable" (B-123, the week of use: "Doesn't the do date appear as a chip on any task? … which of the default properties shows up as chips is baked in and cannot be changed?"); Q1 "Rewrite once", Q2 and Q3 as recommended. Decision 2 amended (by owner, 2026-11-09, in conversation): "Yes amend ADR 201 as you recommend": the dates are read in, not written (review F1 of e39cbb6).; amended by ADR 206 (their chip boxes on the panel)
- Date: 2026-11-08
- Builds on: ADR 190 (Notes as a chip), ADR 100 (a view's chips), ADR 200 decision 8 (chips with times)
- Amends (once accepted): [UI-08], [PROP-04], [PROP-13], [PROP-14], [UI-21]

## Context

Today a row shows Due and Deadline as fixed chips at its end on every view ([UI-08]); the do date shows only as the red "Overdue" chip when it is past. Notes is the one built-in a person can choose as a chip (ADR 190), in Settings → Properties (the default chips) or in a view's own list (`chip_props`, the view's `chips = 'chosen'`). The owner wants all three dates choosable, with Due and Deadline on by default so nothing changes until they're unticked.

The catch: every view with chosen chips holds a list that never names Due or Deadline, since they were always shown. Read as "exactly the list", those views would lose both chips the day this ships.

## Decision

1. **The three dates are chip-able built-ins.** The catalogue's `chip` entry (ADR 190 decision 1) gains `look: 'date'`; `do_date` (`byDefault: false`), `due_date` and `deadline` (`byDefault: true`). Settings → Properties shows the chip box on their rows, each its own synced setting row `chip:<field>` (`settings.setBuiltinChip`, as Notes'); the view editor's *+ Add* offers them.
2. **Each list from before this reads with the dates (Q1, the owner; amended 2026-11-09).** A chosen list shows exactly its keys, dates included, once the view has its mark, a synced setting row `chips_dates_added:<view id>` = yes. A view whose chips are chosen and that has no mark (every view from before this build) **reads** as its list with Due date and Deadline appended, each only if absent: these two by name, the dates a row showed whatever its chips before ADR 201, whatever the defaults become. Nothing is written for it at start-up or in a repair. A save of the view's chips (`chips` or `chip_props`) writes the list as the person saw it, the dates included, and the mark, in one step; a view this build creates gets its mark as it is made. So an older view keeps its Due and Deadline, a date removed later stays removed, and a device that holds a view before its mark has arrived (a first sync: Join, a new browser) only shows the dates for that moment, never writes them. A list that can't be read reads as before (the view needs repair) and gets nothing appended. A view on the default chips reads its kept list as stored: switching it back to chosen shows that list as kept, and the save marks it. *Amended:* the first form rewrote each unmarked chosen list once in `maintenance()`, an exception to §4 rule 4; review F1 of e39cbb6 found that a device on its first sync could hold a view's list before its mark and write the dates later than every edit still on its way, bringing back removed dates and undoing those edits everywhere. Reading them in gives the same lists on screen with no write. An older build reads a list saved by this build with dates in it as needing repair ("due_date can't be a chip.") and refuses to save that view (it drops the keys it doesn't know, so each date shows once there): covered by ADR 200's deploy rule, every device on the new build together.
3. **Where the dates sit (Q2).** Among the default chips: the built-ins marked come first as for Notes, except the dates, which come last, Do, Due, Deadline, so the default row looks as it does now. In a view's chosen list: where the list puts them. The Overdue chip stays first ([UI-08]).
4. **How a date chip looks (Q3):** the date as the row shows it now, with times from ADR 200 decision 8 (`Due Fri 17:00`, `Deadline Sat 3 Oct`), and the do date as `Do Mon 9 Nov` (`Do 09:30` today, a floating time); an effective (inherited) date as today's chips show it.

## The owner's answers (2026-11-08)

- **Q1.** Rewrite every chosen list once (decision 2), over keeping old lists' fixed dates until edited; once per view, by a mark of its own (R-374, the same day). Amended 2026-11-09 (the owner): read in, not written (decision 2).
- **Q2.** The dates last among the default chips (decision 3).
- **Q3.** `Do Mon 9 Nov`, worded like Due's chip (decision 4).

## Where this lives (when built, with ADR 200's unit 2)

`packages/filter/src/fields.ts` (the catalogue's `chip` entries); `packages/core/src/view-chips.ts` (`viewChips`, `chipChoices`); `packages/core/src/views.ts` (the read with the dates, `withKeptDates`; the marks in `settings.ts`); `rowChips` (`packages/ui/src/logic/format.ts`); `Chip.vue`; Settings → Properties' built-in rows; the view editor's chooser.

## Sync impact

New `chip:<field>` setting rows and a `chips_dates_added:<view id>` row per view, one value each (§4 rule 2), written only by a person's step (a view made, its chips saved). Nothing is written at start-up or by a repair (decision 2 as amended). `chip_props` stays an approved whole value (ADR 084 decision 2) that may now hold `do_date`, `due_date`, `deadline`.
