# 101. One command per control; commands for the theme and for closing the pane (R-19)

- Status: **accepted (by owner, 2026-10-13, in conversation)**. Settled first: the Help icon's tooltip is "Help" with no key, and its click stays; the theme gets one command that opens a picker; the pane's × closes only the pane, with the tooltip "Close". Then, from the details shown: the theme command is `settings.setTheme`; the system choice reads "Follow the system" in the picker and in Settings; the × runs `pane.close`, which closes whatever the side pane shows; every control that pairs a tooltip with a command moves onto `CommandButton` (option A), so the guard starts at zero.
- Date: 2026-10-13
- Amends: [UI-62] ("Help (?)" becomes "Help"), [UI-22] (the theme has a command), [UI-61] (a control's tooltip and click come from one command), [CMD-01]; ADR 060's check of the toast's Undo moves into `edit.undo`; follows `docs/reviews/2026-10-01-decisions.md` Q13 (a control's tooltip and its click come from one command id).

## Context

R-19 (the architecture review) found controls whose tooltip names one command while the click runs another: the header's View options shows `/` (`view.editFilter`) and runs `view.edit` (settled by Q13), and, found while starting R-19, the sidebar's Help icon shows `?` (`help.shortcuts`) and runs `help.open`. The detail pane's × shows Esc (`detail.close`), but Esc closes the innermost thing first, so the × can't simply run it; Filter syntax's pane × does the same. The sidebar's Settings icon writes its key out itself (`formatKeys('Mod+,')`), and the list's New task button asks `keyOf('task.new')`. And the theme, a user action, has no command ([CMD-01]).

Today about twenty controls call `hint(label, '<command id>')` for their tooltip and emit an event that the app turns into a command, so nothing ties the two ids together.

## Decision

1. **A control takes one command id**, from which it gets both its tooltip and its action: `CommandButton.vue` (ui), given `command` and `label`, shows `label (key)` from the registry ([UI-61]) and, clicked, runs that command through the runner the app injects (`RUN_COMMAND`). It also takes `args` (a pane's field passes its property key) and `row` (the row it belongs to: a list row's checkbox and chevron, a Trash row's Restore and Delete forever). A control with a `row` selects that row and runs the command on it, as those controls do today; its click doesn't reach the row. Every control that shows a command's key moves onto it: the header's View options, quick filter and "N selected"; the sidebar's Help, Trash and Settings; the list's New task; the checkbox and the chevron; the panes' fields, checkbox, Complete, Move to…, Delete and ×; the Trash's row buttons; the toast's Undo. So View options reads "View options" and Help reads "Help", each without a key (their commands have none).
2. **The toast's Undo runs `edit.undo` with the history's version it was shown for** (`{ version }`); the command undoes nothing if the history has moved on since. ADR 060's check, made by the app's `undoFromToast` at the job's turn, moves into the command, which runs at the same turn. The toast now goes when the undo has run (the history moved on, [UI-72]) rather than at the click; a second click in between carries the same version and undoes nothing more.
3. **The checkbox's click guard** ([CMD-33]: a same-spot click right after a row left is ignored) stays on the list's checkbox only, applied by the app's runner for a control that asks for it (`guard`).
4. **The theme's command:** `settings.setTheme`, "Change theme…" in ⌘K, no key, no undo step (the theme is this device's, [DATA-13]). Without a choice it opens a picker titled "Theme" with "Follow the system", "Light" and "Dark" (Settings' order), the current one ticked; a pick runs the same command with the choice (a picker runs the command that opened it). Settings → General's select runs it with its choice, and its words are the picker's: one list, `THEME_CHOICES` (`packages/ui/src/logic/theme.ts`).
5. **Closing the side pane:** `pane.close`, "Close side pane" in ⌘K while a pane is open (task details, several tasks, or Filter syntax), no key. Every pane's × runs it, with the tooltip "Close"; it closes the pane and nothing else (the selection and the quick filter stay; the entry row and the row editor end on any click elsewhere, [CMD-27]). Esc keeps `detail.close` ([CMD-28]).

## What makes each rule true

- Decision 1: `packages/ui/src/components/CommandButton.vue` is the one place a tooltip reads a command's key. `useKeyHint()` takes only a written-out key (`keys:…`, its type), so `hint('…', '<command id>')` doesn't type-check anywhere; the signature `hint-with-command` flags the other spelling, a command's key read by id outside it (`keyOf('<area>.…')`), and stands at zero. Tests: `tests/e2e/key-hints.spec.ts` ([UI-61]: "View options", "Help", "Settings (⌘,)" and the rest).
- Decision 2: `edit.undo` in `packages/core/src/commands/defaults.ts`, unit test in `packages/core/src/commands/commands.test.ts` (a version the history has left undoes nothing); `tests/e2e/toast.spec.ts` ([UI-72], unchanged, must pass).
- Decision 3: the runner's guard in `apps/app/src/controls.ts` with unit tests (`apps/app/src/controls.test.ts`); the [CMD-33] end-to-end tests, unchanged, must pass.
- Decision 4: the command in `packages/core/src/commands/settings.ts`, unit test in `commands.test.ts`; `tests/e2e/settings.spec.ts` (⌘K "Change theme…", pick Dark, the page is dark and Settings shows Dark).
- Decision 5: the command in `packages/core/src/commands/defaults.ts`, unit test in `commands.test.ts`; `tests/e2e/pane-close.spec.ts` (the × closes the pane and the quick filter and the selection stay; ⌘K "Close side pane"; Filter syntax's × too). The entry row and the row editor end on any click elsewhere ([CMD-27], [CMD-44]), the × included.

## Where this lives

[UI-61], [UI-62], [UI-22], new [CMD-49] (the theme) and [CMD-50] (closing the side pane) in `docs/spec/`; `docs/architecture.md` §1 (a row for controls) and §3 ("Show a key"); R-19's Status line.
