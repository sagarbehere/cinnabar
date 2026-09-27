# 009. Details in a right-hand pane; inline edit only for the title

- Status: accepted (by owner, 2026-09-27)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

Inline expansion caused reflow and focus bugs in the previous attempt.

## Decision

Details open in a right-hand pane on desktop and full screen on phone. Only the title is edited inline.

## Consequences

Stable list layout and simpler focus management; keyboard flows open and close the pane (Space / Esc).

## Revisit if

—
