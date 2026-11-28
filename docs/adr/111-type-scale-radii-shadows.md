# 111. One type scale, a few radii, named shadows (R-32's rest)

- Status: **accepted (by owner, 2026-10-15, in conversation)**. The owner chose from renders (`R-32-type.png`, `R-32-radii.png`): type option A (whole pixels, half sizes round down), radii option Y (controls and rows both 8px), and the structure (steps once, roles naming steps, components use roles only, a design test). Decision 5's screen title, with the tracking, chosen from a render (`R-32-screen-titles.png`) when the duplicate check found the copies; amended by ADR 132; amended by ADR 237 if the owner accepts it (proposed, 2026-11-28: its type and radius steps)
- Date: 2026-10-15
- Amends: none (R-32's earlier steps, the role tokens with today's values and ADR 109, are kept and completed)

## Context

R-32 (`docs/reviews/2026-10-01-architecture-review.md`): sizes, radii and shadows bypass `tokens.css`. After R-26 and ADR 109, read on 2026-10-14:

- **Font sizes:** 120 literal declarations in 33 files plus 10 role tokens, 14 sizes in all: 9.5, 11, 12, 12.5, 13, 13.5, 14, 14.5, 15, 18, 26, 28, 34, 38px. The half sizes and the two pane titles (26 and 28) are nudges from the Paper mocks, not a scale.
- **Radii:** 3 (where two selected rows meet, [UI-54]), 4, 5, 7 (controls), 8 (rows, two buttons), 10, 11 (the switch's track, half its height), 12, 22 (the drag hint, a pill), 999px (pills) and 50% (circles); 21 literals.
- **Shadows:** two kinds of elevation written by hand (a popover: the right-click menu, the completion list; a dialog: the question, the picker), the drag's ghost and callout, and three rings drawn with `box-shadow` (the date picker's suggested day and its focus, the Trash badge's cut-out).
- `QuickEntrySummary.vue` carries a reasoned exception to the token rule "until R-32 chooses a scale".

The spec states two sizes ([UI-04] the view title 38px, [UI-05] the detail pane's title 26px); both stay.

## Decision

1. **Steps, once.** `tokens.css` defines the scales as numbered steps: type `--type-1` … `--type-12` = 10, 11, 12, 13, 14, 15, 18, 21, 26, 34, 36, 38px (36 added 2026-10-24 for the phone's screen title, [UI-24], ADR 172; 21 added 2026-11-04 for a view's name in the phone's bar, ADR 193) (whole pixels; option A: 9.5 → 10, 12.5 → 12, 13.5 → 13, 14.5 → 14, 28 → 26); radii `--round-1` … `--round-4` = 3, 4, 8, 12px and `--round-pill` = 999px (option Y: controls 7 → 8; 5 → 4; boxes and lists 10 → 12, like the picker; the switch's track, the drag hint and the Trash badge are pills).
2. **Roles name steps.** Every size, radius and shadow a component uses is a role token whose value is a step (shadows and rings are roles with their own values; they aren't a scale):
   - type: `--text-badge` (1), `--text-label` (2: small uppercase labels), `--text-hint`, `--text-chip`, `--text-key` (3: secondary small text, chips, keys shown beside items), `--text-note`, `--text-menu` (4), `--text-ui` (5: controls, the sidebar's links, fields, toasts), `--text-body` (6: the page's text, task titles, text boxes, list items), `--text-heading` (7: a group in the list), `--text-pane-title` (8), `--text-panel-title` (9), `--text-screen-title` (10). Merged: `--text-source` into `--text-hint`, `--text-menu-key` into `--text-key`, `--text-input` and `--text-list` into `--text-body`; today's `--text-body` (14px) becomes `--text-ui`, so "body" means the body's 15px;
   - radii: `--radius-join` (1), `--radius-tint` (2: a tint, code, a key), `--radius-control` and `--radius-row` (3), `--radius-box` (4: a box, an option list, a dialog), `--radius-pill`; `--radius-switch` goes (a pill). A circle stays `50%`;
   - shadows: `--shadow-popover` (was `--shadow-menu`; the completion list too), `--shadow-dialog`, `--shadow-drag` (the ghost), `--shadow-callout`, with today's values; rings `--ring-suggested`, `--ring-focus`, `--ring-cutout`, with today's values.
3. **Components use roles only.** The token rule (`stylelint.arch.config.js`) allows, for `font-size` only `var(--text-…)`, for radii (shorthand and the four corners) only `var(--radius-…)`, `0`, `50%`, and for `box-shadow` only `var(--shadow-…)`, `var(--ring-…)`, `none`; `inherit` and `100%` as today. A step named in a component is refused. `QuickEntrySummary.vue`'s exception goes.
4. **A design test holds the roles to the steps** (`packages/ui/src/logic/design.test.ts`): every `--text-…` role's value is a `--type-…` step and every `--radius-…` role's a `--round-…` step; the type steps are whole pixels, ascending.

5. **Two copies folded** (found when the role names made them textually alike and the duplicate check counted them): the popover's surface (the right-click menu and the entry row's completion list: padding, background, border, radius, shadow, font, layer) is one class, `.popover`, each keeping its own width, place and text size (nothing visible changes); a screen's title (the view header, Help, Settings, the Trash) is one class, `.screen-title` (the display serif, `--text-screen-title`, 500, -0.01em), each screen keeping its margins; Help's and Settings' titles gain the tracking the other two had (the owner's choice after a render).

## Where this lives

`packages/ui/tokens.css` (steps and roles); `packages/ui/src/styles/app.css` (`.popover`, `.screen-title`, decision 5); every component's `<style>` and `apps/app/src/App.vue` name roles; `stylelint.arch.config.js` (decision 3), checked on a component that names a step and on one that names a role; `packages/ui/src/logic/design.test.ts` (decision 4). `docs/architecture.md` §1's "Colours, fonts, radii, sizes, shadows" row. `packages/ui/src/styles/reset.css` keeps its exemption (ADR 109). Searched for the token names this renames or removes (`--text-body`, `--text-input`, `--text-list`, `--text-source`, `--text-menu-key`, `--radius-switch`, `--shadow-menu`) in code, stories, tests and docs.

## Sync impact

None.

## Consequences

- Visible: the half sizes become whole (chips' counts, tags and dates 12.5 → 12, like the chip; crumbs, hints, Help's keys 12.5 → 12; menus 13.5 → 13; Help's lead 13.5 → 13; the detail pane's notes 14.5 → 14; Help's pane title 28 → 26; the Trash badge 9.5 → 10); controls' corners 7 → 8px; Settings' boxes and option lists 10 → 12px. Every snapshot is re-recorded by deleting it (pattern K: a token change isn't a component change, so ADR 110's `--update` doesn't see it).
- A recorded deviation from the Paper mocks (`docs/design`): their half sizes and their 28px pane title.
- A new size, radius or shadow is a role in `tokens.css` naming a step; a new step is a change to the scale, made deliberately.

## Revisit if

A role needs a size between two steps more than once (the scale is then missing a step), or the phone (Phase 5) needs its own scale.
