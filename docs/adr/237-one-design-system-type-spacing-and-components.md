# 237. One design system: type as iOS scales it, a spacing scale, and one family of rows, controls and headers

- Status: **accepted (by owner, 2026-11-28, in conversation)**: the proposal "pretty much in its entirety" from the renders, the five questions as recommended, and the audit's other recommendations; one change: the phone's views screen takes iOS's sidebar appearance (no separators, a rounded inset fill, the view you came from marked), not the plain list (decision 8). Settled before the audit: the sidebar's entries (and the phone's views screen's) at the task title's size; text scales as iOS does (a few styles, point for point with the body, nothing under 11 px, rows at body, explanations at footnote, three or four sizes a screen); amended 2027-01-02 (*Amendment*: a 24px radius step)
- Date: 2026-11-28
- Amends: ADR 111 (its type steps and radius steps are replaced; its structure, roles in components and steps only in `tokens.css`, is kept), ADR 184 (the scale: point for point, not `--title-size/15`; the setting, its range and default unchanged), ADR 193 (the bar's title size becomes a named style), ADR 172 decision 4 (the phone's screen title and edges)
- Relates to: [UI-01], [UI-04], [UI-05], [UI-24], [UI-32], [UI-94]; the audit, its critique and the renders: `audit.md`, `critique.md`, `index.html` in the owner's launch folder (`design-audit-2026-11-28/`)

## Context

A type review on 2026-11-28 found the text size scaling every step proportionally (`--title-size/15`): from 17 to 24 a screen's title grows 18 px and a task's title 7, and a Settings screen shows seven sizes. Type interlocks with spacing, line height and the heights of rows and controls, so the owner asked for an audit of the visual system as a whole before any fix. Measured (the audit's inventory, with file and line):

- **Type:** 12 steps and 23 roles; 5 to 9 sizes on a screen; 14, 15 and 16 px all in use one pixel apart.
- **Spacing:** no tokens; 360 literal px values in 73 files, 26 distinct, 11 off a 4-px grid (6 used 52 times, 10 57 times, 14 28 times). The desktop's screen edges are 48, 34, 40 and 28; the phone's 12 to 34.
- **Line heights:** six literals, and the serif titles inheriting the body's 1.5 (Today's 43 px title in a 64.5 px box). A task's title is drawn at 1.4 but edited at 1.35, so a wrapped title shifts when editing starts.
- **Weights:** 35 literals, consistent but for two (the date picker's weekday letters, the entry hint's emphasis).
- **Corners:** roles used consistently; the segmented control's corners don't nest, and the view editor's card uses a row's corner instead of a box's.
- **Components:** five list rows with five heights (30–44), and only the task row grows with the text, so at 24 a 24 px link sits in a 32 px row. Seven control heights with four text sizes, four components setting their own field height, so at 24 fields hold 24 px text in 28–40 px boxes. On the phone "this screen's title" takes four sizes (24, 41, 29, 39 px). At 24 Settings → Properties' type labels wrap over the next row; a task's field labels touch their values.
- **A parent's count on a line alone (phone):** below 560 px the row's chips take the whole next line, and the open-subtasks count is one of them.
- ~~A guard that checks nothing~~ (wrong, found in the build: see *As built*): the audit read `lint:css`, which globs `.css` alone, and missed `arch:check`, which runs stylelint over every component's `.vue` through postcss-html.

Apple's guidance it rests on (the HIG's Typography, Accessibility, Buttons and Sidebars pages, read 2026-11-28): iOS styles at the default (Large Title 34, Title 1 28, Title 2 22, Title 3 20, Body/Headline 17, Subheadline 15, Footnote 13, Caption 11) each grow by the same points as the body up to xxxLarge; below the default Footnote stops at 12; 11 pt is the least; leading about 1.3 for text and 1.2 for titles; Regular, Medium, Semibold; 44 pt targets; buttons side by side share one size; iPhone margins 16 pt; a sidebar's row, text and glyph grow together.

## Decision

1. **Seven text styles, each its size at the default plus the body's change** (whole pixels; `d` = text size − 17):

   | style | font | at 14 / 17 / 24 | for |
   |---|---|---|---|
   | Large Title | serif 500 | 37 / **40** / 47 | a top-level screen's name (Today and every view, Settings, Help, the Trash), desktop and phone |
   | Title 1 | serif 500 | 29 / **32** / 39 | a Settings panel's title, the view editor's name |
   | Title 2 | serif 500 | 23 / **26** / 33 | a task's name (the pane, the phone's task screen); a view's name in the phone's bar |
   | Title 3 | serif 500 | 20 / **23** / 30 | a group's heading in a list; the bars' "⋯" |
   | Body (600: Headline) | sans 400 | 14 / **17** / 24 | task titles, every row, the sidebar, buttons, fields (Quick find too), menus, a dialog's title |
   | Secondary | sans 400 | 12 / **15** / 22 | a line's second voice: chips, the filter pill, a header's subtitle, counts on rows, small controls, a field's label |
   | Footnote | sans 400 | 12 / **13** / 20 | explanations, hints, crumbs, keys, uppercase section labels (letter spacing 0.05em) |

   Secondary and Footnote never go under 12 (Apple's smallest table). Two fixed sizes sit outside: the phone's field floor, 16 (R-260), and the Trash's badge, 11. The serif titles are Apple's sizes over 0.84, Newsreader's x-height against Instrument Sans's, so a title stands as tall as Apple's would in the body's face. 12 steps and 23 roles become seven styles; the 23 roles map onto them by the audit's table (rows, buttons and menus up to Body from 16 and 15; explanations down to Footnote from 15; chips up to Secondary from 14).
2. **Spacing tokens on a 4-px grid:** 2 (inside chips alone), 4, 8, 12, 16, 20, 24, 32, 40, 48; three margins: the desktop's screen edge **40** (header, list, Settings, Help, the editor), a pane's padding **32**, the phone's screen edge **16**. Off-grid values: padding inside a control rounds down (6→4, 10→8, 14→12), space between things rounds up (6→8, 10→12, 14→16). Exempt by name: the task row's cells (`--row-pad`, `--row-gap`, `--row-gutter`, `--row-box`, sized so each press area clears 44), hairlines and positioning offsets. An offset made of other sizes is written as its parts (the header subtitle's indent is the icon plus the gap), never as a number.
3. **Three line heights:** titles 1.15, text 1.35 (rows, dialogs, controls, and the entry's, so a title no longer shifts when editing starts), reading 1.5 (explanations that run to lines, notes, Help). `body` takes 1.35, so nothing inherits 1.5 by accident; an eyebrow label ("EDIT VIEW") gets 8 under it.
4. **Three weights,** named: regular 400, medium 500 (the serif titles, a parent's title), strong 600 (the chosen item, a default or danger button, a dialog's title, a section label, emphasis). The weekday letters and the entry hint's emphasis become strong.
5. **Four corners:** small 4 (tints, keys, where two selected rows meet: join and tint merge), control 8, box 12 (the editor's card joins it), the app icon 16; pill and circle as now. An inner corner is the outer less the padding (the segmented control: 8 outside, 4 inside).
6. **Rows and controls grow with the line, not in proportion** (a row's default plus `(d × 1.35)` px):

   | | at 17 | at 24 | under a finger, 17 → 24 |
   |---|---|---|---|
   | task row | 43 | 52 | 52 → 61 |
   | list row (sidebar, Settings, pickers) | 36 | 45 | 44 → 53 |
   | menu row | 30 | 39 | |
   | control | 36 | 45 | 44 → 53 |
   | small control (segments, day toggles, the pill) | 28 | 37 | 44 → 53 |

   Every field and select is a control (the four components' own heights go). Rows take a least height, never a fixed one, so wrapped text grows its row. Widths that hold words grow too: a task's field label, the Settings section list's column (262 → 304 at 24), a dialog, the date picker's time box; a list item's type label is Footnote and ends in "…". The indent stops growing (28 desktop, 16 phone), so a subtask's checkbox stays under its parent's title. Controls' text: Body, Secondary for small ones; horizontal padding 12, 16 for a button with words. The phone's back control's words at Body, as iOS.
7. **Screen headers:** a top-level screen's name is the Large Title at the screen's margin; a panel's title and the editor's name Title 1; a task's name and the phone bar's view name Title 2 (ADR 193's bar otherwise as it is). The phone shows three title sizes, not four. The desktop header's top is 40; the subtitle is Secondary under the title's words.
8. **Phone lists, two of iOS's appearances.** The views screen takes the *sidebar* appearance, as the desktop's sidebar and iPadOS sidebars: no separators; a row's fill rounded (`--radius-control`) and inset 8 from the screen, the icon 8 inside it, so the content stands on the 16 edge; the view you came from keeps its fill and strong weight (the owner chose this look from the renders, 2026-11-28). Every other phone list (the Settings index, a Settings section's list) is a *plain* list: text 16 in, a pressed fill full width with square ends, separators inset to the text, and no selected row kept when its rows open another screen.
9. **A parent's count stays on its title's line** on the phone: the row draws the count as its own cell after the title, in the template (not CSS, which would break the reading order); only the other chips wrap.
10. **Guards** (new checks, measured failures above; the owner's yes asked with this ADR): stylelint reads `.vue` style blocks (postcss-html, already a dependency), scoped to the colour rules and the two lists below, so the colour rules finally check the components; an allow-list for spacing (`padding`, `margin`, `gap` from tokens, `0`, `1px`, `calc()` of those) and for line height (the three tokens and the entry's); `design.test.ts` checks that the styles are exactly the seven and, at every text size 14–24, whole, at least 11, in order, and each growing by exactly the body's change above its floor, that every height holding a line grows by the line, and that spacing tokens are multiples of 4. No lists for font size, weight or radius: those rules already hold.

## The build

Seven units, each with its tests, after the spec's edits ([UI-04], [UI-05], [UI-24], [UI-94] name the old pixel values): 0 the spec; 1 the tokens and `design.test.ts` (most of the visible change; a full run after it, the list's virtualizer reading the row heights); 2 the type roles renamed (178 declarations, ≈72 files) and the components' own field heights removed; 3 spacing (360 declarations, ≈300 mechanical by the audit's table, ≈60 by the inside/between rule; the screen edges, the phone lists; a full run after it); 4 line heights, weights, corners (≈25 files); 5 the count's cell, the phone task screen's stray left border and its bar's inset; 6 the guards. Units 1–4 land back to back and every visual snapshot is reviewed once, after unit 4. A full run at the end.

## The owner's answers (2026-11-28)

1. Titles at 40 / 32 / 26 / 23: yes, as rendered.
2. A list that opens another screen keeps no selected row: yes, for the plain lists; the views screen keeps its mark in the sidebar appearance (decision 8).
3. Controls 8 apart on the desktop; 12 on the phone if a day toggle is mis-tapped in the week of use.
4. The sidebar, the pane and the Settings page keep fixed widths for now; revisit after the week of use.
5. The guards in decision 10: yes.

6. The text size's least, 13px, becomes **14px** (asked during the build): iOS's smallest text size, where its table stops shrinking Secondary and Footnote (both 12); below it the body alone shrank. A size kept at 13 reads as 14 (the reader takes a size past an end as that end, ADR 184). [UI-94]'s range and `TEXT_SIZES` change; ADR 184's decision 1 is amended.

The audit's other recommendations (controls and Quick find at Body, explanations at 13 on the desktop, section labels at 13, menus at Body in rows of 30, one desktop edge of 40, rows growing by the line, a fixed indent, the 12 floor, the count in the template, a strict 4-px grid) are accepted as the decisions above state them.

## As built

- **Unit 1** (7e929ce): the spec ([UI-118] new; [UI-04], [UI-05], [UI-07], [UI-24], [UI-83], [UI-94]), the tokens and `design.test.ts`. The role layer of ADR 111 is kept: roles point at the seven styles, three roles added (`--text-count`, `--text-subtitle`, `--text-control-small`) for what the audit moved off `--text-note`, `--text-ui` and `--text-hint`; so about 25 declarations were re-pointed, not 178 renamed. Rows and controls keep their heights at the default size (43, 52 on the phone), so only sizes away from 17 move them. The four components' own field heights went; Settings' list items take a least height and the type label an ellipsis.
- **Unit 2** (055293d): line heights, weights, nested corners, the eyebrow's gap.
- **The least text size, 14** (c1e63fc), answer 6.
- **Unit 3** (72c31af): spacing (365 declarations, by the inside/between rule), the three margins (the phone's 16 set in `tokens.css`, so components name one edge), the phone's lists (decision 8: `--sidebar-pad`, plain lists in `PhoneScreenList` and `SettingsList`), the task screen's rule (`--pane-rule`), the Workdays toggles under their label in a narrow panel (a container query: ADR 172's rule keeps the arrangement out of components), `.wrap-row` 8px apart and eleven hand-written copies of it moved onto the class; decision 9 as TaskRow's lead cell, holding overdue and the count (the first two kinds of [UI-08], so the order stays; [UI-56] says so). Not built: the phone bar's date line moved to the screen's edge (the audit's S7 for the phone): [UI-24] keeps it under the view's name, and this ADR didn't decide otherwise.
- **The snapshots** (e975706): 294 of 320 re-recorded and reviewed as trimmed pairs.
- **Guards** (decision 10): no stylelint change was needed to reach the components (the context's correction): the spacing and line-height lists went into `stylelint.arch.config.js`, which `arch:check` runs over the `.css` and `.vue` files at a baseline of 0, with `scripts/arch/design-rules.test.ts` for what each catches and lets through; story frames and the vendored reset exempt, as from the size rules. `design.test.ts` holds the seven styles point for point at every size, the heights growing by the line, a finger's heights, the 4px grid, and refuses `:global(…)` followed by more selector (Vue drops the rest; it caught three such rules in unit 3's draft).
- **Completing the record** (after the scoped review of 2026-11-29):
  - *Heights of their own.* Ten heights grow by the line from a base of their own, as the audit's proposal had them (its `proposed.css`, "the combobox box and the quick filter bar grow from their default"): a group's heading (52, a Title 3 line and the room that sets a group off), a picker's search box (48, the head of a picker or the palette, ruled off from its list rather than a form's field), the quick filter's bar (40), a view's notice (40), a Settings row (48, a label beside a control), a field in a task's details (40), a field of a view's layout options (44), a property's option (46), a row of the view editor's preview (40) and the dragged row (40, one line, cut). Each holds more than a family member's line, so none is one; `design.test.ts` names each with its reason (`OWN_HEIGHTS`), and a new height growing by the line is one of the five, an alias, a finger's form or a name added there. The property's option took a least height, as decision 6 has every row (it had a fixed one).
  - *Pull-backs.* Unit 3 left negative margins as pixels, and two (the tabs', Help's back to a page) no longer undid the padding they were written for (14 against 12). Every pull-back is now written as the parts it undoes (`calc(-1 * var(--space-3))`), off-grid ones rounded by decision 2's rule (space between grows: a task's section label 12 over its fields, a phone row's chips 4 under the title's line), and the spacing rule refuses a negative length in pixels but the hairline.
  - *Sizes in components.* A component's own custom property holds no pixels but 0 (the tag's + box is now its icon step and padding, growing with the text), and no component draws an `<svg>` at a number of pixels (the linger ring, already sized by `--linger-ring`, lost its attributes); stylelint and `design.test.ts` hold the two. `--grow-line` is the text's growth times its line height, so the default size is written twice in the tokens, not three times.

## Amendment (2027-01-02): a radius step of 24px, a toast's corners

Accepted (by owner, 2027-01-02, in conversation: "Ok to add the fix for rounded corners that you proposed").

A toast was a pill. On one line that is right; on several (an explanation on the phone) the ends' curve cut into its first and last words. `--round-5` (24px) joins the radius steps, and a toast's corners are `--radius-toast`, that step: about half a one-line toast's height, so its ends stay round, and a taller toast is a box whose corners clear its words.
