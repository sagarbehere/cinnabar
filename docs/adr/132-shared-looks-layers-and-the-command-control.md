# 132. Shared looks, named layers, one way to hide text, and every command control a `CommandButton`

- Status: the points the owner's answers settle are **accepted (by owner, 2026-10-16, in conversation)**: Q53 (a) (`trash.empty` is destroying, drawn as a `CommandButton`), Q54 (a) (Reka's `VisuallyHidden`; reversed while building on a fact the question got wrong, decision 3, **pending the owner's confirmation**, D6), Q55 option 1 after a render (a dialog's corner `--radius-box`, a pane's × padding 0), Q56 (a) (a toast draws below a modal) of `docs/reviews/2026-10-16-decisions.md`. The rest (decision 1's list of classes and components, decision 2's layer names and order, decision 5's guards) is the review's Canonical, **accepted (by owner's delegation, 2026-10-17)**: `docs/reviews/2026-10-17-delegated-decisions.md`, D5.
- Date: 2026-10-17
- Amends: ADR 111 (decision 5's two shared classes become a rule for every look, and `z-index` joins the token rule); ADR 101 decision 1 (its scope: every control that runs one command, not only one that shows a key); ADR 104 (its list of destroying commands gains `trash.empty`); [CMD-28], [UI-72] (a toast is below a modal)

## Context

The 2026-10-16 review found ADR 111 decision 5's rule (a look several components share is one class in `app.css`) applied to two looks while eleven more are copied, two of which have drifted (R-64): a dialog's corner and a pane's ×. "Visually hidden" is written three ways (R-65). The stacking order is numbers in six files, and the toast (50) draws above a modal question or picker (41), so a click reaches Undo while the modal holds every key (R-83). Three controls that run one command emit an id for `App.vue` to run, so their tooltip, look and run come from three places; `trash.empty` destroys every Trash row and isn't marked so (R-81).

## Decision

1. **A look several components share is one class in `packages/ui/src/styles/app.css`**, and markup that repeats with its accessibility attributes is one component (ADR 111 decision 5, for every look). The classes: `.section-label` (the small uppercase label), `.field-label` (a muted field label), `.pane-title`, `.panel-title`, `.icon-button` (a pane's or screen's ×, padding 0: Q55), `.nav-tab` (a screen's tabs: Settings' sections, Help's pages), `.tone-…` (a view's glyph, one per `ViewTone`, R-66), `.modal-overlay` and `.modal-dialog` (a modal's backdrop and surface; the surface's corner `--radius-box`: Q55; not `.overlay`, which the drag's layer already names in its own component), `.button-primary`, `.danger` (a destroying control's text, applied by `CommandButton` and `ConfirmButton` from the command's `danger`, never by a parent: ADR 104), `.list-item` and `.list-hint` (a highlighted item in a list and its hint); `.popover` covers the combobox's popover too, which so gains the popovers' shadow (D7). The components: `ScreenHeader` (a screen's header frame: the view, the Trash), `PaneHeader` (a pane's title and ×), `SettingsItem` (an item of a Settings list; it owns `aria-current`, which `SettingsList` relies on), the Builder's `ConditionRow`. A component keeps only what is its own (a width, a place, a margin).
2. **The stacking order is named layers in `tokens.css`**, in [CMD-28]'s order, lowest first: `--layer-popover` (menus, the completion list, the combobox's popover), `--layer-toast`, `--layer-overlay` and `--layer-dialog` (a modal's backdrop and surface: a modal holds every key, so it is above the toast too, Q56), `--layer-banner` (a storage fault, above everything the person can act on), `--layer-drag` and `--layer-drag-callout` (nothing else is open while dragging); inside one component's own stacking context, `--layer-under` (-1) and `--layer-over` (1). `z-index` takes only a `--layer-…` token (the token rule, `stylelint.arch.config.js`).
3. **Visually hidden text is one class, `.visually-hidden` in `app.css`** (amended while building, 2026-10-17, D6: Q54 chose Reka's `VisuallyHidden`, but it sets `aria-hidden="true"` in both of its modes, which would silence the chip's count and the entry row's live regions for screen readers): Chip's count, the entry row's two live regions and the two dialogs' titles use it; no other rule for it is written anywhere, and Reka's component isn't used.
4. **Every control that runs one command is a `CommandButton`** (ADR 101 decision 1, widened): the view's notice, the quick filter's "Syntax", the Trash's "Empty trash". `trash.empty` is `danger: true` (Q53), so it is drawn red like "Delete forever"; it is undoable, so it has no second step.
5. **Guards:** a test fails on a component's `<style>` that repeats a shared class's declarations (its fingerprint) outside `app.css`; stylelint refuses a `z-index` that isn't a layer; a signature refuses a hand-written "visually hidden" rule (`clip-path: inset(50%)`, `clip: rect(`) and Reka's `VisuallyHidden`; `commands.test.ts`' list of destroying commands includes `trash.empty`.

## Where this lives

`packages/ui/src/styles/app.css` and the new components in `packages/ui/src/components/`; `packages/ui/tokens.css` (layers); `stylelint.arch.config.js`; `packages/ui/src/logic/design.test.ts` (the fingerprints); `scripts/arch/signatures.ts`; `packages/core/src/commands/trash.ts`. `docs/architecture.md` §1's rows for colours and sizes, confirmations and the command control.

## Sync impact

None.

## Consequences

- Visible: the confirmation dialog's corners 8 → 12px; the Help pane's × loses its 4px padding; the toast is hidden behind an open question or picker; a popover (a menu, the completion list) draws below a toast, where it drew level with it (review F3 of `8304346`; nothing opens a popover over a modal); "Empty trash" is red. Nothing else changes, which the strict snapshots of each changed component show (ADR 103, ADR 110).
- A new shared look is added to `app.css` the first time a second component needs it.
