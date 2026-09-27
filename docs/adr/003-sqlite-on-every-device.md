# 003. Storage: SQLite on every device

- Status: proposed
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; owner to mark accepted.

## Context

The app is offline-first and local-first. Every device holds the full dataset.

## Decision

Use SQLite on every device.

## Consequences

A mature engine; queries (filters, views, recursive hierarchy CTEs) are free. Plain columns plus one JSON column for custom properties. No derived data is ever synced.

## Revisit if

—
