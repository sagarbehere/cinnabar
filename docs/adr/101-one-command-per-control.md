# 101. One command per control; commands for the theme and for closing the pane (R-19)

- Status: **proposed** (2026-10-13). Settled by the owner in conversation (2026-10-13): the Help icon's tooltip is "Help" with no key, and its click stays; the theme gets one command that opens a picker; the pane's × closes only the pane, with the tooltip "Close". Not yet seen by the owner: the command ids and titles, the picker's words, and when the commands are offered (decisions 2 and 3).
- Date: 2026-10-13
- Amends: [UI-62] ("Help (?)" becomes "Help"), [UI-22] (the theme has a command), [CMD-01]; follows `docs/reviews/2026-10-01-decisions.md` Q13 (a control's tooltip and its click come from one command id).

## Context

R-19 (the architecture review) found controls whose tooltip names one command while the click runs another: the header's View options shows `/` (`view.editFilter`) and runs `view.edit` (settled by Q13), and, found while starting R-19, the sidebar's Help icon shows `?` (`help.shortcuts`) and runs `help.open`. The detail pane's × shows Esc (`detail.close`), but Esc closes the innermost thing first, so the × can't simply run it. And the theme, a user action, has no command ([CMD-01]).

## Decision

1. **A control takes one command id**, from which it gets both its tooltip and its action: `CommandButton.vue` (ui), given `command` and `label`, shows `label (key)` from the registry ([UI-61]) and, clicked, runs that command through the app's injected runner. The header's View options and quick-filter buttons, the sidebar's Help, the panes' ×, Move to… and Delete use it. So View options reads "View options" and Help reads "Help", each without a key (their commands have none).
2. **The theme's command:** `settings.theme`, "Change theme…" in ⌘K, no key. It opens a picker titled "Theme" with three items, "Light", "Dark" and "Match system", the current one ticked; a pick runs the same command with the choice (a picker runs the command that opened it). Settings → General's theme control runs it with the choice it shows.
3. **Closing the pane:** `detail.hide`, "Close detail pane" in ⌘K while a pane is open, no key. The panes' × run it; it closes the pane and nothing else. Esc keeps `detail.close` ([CMD-28]).

## What makes each rule true

- Decision 1: `packages/ui/src/components/CommandButton.vue` (the only way a component pairs a tooltip with a command: signature `hint-with-command` flags `hint('…', '<command id>')` outside it); `tests/e2e/key-hints.spec.ts` ("View options", "Help"; [UI-61]).
- Decision 2: the command in `packages/core/src/commands/settings.ts` with a unit test (`packages/core/src/commands/commands.test.ts`); `tests/e2e/settings.spec.ts` (⌘K "Change theme…", pick Dark, the page is dark; Settings' control follows).
- Decision 3: the command in `packages/core/src/commands/defaults.ts` with a unit test; a new `tests/e2e/pane-close.spec.ts` (× closes the pane with the entry row open, which stays).

## Where this lives

[UI-62], [UI-22], new [CMD-49] (the theme) and [CMD-50] (closing the pane) in `docs/spec/`; `docs/architecture.md` §3 ("Show a key": a control's tooltip and click from one id); R-19's Status line.
