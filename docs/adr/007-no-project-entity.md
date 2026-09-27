# 007. No Project entity

- Status: proposed
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; owner to mark accepted.

## Context

Principle: one concept per job. Task is the only unit of work.

## Decision

There is no Project entity. A project is a task with children; its sidebar link is a view `under(task)`, created with "Pin as view".

## Consequences

One concept to model, store, sync and test. Hierarchy (arbitrary depth, cycle safety) carries the weight projects would otherwise carry.

## Revisit if

—
