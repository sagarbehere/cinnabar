# 013. Keyboard: a single command registry

- Status: proposed
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; owner to mark accepted.

## Context

The app is keyboard-first; nothing may be mouse-only.

## Decision

A single command registry drives shortcuts, the ⌘K palette and menus. No UI element calls a mutation directly.

## Consequences

Every action has a keyboard path by construction. The keymap doc is generated from the registry.

## Revisit if

—
