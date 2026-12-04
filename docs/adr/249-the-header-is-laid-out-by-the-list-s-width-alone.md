# 249. The header is laid out by the list's width alone, never by its text

- Status: **accepted (by owner, 2026-12-04, in conversation)**: the general rule (the owner: "It feels like poor design if change in the size of the header leads to broken/misplaced clicks ... Reserving space feels like a hack"); open point A, 52em; open point B, the phone's date and count on two lines, always
- Date: 2026-12-04
- Amends: [UI-04] (when the pill and the header's buttons move under the title), [UI-63] (the Trash's header, drawn by the same component); its amendment, [UI-59] and [UI-86] (the quick filter's bar)
- Relates to: ADR 248 (its longer count made the fault common), ADR 242 (the click guard, for moves the person didn't cause)

## Context

The full run of aed7590 (ADR 248's build) failed `tests/e2e/bulk.spec.ts:63` in Chromium and WebKit: in All tasks, two tasks selected and the details pane open, a double-click on "File receipts" opened "Buy printer paper". The header (`packages/ui/src/components/ScreenHeader.vue`) is a wrapping flex row: the title block (`flex: 1 0 auto`, its subtitle `nowrap`) and the actions (the filter pill, the quick filter, "⋯") share a line while they fit, and the actions wrap onto a line of their own when they don't. Whether they fit depends on the subtitle's text, and the subtitle changes with the selection: "· 2 selected" appears from two tasks selected ([UI-49]). With the pane open the list column was narrow; "Sunday, 27 September · 23 tasks · 1 in Someday · 2 selected" no longer fitted beside the actions, so they wrapped; the double-click's first click selected one task, "· 2 selected" went, the actions came back up, and the list moved up 72px, so the second click landed on the next row.

The fault is older than ADR 248: any change of the subtitle's width near the threshold moves the list. ADR 248's second part ("· 8 in Someday") made the threshold common. The click guard (ADR 242) doesn't cover it: it watches moves the person didn't cause, and this one the person's own first click caused.

Weighed in the conversation: reserving room for "· N selected" while fewer than two are selected (the owner: a hack; it fixes one text and not the class); taking "N selected" out of the header (the details pane already says "2 tasks selected", but the header loses its way to open it); changing the test (hides a fault people meet).

## Decision

1. **The rule:** the header's arrangement and height change only with the width of the list column (a pane opening or closing, the window resized, the text size); nothing else a click, a key or a change of data does changes them, on any device and under a mouse or a finger. The header's arrangement depends only on the list column's width, read in the text's own size.
2. **Two arrangements, by width:** in a list column at least **52em** wide (884px at the default text size, 17px; 1248px at 24px: the threshold grows with the text, as the header does), the actions sit on the title's line; below it, always on their own line under the title. Chosen by the column's width (a CSS container query on the header's own container, which spans the column; its width a token in `tokens.css`, a unit test holding the two equal, as for the other containers), never by measuring the text. In the title's line the pill gives way first: it is cut with "…" before the title or the subtitle is.
3. **Text that doesn't fit is cut, never moves things:** the title and the subtitle stay one line each; what doesn't fit ends with "…", the whole text in its tooltip and to screen readers. The subtitle keeps its parts ([UI-04], ADR 248), the date first, so what is cut is the end.
4. **The phone ([UI-24]):** the line under the view's name becomes two lines, always: the date, then the count ("23 tasks · 1 in Someday"); each one line, cut with "…" if it ever doesn't fit (at 24px on a 390px phone, "Wednesday, 30 September" and "123 tasks · 12 in Someday" both fit). The phone's line never shows "N selected" (the selection mode hides it), but a count changing width could wrap it (measured: All tasks at the default size; most views from 20px). A view that needs repair keeps its one problem line in the warning colour, wrapping: that line comes from data, not from a click.
5. **A guard:** a test that the list's first row doesn't move when the selection changes, from none to two tasks and back, at a width just above and just below the threshold, with the pane closed and open; and the bulk test of the double-click passes again unchanged.

## Sync impact

None: layout only.

## Consequences

- With the details pane open the list column is usually narrow (a 1440px window leaves 784px), so the actions sit on their own line there, steadily, instead of moving between the two; on a 16" MacBook Pro at full screen they stay beside the title. With the pane closed they sit beside the title in any window from about 1132px.
- On the phone the line under the name takes one more line (about 21px) in views where it fitted on one; at 20px text and above it already took two.
- The Trash draws the same header, so in a narrow column (on the phone always) "Empty trash" sits on its own line under "Trash" ([UI-63]).
- Where the subtitle is cut, "N selected" can be cut with it ([UI-49]): still reachable by the keyboard and from the details pane.
- What else appears above the list is outside this rule: the quick filter's bar opens by the person's own command, and a followed task's notice ([VIEW-17]) by that task's change, made from another screen or by sync (ADR 242's). The Trash's "Empty trash" goes when the Trash is empty, and with it the actions' line in a narrow column: there is then no row left to click.
- In a very narrow column a long view name or count can be cut with "…", "· 2 selected" among what is cut; the details pane still says how many are selected.
- ADR 248 is built and pushed (120cbaa, aed7590) but not deployed: the web app gets it with this fix, after a passed full run.

## Open points (settled)

- **A.** The threshold: **52em** (the owner, 2026-12-04). Measured in the fixture with "· 2 selected" showing, the width each built-in view's header needs on one line at 17px: Logbook 577, Upcoming 754, Someday 765, Inbox 800, Anytime 827, All tasks 830, Today 918 (its pill at its 420px cap; at 884 the pill is cut by about 30px). At 24px every header grew by about ×1.41, as the text did, so the threshold is in `em` of the header's text: one rule for every size. Not chosen: 56em (every header whole, the actions under sooner), 48em (more cut text).
- **B.** The phone: **two lines, always** (the owner, 2026-12-04), decision 4. Not chosen: one line cut with "…" (at 24px nearly every count cut), leaving the phone as it is.

## Implementation plan

A design review of the plan (2026-12-04, before any code) found no blocker; its eleven points are folded in below: "N selected" under a finger, how the pill gives way, the column arrangement's alignment, the focus ring under a cut, the phone's line inside a `<p>`, the Trash on the phone, tests chosen inside the old fault's band, the subtitle's words in core, `em` against the wrapper's own font size, stories and comments, the spec IDs.

Spec first, in the same commit: [UI-04] (the two arrangements, the threshold, text cut not wrapped; "on the phone each part kept whole where the line wraps" becomes the two lines), [UI-24] (the line under the name: two lines), [UI-63] (the Trash's header laid out as [UI-04]'s). One unit; then the full run and `deploy:web`, which ships ADR 248 too.

1. **`ScreenHeader.vue`:** a wrapper element, the container (`container: screen-header / inline-size`, no padding, its font size set to the body text's, `--text-body`, so `em` is that wherever it is drawn: a story's page doesn't scale its body), around the `<header>`; it stretches in `.main`'s and `.trash`'s columns. The header: one flex row that never wraps, the titles `flex: 1 1 auto; min-width: 0`, `.title-row`, the `h1` and the subtitle `min-width: 0`, the actions `flex-shrink` far larger than the titles' so the pill (marked `.gives-way` by the view's header, `min-width: 0`) gives way first, the buttons `flex-shrink: 0`. `@container screen-header (width < 52em)`: a column, `align-items: stretch`, the actions `align-self: flex-end`; an empty actions element is not drawn (the empty Trash). The title and the subtitle: one line each, the shared `.cut-line` class in `app.css` (`white-space: nowrap; overflow-x: clip; text-overflow: ellipsis`, clipped across only, so the serif's letters, the focus ring of "N selected" and its press area above and below aren't cut), each with its whole text as its tooltip (the `subtitle` prop, drawn unless the `subtitle` slot draws it with controls in it; the Trash passes `trashCountText`).
2. **"N selected" under a finger:** in the subtitle the button takes `min-height: 0` and `.press-around`, so its line is a text line under a finger too (an iPad with a keyboard selects several with ⇧↓) and its press area is still `--press-min`.
3. **The token:** `--header-beside-w: 52em` in `tokens.css`, its comment saying `em` is the wrapper's inherited body text, never `rem`; `design.test.ts` holds ScreenHeader's container query equal to it (the existing tests match only `px`).
4. **The subtitle's words once, in core** (`view-counts.ts`, the header's words' owner): `HEADER_SEPARATOR` (" · "); `headerLine(date, parts, selected, selecting)`, the line's parts with the rule for when "N selected" shows, which `ViewSubtitle.vue` draws; and `headerLineText(line)`, the same parts joined, the tooltip's text. `chrome.ts`'s one-line count and `ViewSubtitle.vue` use the separator, not a literal. Unit-tested.
5. **The phone (`ViewHeader.vue`):** the `<p class="phone-line">` (`min-width: 0`) holds two `display: block` spans, the date and the count (with "N selected" outside the selection mode), the second without a leading "·", each `nowrap` with "…"; `ViewSubtitle` takes `lines`. The problem line is unchanged.
6. **Tests:** `header-layout.spec.ts` (renamed): [UI-04] the first row's top and the header's height don't move as the selection goes none → two → none, in views and widths inside the old fault's band (Today at 52em + 20px, which needed 918px with "2 selected"; All tasks at about 780px), the list's width measured on `.main` after resizing, pane closed and open; the arrangement asserted (actions beside above, under below); the selection mode's Done and the quick filter on and off, height unchanged; a view with a long name and a long filter at 52em + 1px, its buttons inside the header, nothing overlapping; at 24px, a list width under 52em of 24px (the `em` scaling, Chromium and WebKit); under a finger (`hasTouch`), two selected with ⇧↓, the first row unmoved. [UI-24] on the phone: the first row's top equal in Inbox and All tasks, at 17px and 24px. `bulk.spec.ts:63` unchanged. Stories with explicit widths either side of the threshold and at 24px; snapshots updated where the header changed, the phone's Trash among them (`visual-change:`).
7. **Docs:** spec [UI-04] (its "never wrap" and "too narrow" sentences rewritten, the phone clause), [UI-24], [UI-49] (cut with the subtitle), [UI-63], [UI-94] (the threshold grows with the text); `docs/owners.md`'s header row names `headerLineText` and the token; the stale comments in `ScreenHeader.vue`, `ViewHeader.vue`, `ViewSubtitle.vue`; CHANGELOG's *Unreleased*: the header no longer moves the list.

## As built (2026-12-04)

- As planned, with two changes found while building and one in its review: on the title's line the actions are the header's own flex items (`display: contents`), the pill shrinking first and the buttons never (a box around them either couldn't shrink below the pill's whole text, so the subtitle was cut first, the review's F1, or, given `min-width: 0`, let a long name push "⋯" past the header's end: the long-name test caught that); and the wrapper sets its font size to `--text-body` rather than inheriting it (a story's page doesn't scale its body, so 52em there was 16px's).
- Measured in the dev build, Chromium and WebKit alike: the actions beside the title from a 885px list and under it at 883px; at 24px, under at 1228px and beside at 1268px; the first row unmoved through none → two → one selected in each case, and under a finger with ⇧↓.
- The sweep: the quick filter's bar on a narrow list wraps its second line by its text as the person types (B-242, asked and settled the same day: the amendment below); the selection bar is fixed at the screen's bottom (it covers rows, never moves them); a view's notice ([VIEW-17]) holds one text while shown.

## Amendment: the quick filter's bar (2026-12-04)

- Status: **accepted (by owner, 2026-12-04, in conversation)**: "Yes, the bar should follow the same rule"; the reason line, "A line kept for it"
- Context: the sweep found the bar ([UI-59]) laid out by its text as the header was: in a list under 560px (the phone) its words after the field (the note, *Syntax*, the count, *Save as view*, ×) wrapped onto as many lines as they needed, and the reason a text isn't a filter yet was written on lines of its own under the bar, both changing as the person types. The owner: the bar follows the same rule (and the sweep's finding should have been asked about at once, not logged).

Decisions:
1. **The rule holds for the bar:** its height and arrangement change only with the list's width; nothing typed changes them.
2. **What the bar says about the text gets a line of its own, always:** under the bar, while it is open, one line holds "Titles containing “…”" or "Not a filter yet: <why>" ([UI-86]: where a touch reaches it), blank when there's nothing to say; one line, cut with "…", whole in its tooltip. The note leaves the bar's row, so the row's words are the same whatever is typed; *Syntax*, offered while the text isn't a filter, follows the reason on its line (its press area around it under a finger, the line's height set).
3. **Under 560px:** the field keeps the first line beside its icon; the count, *Save as view* and × are one line under it, never wrapping (the count cut with "…" first if they don't fit, at the largest text size). Its review found *Syntax* in that line cut the count at the default size; on the reason's line it doesn't.
4. **The words once, in core:** `quickFilterNote` says the whole: "Not a filter yet: Unknown field "colour"." (the parser's message after it).
5. **A guard:** the first row's top doesn't move as text is typed that is a filter, words, and not a filter yet, on the phone and the desktop.

## Amendment: the pill's width (2026-12-04)

- Status: **accepted (by owner, 2026-12-04, in conversation)**: "Yes, remove the cap"
- The filter pill had a fixed cap of 420px (`--pill-max-w`, from the first build), so a long filter was cut however wide the list. With the actions as the header's own items on the title's line (decision 2), the pill gives way first when room runs short, so the cap no longer guards anything: it is removed. The pill takes the room the line has, its whole filter where it fits; under 52em, on its own line, it is cut to that line's width. No build or deploy of its own (the owner: it waits for more changes).
