# 117. knip holds core's, filter's and storage's exports, as it holds ui's

- Status: **accepted (by owner, 2026-10-15, in conversation)**: the proposal in `docs/progress.md` (the same guard as ADR 116 decision 4 for core, filter and storage, each trimmed first), "yes, one package per unit". Decision 3's exemption for `app-info.ts` is the owner's answer to Q57 (`docs/reviews/2026-10-16-decisions.md`, 2026-10-16, in conversation). Built for core (2026-10-16); filter and storage to come.
- Date: 2026-10-15
- Amends: none (extends ADR 116 decision 4 to the other packages)

## Context

knip counts a workspace's entry files (its barrels, `src/index.ts`, `src/testing.ts`) as public surface and doesn't report what they export, unless `includeEntryExports` is on. ADR 116 turned it on for `packages/ui`; trimming ui's barrels found 17 declarations nothing imported and a second copy of core's `DropPlacement`. Measured on 2026-10-15 (`knip --include-entry-exports`): exports nothing uses at all, 23 in core, 16 in filter, 3 in storage. R-33's `SYSTEM_COLUMNS` hid behind storage's barrel this way.

## Decision

1. **`includeEntryExports` is on for `packages/core`, `packages/filter` and `packages/storage`**, each at zero, so `arch:check` counts a new unused export there (`unused/exports`, `unused/types`).
2. **One package per unit**, each its own reviewed commit: its barrels trimmed to what other workspaces and tests import, file-local names unexported, dead code removed once a probe shows nothing reaches it, and a search for a copy of each name in the other packages (as ui's `DropPlacement`).
3. An export that a tool loads by name, if one turns up, is exempt in `knip.jsonc` with its reason (as ui's Histoire files), never by a tag in the code (`docs/architecture.md` §7: knip has no local exceptions). So is a permanent identifier kept for a caller that is planned and named: core's `MCP_SERVER_NAME` and `AGENT_SYSTEM_USER` (ADR 027, ADR 029), which the agent reads in Phase 4 (the owner, Q57, 2026-10-16). knip exempts by file only, so `src/app-info.ts` is exempt whole: a later unused export there isn't counted either, a blind spot named here and in `knip.jsonc`.

## Built

- **core** (this unit's commit): `packages/core/src/index.ts` names, module by module, the 166 names other workspaces import from `@cinnabar/core` (apps, ui, tests, and `scripts/docs-gen/keyboard.ts` by relative path), in place of 52 `export *` lines; a script listed the imports by their syntax trees and mapped each name to its declaring module with the type checker (the 2026-10-15 count of 168 was by hand). Twelve modules are no longer reached from it (the operations, `tx`, `ordering`, `settings`, `export`, `cycles`): the app reaches the operations only through the commands. `knip.jsonc` has a `packages/core` workspace with `includeEntryExports: true` (package.json's exports are its entries; `src/**/*.test.ts` added). knip then named 19: 15 lost their `export`, each read in its own file (`CommandError`, `KeyBinding`, `keptText`, `ShortcutRow`, `Logger`, `HelpRow`, `layoutOutline`, `explicitChanges`, `repairContext`, `viewsUsing`, `UNKNOWN_OPTION`, `defaultChips`, `INBOX_SORT`, `decodeView`, `Layout`); `TODAY` (`src/testing.ts`) is gone, a second name for filter's `FIXTURE_TODAY`, which `testClock` now reads; the seed barrel no longer re-exports `LargeOptions` and `SeedTask` (their modules use them); `tasks.ts` no longer re-exports filter's `Status` (ADR 113: it is filter's; nothing took it from core). Nothing needed deleting, so no probe of dead code; no copy of these names in the other packages (searched by name and, for `Layout`, `CommandError` and the four interfaces, by shape). Seen on the way, not changed: `CommandError`'s "isn't available right now" is worded for the person, but only a `CoreError`'s words reach a toast ([UI-73], `apps/app/src/errors.ts`), and the 95 literal `'2026-09-27'` in tests are R-103's. Run on cases first: an unused `PROBE_UNUSED` in `plural.ts` and `keyBetween` put back in the barrel were both reported by knip, and `arch:check` failed on the first (`unused/exports in packages/core/src/plural.ts: 1 (baseline 0)`); the whole repo's knip report is unchanged from HEAD's. `docs/architecture.md` §6 names the setting.

## Where this lives

`knip.jsonc` (one workspace per package: `packages/core` now; filter and storage still under `packages/*` until their units), the three packages' barrels (`packages/core/src/index.ts`, `packages/core/src/seed/index.ts`), `docs/architecture.md` §6. The guard is `arch:check`'s knip count (`unused/exports`, `unused/types`).

## Sync impact

None.

## Consequences

Every package's exports are held the same way; an export added for a caller that never comes is counted.

## Revisit if

A package gains outside users (the agent, a phone app) that import from it without living in this repo.
