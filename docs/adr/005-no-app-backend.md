# 005. No app backend

- Status: accepted (by owner, 2026-09-27); to be amended by ADR 214 if accepted (proposed: the relay sends sealed reminders)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

The app is local-first; each device holds the full dataset.

## Decision

No app backend. The server side is only the sync relay and the headless agent service.

## Consequences

No server-side business logic or API to maintain. All rules live in `packages/core` and run on every replica, including the agent.

## Revisit if

—
