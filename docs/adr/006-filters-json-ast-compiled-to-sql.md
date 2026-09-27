# 006. Filters are a JSON AST compiled to SQL

- Status: accepted (by owner, 2026-09-27)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

Views need a real query language over tasks and custom properties, and drop/add rules need filters that can be inverted.

## Decision

Store filters as a JSON AST and compile them to parameterized SQL. SQLite evaluates them. A raw read-only SQL WHERE fragment is an escape hatch.

## Consequences

No custom evaluation engine. Filters stay invertible (except raw SQL, which is always uninvertible). The text syntax and the builder are views of the same AST.

## Revisit if

—
