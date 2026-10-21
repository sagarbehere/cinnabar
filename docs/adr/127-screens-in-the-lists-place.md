# 127. Screens in the list's place, the sidebar's right-click, and screen switches in the queue

- Status: **accepted (by owner, 2026-10-16, in conversation)**: the owner's answers to Q49 and Q50 in `docs/reviews/2026-10-16-decisions.md` (each the recommendation), with the mechanism the 2026-10-16 review's R-77, R-78 and R-80 set out. Built: decision 1 (R-77) and decision 2 (R-80), 2026-10-16; decisions 3–4 (R-78), 2026-10-17. OQ-23, raised by R-80's review, answered (a) by the owner, 2026-10-17.; amended by ADR 164 (Settings' "New view" and "Edit view…" are `view.new` and `view.edit`)
- Date: 2026-10-16
- Amends: ADR 053 decision 5 (names screen switches and the reads behind them as list state that goes through the queue); [UI-57]; ADR 069 / [PROP-24] (`property.create` picks its own key)

## Context

The 2026-10-16 review found three faces of one problem. "A screen takes the list's place" and "back to the list" were written six times, each clearing something different, so Filter syntax in the pane came back after Settings but not after the Trash (R-77). Store entry points that switch screens or read storage ran outside the queue, so a key queued behind a slow job saw a screen a later click had already switched, and two quick clicks on "New property" could pick the same key (R-78). A right-click on a sidebar view selected it without the click's path, so it changed the view behind Settings and replaced an editor with unsaved changes without asking (R-80).

## Decision

1. **Every screen ends everything that belongs to the list (Q49 (a)).** Settings, the view editor, Help and the Trash each end the entry row, the row editor, an open picker, the detail pane and Filter syntax in the pane. One `showScreen(screen, …)` in `apps/app/src/state/screens.ts` does it for every screen, and one `toList()` is every way back; nothing else assigns `state.screen`.
2. **A right-click on a sidebar view opens it as a click does, then shows its menu (Q50 (a)):** it closes Settings, Help or the Trash, and asks first when the view editor has changes ([UI-67]). `selectView` loses its own gate; every caller decides whether a screen goes first.
3. **Screen switches and the reads behind them go through the queue** (ADR 053 decision 5, now naming them): opening Settings, Help, the view editor (also from Settings → Views and the quick filter's "Save as view"), closing a screen, the quick filter's change of text, and the type-change preview. Pure UI flags stay synchronous, listed with their reasons in `docs/architecture.md`'s "Running work in order" row.
4. **`property.create` picks its own key** inside core's command, in its transaction ([PROP-24]), so the app passes none and two quick clicks make two properties with two keys.

## Sync impact

A synced refresh posts a job; with every screen switch in the queue, no action outside it races one.

## Consequences

- `screens.ts` owns every transition; a signature counts `state.screen =` outside it.
- [UI-57] says a right-click opens the view as a click does.
