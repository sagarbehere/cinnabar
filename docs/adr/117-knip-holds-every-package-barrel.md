# 117. knip holds core's, filter's and storage's exports, as it holds ui's

- Status: **accepted (by owner, 2026-10-15, in conversation)**: the proposal in `docs/progress.md` (the same guard as ADR 116 decision 4 for core, filter and storage, each trimmed first), "yes, one package per unit". Not built yet.
- Date: 2026-10-15
- Amends: none (extends ADR 116 decision 4 to the other packages)

## Context

knip counts a workspace's entry files (its barrels, `src/index.ts`, `src/testing.ts`) as public surface and doesn't report what they export, unless `includeEntryExports` is on. ADR 116 turned it on for `packages/ui`; trimming ui's barrels found 17 declarations nothing imported and a second copy of core's `DropPlacement`. Measured on 2026-10-15 (`knip --include-entry-exports`): exports nothing uses at all, 23 in core, 16 in filter, 3 in storage. R-33's `SYSTEM_COLUMNS` hid behind storage's barrel this way.

## Decision

1. **`includeEntryExports` is on for `packages/core`, `packages/filter` and `packages/storage`**, each at zero, so `arch:check` counts a new unused export there (`unused/exports`, `unused/types`).
2. **One package per unit**, each its own reviewed commit: its barrels trimmed to what other workspaces and tests import, file-local names unexported, dead code removed once a probe shows nothing reaches it, and a search for a copy of each name in the other packages (as ui's `DropPlacement`).
3. An export that a tool loads by name, if one turns up, is exempt in `knip.jsonc` with its reason (as ui's Histoire files), never by a tag in the code (`docs/architecture.md` §7: knip has no local exceptions).

## Built

(As each unit lands: what in the code makes it true, and the test file.)

## Where this lives

`knip.jsonc` (the `packages/*` workspace, or one entry per package), the three packages' barrels, `docs/architecture.md` §6.

## Sync impact

None.

## Consequences

Every package's exports are held the same way; an export added for a caller that never comes is counted.

## Revisit if

A package gains outside users (the agent, a phone app) that import from it without living in this repo.
