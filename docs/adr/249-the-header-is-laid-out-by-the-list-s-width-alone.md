# 249. The header is laid out by the list's width alone, never by its text

- Status: **proposed** (the owner, 2026-12-04: "It feels like poor design if change in the size of the header leads to broken/misplaced clicks ... Reserving space feels like a hack"; the general rule below, written up for the owner to accept before it is built)
- Date: 2026-12-04
- Amends: [UI-04] (when the pill and the header's buttons move under the title), [UI-63] (the Trash's header, drawn by the same component)
- Relates to: ADR 248 (its longer count made the fault common), ADR 242 (the click guard, for moves the person didn't cause)

## Context

The full run of aed7590 (ADR 248's build) failed `tests/e2e/bulk.spec.ts:63` in Chromium and WebKit: in All tasks, two tasks selected and the details pane open, a double-click on "File receipts" opened "Buy printer paper". The header (`packages/ui/src/components/ScreenHeader.vue`) is a wrapping flex row: the title block (`flex: 1 0 auto`, its subtitle `nowrap`) and the actions (the filter pill, the quick filter, "⋯") share a line while they fit, and the actions wrap onto a line of their own when they don't. Whether they fit depends on the subtitle's text, and the subtitle changes with the selection: "· 2 selected" appears from two tasks selected ([UI-49]). With the pane open the list column was narrow; "Sunday, 27 September · 23 tasks · 1 in Someday · 2 selected" no longer fitted beside the actions, so they wrapped; the double-click's first click selected one task, "· 2 selected" went, the actions came back up, and the list moved up 72px, so the second click landed on the next row.

The fault is older than ADR 248: any change of the subtitle's width near the threshold moves the list. ADR 248's second part ("· 8 in Someday") made the threshold common. The click guard (ADR 242) doesn't cover it: it watches moves the person didn't cause, and this one the person's own first click caused.

Weighed in the conversation: reserving room for "· N selected" while fewer than two are selected (the owner: a hack; it fixes one text and not the class); taking "N selected" out of the header (the details pane already says "2 tasks selected", but the header loses its way to open it); changing the test (hides a fault people meet).

## Decision (proposed)

1. **The rule:** nothing a click, a key or a change of data does may change the layout above the list. The header's arrangement depends only on the list column's width, which changes only when a pane opens or closes or the window is resized.
2. **Two arrangements, by width:** at or above a set width of the list column (open point A), the actions sit on the title's line; below it, always on their own line under the title. Chosen by the column's width (a CSS container query on the list column, its width a token in `tokens.css`), never by measuring the text.
3. **Text that doesn't fit is cut, never moves things:** the title and the subtitle stay one line each; what doesn't fit ends with "…", the whole text in its tooltip and to screen readers. The subtitle keeps its parts ([UI-04], ADR 248), the date first, so what is cut is the end.
4. **A guard:** a test that the list's first row doesn't move when the selection changes, from none to two tasks and back, at a width just above and just below the threshold, with the pane closed and open; and the bulk test of the double-click passes again unchanged.

## Sync impact

None: layout only.

## Consequences

- With the details pane open the list column is usually narrow, so the actions sit on their own line there, steadily, instead of moving between the two.
- In a very narrow column a long view name or count can be cut with "…", "· 2 selected" among what is cut; the details pane still says how many are selected.
- ADR 248 is built and pushed (120cbaa, aed7590) but not deployed: the web app gets it with this fix, after a passed full run.

## Open points

- **A.** The width at which the actions move under the title. Recommendation: measured from the widest common header (a built-in view's name, the date, "N tasks · N in Someday · N selected", the pill at its usual length and the two buttons) at the default text size, rounded up, as a token; checked at the largest text size, where the actions take their own line sooner (the threshold scaled with the text size).
- **B.** Whether the phone's header ([UI-24], a different layout: the count already on its own line, wrapping between parts) needs the same rule. Recommendation: check it for the same fault (its line under the name can gain a line when "N selected" appears in the selection mode); fix it the same way if it moves the list.
