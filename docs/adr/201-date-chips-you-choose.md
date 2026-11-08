# 201. Do date, Due date and Deadline as chips you choose

- Status: **accepted (by owner, 2026-11-08, in conversation)**: "all three choosable" (B-123, the week of use: "Doesn't the do date appear as a chip on any task? … which of the default properties shows up as chips is baked in and cannot be changed?"); Q1 "Rewrite once", Q2 and Q3 as recommended.
- Date: 2026-11-08
- Builds on: ADR 190 (Notes as a chip), ADR 100 (a view's chips), ADR 200 decision 8 (chips with times)
- Amends (once accepted): [UI-08], [PROP-04], [PROP-13], [PROP-14], [UI-21]

## Context

Today a row shows Due and Deadline as fixed chips at its end on every view ([UI-08]); the do date shows only as the red "Overdue" chip when it is past. Notes is the one built-in a person can choose as a chip (ADR 190), in Settings → Properties (the default chips) or in a view's own list (`chip_props`, the view's `chips = 'chosen'`). The owner wants all three dates choosable, with Due and Deadline on by default so nothing changes until they're unticked.

The catch: every view with chosen chips holds a list that never names Due or Deadline, since they were always shown. Read as "exactly the list", those views would lose both chips the day this ships.

## Decision

1. **The three dates are chip-able built-ins.** The catalogue's `chip` entry (ADR 190 decision 1) gains `look: 'date'`; `do_date` (`byDefault: false`), `due_date` and `deadline` (`byDefault: true`). Settings → Properties shows the chip box on their rows, each its own synced setting row `chip:<field>` (`settings.setBuiltinChip`, as Notes'); the view editor's *+ Add* offers them.
2. **Each list from before this is rewritten once (Q1, the owner).** A chosen list shows exactly its keys, dates included. So that existing views keep their Due and Deadline chips, `maintenance()` rewrites once each view whose chips are chosen and that has no mark of its own: its `chip_props` with `due_date` and `deadline` appended (each only if absent), and in the same step the view's mark, a synced setting row `chips_dates_added:<view id>` = yes. A view this build creates or whose chips it saves gets its mark in the same step. So a view that syncs in late (from an older build, or to a device that just joined) is rewritten when it arrives, and a date chip a person removes later stays removed (the owner, 2026-11-08, R-374: a mark per view, over one account-wide flag, which a joining device could set before every view had arrived). A named exception to §4 rule 4 (nothing written at start-up but repairs), approved by the owner: two devices upgrading offline append the same keys to the same list (one whole value wins, the same); a view's chips edited on an older build while a newer one rewrites them lose one or the other (the later whole value, ADR 084 decision 2), accepted. An older build shows a rewritten list with its fixed dates as well, so Due and Deadline appear twice there until it upgrades: covered by ADR 200's deploy rule.
3. **Where the dates sit (Q2).** Among the default chips: the built-ins marked come first as for Notes, except the dates, which come last, Do, Due, Deadline, so the default row looks as it does now. In a view's chosen list: where the list puts them. The Overdue chip stays first ([UI-08]).
4. **How a date chip looks (Q3):** the date as the row shows it now, with times from ADR 200 decision 8 (`Due Fri 17:00`, `Deadline Sat 3 Oct`), and the do date as `Do Mon 9 Nov` (`Do 09:30` today, a floating time); an effective (inherited) date as today's chips show it.

## The owner's answers (2026-11-08)

- **Q1.** Rewrite every chosen list once (decision 2), over keeping old lists' fixed dates until edited; once per view, by a mark of its own (R-374, the same day).
- **Q2.** The dates last among the default chips (decision 3).
- **Q3.** `Do Mon 9 Nov`, worded like Due's chip (decision 4).

## Where this lives (when built, with ADR 200's unit 2)

`packages/filter/src/fields.ts` (the catalogue's `chip` entries); `packages/core/src/view-chips.ts` (`viewChips`, `chipChoices`); `packages/core/src/maintenance.ts` (the once-only rewrite, its setting row); `rowChips` (`packages/ui/src/logic/format.ts`); `Chip.vue`; Settings → Properties' built-in rows; the view editor's chooser.

## Sync impact

New `chip:<field>` setting rows and a `chips_dates_added:<view id>` row per view, one value each (§4 rule 2). The once-only rewrite of decision 2 is the one write at start-up that isn't a repair, with its races stated there. `chip_props` stays an approved whole value (ADR 084 decision 2) that may now hold `do_date`, `due_date`, `deadline`.
