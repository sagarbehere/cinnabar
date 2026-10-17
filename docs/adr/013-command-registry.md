# 013. Keyboard: a single command registry

- Status: accepted (by owner, 2026-09-27); amended by ADR 061 (`registry.run` returns the command's events); amended by ADR 064 (commands declare `screen` and `lingers`); amended by ADR 080 (undo builds its writes when it runs); amended by ADR 102
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

The app is keyboard-first; nothing may be mouse-only.

## Decision

A single command registry drives shortcuts, the ⌘K palette and menus. No UI element calls a mutation directly.

## Consequences

Every action has a keyboard path by construction. The keymap doc is generated from the registry.

## Revisit if

—
