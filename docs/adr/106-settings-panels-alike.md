# 106. The Settings panels are spaced alike (R-26)

- Status: **accepted (by owner, 2026-10-14, in conversation)**: "unify", after renders of Tags and Properties today and on Views' values. Built (2026-10-14).
- Date: 2026-10-14

## Context

R-26's last CSS step drew Settings → Views', Tags' and Properties' lists and boxes once (`SettingsList.vue`, `SettingsBox.vue`), keeping each screen's differences so nothing visible changed. Compared rule by rule, the panels beside the lists differed in ways no spec or design note asks for:

| | Views | Tags | Properties |
|---|---|---|---|
| The list's top padding | 8px | 16px | 8px |
| The panel's top padding | 8px | 24px | 8px |
| The panel's width | at most 760px | at most 760px | no limit |
| Space between its sections | 20px | 20px | 18px |

## Decision

1. Every panel takes Views' values: the list and the panel start 8px down, the panel is at most 760px wide, its sections 20px apart.
2. One `SettingsPanel.vue` draws a panel (its eyebrow, its column, the title's type) for the three screens; each keeps only what is its own: Tags' title in the accent colour (a tag's name, as tags are shown elsewhere), Properties' title in a row with its usage, and its "Choose a property" note.

## Where this lives

`packages/ui/src/components/SettingsPanel.vue` (`eyebrow`, `label`; `:slotted(.title)`), its story; the title's size a role token with today's value (`--text-panel-title`, R-32 settles the scale). `docs/architecture.md` §1's row for the Settings screens' look names it. Tests: the Settings stories' snapshots, re-recorded (Tags' and Properties' change; Views' compared strictly, unchanged). [UI-58], [UI-65], [PROP-19] say nothing about spacing; no spec change.

## Sync impact

None.

## Revisit if

A screen's panel needs its own width or spacing for a reason of its own.
