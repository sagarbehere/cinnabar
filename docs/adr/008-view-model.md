# 008. View = filter + layout + display + drop rules

- Status: accepted (by owner, 2026-09-27); amended by 074 (groupings allowed today); amended by ADR 100; amended by ADR 212 (proposed: grouping by a choice property)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

Board and Calendar layouts are non-goals for v1, but the data model must support them.

## Decision

A view is filter + layout + display + drop rules. The layout enum is extensible; v1 ships `list` only. `layout_opts` is validated against the layout.

## Consequences

Board and Calendar can be added later without a migration.

## Revisit if

—
