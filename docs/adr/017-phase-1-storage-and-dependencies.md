# 017. Phase 1 storage layer: plain-SQL tasks_v and new runtime dependencies

- Status: accepted (by owner, 2026-09-27); amended by ADR 059 (the `tasks_v` projection lives in core)
- Date: 2026-09-27

## Context

Phase 1 builds `packages/filter`, `packages/storage` and `packages/core` against an in-memory SQLite adapter (docs/phases.md). The brief describes `tasks_v` as "a Kysely builder (a CTE if `CREATE VIEW` isn't possible)" and names Kysely as indicative. Any new non-dev dependency needs an ADR (§17.3).

## Decision

1. **`tasks_v` is plain SQL**: a set of common table expressions (`tasksViewCtes(properties)` in `packages/storage/src/tasks-view.ts`) placed after `WITH RECURSIVE`. Filters compile to a WHERE clause over it. Plain SQL runs unchanged on the SQLite adapter and inside Evolu queries (Evolu accepts raw SQL through Kysely's `sql` template), whereas a Kysely builder would tie the projection to one query-builder instance per adapter.
2. **Physical column names** follow the spec, except the system columns, which use Evolu's names (`createdAt`, `updatedAt`, `isDeleted`); `tasks_v` renames them to `created_at` / `updated_at`. The same SQL then runs on both adapters.
3. **The SQLite adapter** (`@cinnabar/storage/sqlite`, Node only) generates ids exactly like Evolu (16 random bytes, or the first 16 bytes of SHA-256 for deterministic ids, base64url), so ids in tests, fixtures and exports match production.
4. **New runtime dependencies:**
   - `better-sqlite3` (MIT) in `packages/storage`, for the SQLite adapter (tests, fixtures, benchmarks, and the agent's native SQLite via `@evolu/nodejs`). Its install script is approved in `allowScripts`.
   - `fractional-indexing` (CC0) in `packages/core`, for sibling `order_key`s ([TREE-05]); named in the brief.
   - `peggy` stays a devDependency: the filter parser is generated and committed (`npm run gen`), so it has no runtime dependency.

## Consequences

- Adding or renaming a property changes the `tasks_v` SQL (one column per property), so the projection is rebuilt from the current property definitions for each query.
- Tasks whose parent chain loops appear in `tasks_v` with NULL `depth`, `root_id` and `ancestor_ids`, which is how the cycle repair ([TREE-09]) finds them. Chains deeper than 256 levels are treated the same way.
- `docs/spec/data-model.md` now describes `tasks_v` as SQL CTEs.

## Revisit if

Evolu can't run the CTE-based queries efficiently, or a query builder becomes necessary for another reason.
