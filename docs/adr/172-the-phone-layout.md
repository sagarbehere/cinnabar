# 172. The phone layout: the same components, stacked as full screens by the shell

- Status: accepted (by owner, 2026-10-22, in conversation: Q91 option 1 and Part 2's table of `docs/reviews/2026-10-22-phase-5-decisions.md`, "every recommendation here is accepted"); the details below the choice (the width, the stack's history, the tokens' values, the size rule) accepted (by owner's delegation, 2026-10-20), D38, D41; amended by ADR 193 (the view's header: one bar and a date line, no filter pill); amended by ADR 237 if the owner accepts it (proposed, 2026-11-28: decision 4: the phone's screen title and edges)
- Date: 2026-10-22

## Context

The web app installed on the iPhone ([UI-39], ADR 016) opens the desktop window: a 248px sidebar, the list and a 408px pane on a 390px screen. The phone's spec was five lines ([UI-24]–[UI-27], [UI-32]) written before every Phase 4 screen. The owner chose one set of components, arranged for the phone by the shell, over phone components of their own (Q91): a second copy of each screen's wiring is the duplicate-concept class that made up 15 of the last architecture review's findings (R-204).

## Decision

1. **One media query decides the arrangement.** The app is in its phone arrangement on a screen narrower than 600 CSS pixels, or shorter than 500 with a coarse main pointer: an iPhone upright (at most 440 wide) or sideways (at most 440 tall, though 667 to 956 wide); otherwise in the desktop's, an iPad's upright and sideways included (at least 744 by 1024). The two numbers are tokens (`--phone-max-width`, `--phone-max-height` in `packages/ui/tokens.css`), read by `packages/ui/src/logic/tokens.ts` for the shell's `matchMedia`; no component asks the size again.
2. **On the phone, screens stack**, each full screen: the views ([UI-83]), a view's list ([UI-24]), a task ([UI-84]); Settings, Help, the Trash and the view editor as on the desktop ([UI-87]), each over the screen it was opened from. The stack is the app's screen state (`apps/app/src/state/screens.ts`, extended): the desktop's `screen` is the stack's top there, so a command that shows a screen does so on both.
3. **Back is one action.** "‹" at a screen's top left, the browser's back and iOS's edge swipe all close the innermost thing open, in Esc's order ([CMD-28], `closeInnermost`): a menu, a sheet or dialog, the top screen, then the selection mode ([UI-87]; amended 2026-10-30, R-294: *More*'s screen, opened in the mode, closes back to it, as [UI-85] says). Each of those, a pushed screen included, adds a history entry when it opens (`history.pushState`) and removes it when it closes another way, so the system's gestures reach the same action; "‹" calls `history.back()`, and Esc closes it as on the desktop. The views screen, the stack's bottom, adds none: in the installed app Back there does nothing, in a Safari tab the browser's back leaves the page, as on any site. Leaving the view editor with changes asks first, as [UI-67] does on the desktop.
4. **A component's own layout follows its width** by a container query, as TaskList's rows already do at 560px ([UI-56]); never by a second component. The phone's sizes are tokens: `--row-h-phone` (46px), `--indent-phone` (16px: depth 8 at the desktop's 28px would take 224px of a 390px screen), `--hit-min` (44px), the title's phone size. **Every length a size takes comes from a token** (`width`, `height` and their `min-`/`max-`), as CLAUDE.md says of sizes: the stylelint rule `stylelint/declaration-property-unit-allowed-list` in `stylelint.arch.config.js` allows them only relative units (`%`, `fr`, `vw`/`vh` and their `d`/`s`/`l` forms, `lh`), so `248px` or `calc(var(--row-h) - 4px)` in a component is a violation and `var(--sidebar-w)` isn't. Its 99 violations in 41 files on 2026-10-22 are taken into the baseline by `arch:check --raise` citing this ADR, and fall as each size moves to a token: the layout's widths first (`--sidebar-w`, `--pane-w`, `--settings-list-w`, `--editor-side-w`), then each screen's as it is made to work at 390px (R-204's migration, D41).
5. **Dialogs become full-width sheets** from the bottom on the phone, with the same contents; safe-area insets keep them, the toast and the banners clear of the home indicator ([UI-88]).
6. **Export hands its file to the share sheet** on a touch device (`pointer: coarse`) whose browser offers to share files (`navigator.canShare({ files })`), so the iPhone saves it to Files, AirDrop or Mail; everywhere else, a desktop browser that could share included, it downloads as today (Q98, [UI-91]): a desktop's share sheet has no place to save a file. One owner chooses, the app's `download` host; the export's content is unchanged ([EXP-01]).

## Where this lives

- `packages/ui/tokens.css`, `packages/ui/src/logic/tokens.ts`: the width and the phone's tokens.
- The shell (`packages/ui/src/components/AppShell.vue`, placed by `apps/app/src/App.vue`): which arrangement; `apps/app/src/state/screens.ts`: the stack, its history entries, Back. A new row in `docs/architecture.md` §1 when it is built ("the phone's screens and Back").
- `apps/app/src/` (the `download` host the store is given): the share sheet or the download.
- Spec: [UI-24] and [UI-32] rewritten; [UI-83], [UI-84], [UI-87], [UI-88] and [UI-91] new. The desktop's layout ([UI-03]–[UI-05]) is unchanged.

### Amendment, 2026-10-23 (by owner's delegation, D64)

As built (review F4 of f58b171): the stack is its own module beside the screens' owner, `apps/app/src/state/phone-stack.ts` (`createScreens` is at its size limit), with its base (`phoneBase`) in the app state; `openView` brings the list forward, and so does anything of the list's that opens (the entry row, the quick filter, the row editor), watched in the stack's module. The task's screen is the side pane's, as its owner (`panes.ts`) says, so Help's pane shows there too. The arrangement is read at run time from the page's computed tokens (`apps/app/src/arrangement.ts`, its one `matchMedia`); `packages/ui/src/logic/tokens.ts` reads the CSS text for the build and its tests, not the running page. What commands, keys and the focus act on is one fact beside the stack, `shownScreen` (the views screen over a list not shown, as a screen in the list's place), read by `pinTarget`, the commands' context, `takesKey` and the list's focus (R-253).

Back (S1b, D67): the command `app.back`; its history entries are counted from the state (`backDepth`, `apps/app/src/state/phone-history.ts`: the list over the views screen, each overlay open, Settings under an editor opened from it, an open "⋯" menu) and kept in step after each change by `syncHistory`, through a host the store is given (`apps/app/src/history.ts`, the one place that touches `window.history`). Every menu's open state is the store's (`state.menu`: a task's screen's "⋯", a row's, the sidebar's or the views screen's, a Trash row's; B-67, D77), so Back closes them.

The phone's sizes (decision 4): `arrangement.ts` marks the root (`data-arrangement`), and `tokens.css` gives the phone's arrangement its tokens there (`--row-h` from `--row-h-phone`, `--indent` from `--indent-phone`, `--text-screen-title` from `--type-11`, a step of 36px as the mock, with 38px `--type-12` (ADR 111's scale; one lower each before ADR 193's 21px step) (ADR 111's scale); the field roles, `--text-field`, `--text-field-ui` and `--text-field-phrase`, never under `--field-text-min`, 16px, [UI-32]; D70, R-260: the other roles follow the text size), so no component asks the size or names a phone token.

Dialogs as sheets (decision 5, D71): `.modal-dialog` (`packages/ui/src/styles/app.css`) is every modal's place in both arrangements, each dialog saying only how far down and, if not the usual, its width and padding; the phone's arrangement makes it a sheet there. The page covers the screen (`viewport-fit=cover`) and keeps inside the safe-area insets (`--safe-…`): `#app` padded by them, the banners under the top one, the toasts and the sheets above the bottom one. A sheet stands on the on-screen keyboard (`--keyboard-inset`, kept from the visual viewport by `apps/app/src/keyboard.ts`). On the phone, buttons, fields, a list's items and the calendar's days are `--hit-min` tall by tokens ([UI-32]). A task row's lead on the phone is wider by tokens (`--row-gutter`, `--row-box`), so its chevron's and its checkbox's press areas are each 45px across and neither covers the other; a row's tag chips are text there (D79).

## Amendment, 2026-10-31: sizes follow the finger (OQ-27)

Accepted (by owner, 2026-10-26, in conversation: OQ-27, "yes, a unit for it"). D38 kept an iPad's desktop arrangement at the desktop's sizes, so a finger met 32px controls there. Now the sizes for a finger ([UI-32]: the controls' heights, `--press-min`, the calendar's days, the quick filter's bar, a list's rows and their press boxes, the fields' least text size) follow a coarse main pointer in either arrangement: `apps/app/src/arrangement.ts` marks the root `data-pointer="coarse"` from `(pointer: coarse)`, and `packages/ui/tokens.css` gives `[data-arrangement='phone']` and `[data-pointer='coarse']` the finger's sizes in one rule; the phone's layout (its indent, its screen titles, the toasts above the round +) stays the phone arrangement's alone. Long-press already does what a right-click does on any touch screen (`ContextMenu`, [UI-50]). The controls the desktop's arrangement alone draws at a fixed size (the sidebar's links and quick find, the header's buttons, the filter pill, a pane's close) don't follow yet, and row tags stay links there: B-78 (review F1 of 1e6aabf). An iPad arrangement of its own only if the owner's check finds the desktop's too cramped (the iPad mini upright, 744px, included).

## Sync impact

None: it arranges what is drawn. The last view (`LAST_VIEW`, [DATA-13]) is this device's, as on the desktop.

## Consequences

- Every component must work at 390px; the stories and snapshots render it at both widths (ADR 174).
- Code that reads `state.screen` reads the stack's top; the stack is one more state to test (store tests).

## Revisit if

The phone needs a screen whose content has no desktop counterpart, or an iPad's arrangement needs its own (a third width).

## Amendment, 2026-11-02: what a press means follows the finger (D96, R-316)

The arrangement decides the layout (screens, sheets, the bar's place, the indent); the main pointer decides what a press means, with the arrangement: `touchFirst` (ADR 173's amendment of the same day). The floating + and the header's *New task* read it too, so `phone || finger` is written once.
