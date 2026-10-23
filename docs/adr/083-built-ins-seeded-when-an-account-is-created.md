# 083. Built-in views are seeded when an account is created; only listed ones retire (R-45)

- Status: accepted (by owner, 2026-10-12, in conversation, after reading the overnight summary; R-45's canonical fix from the architecture review, and decision 3); amended by ADR 181 (the store seeds through `seedNewAccount` and repairs in the job after its start; tests seed and repair at once with core's `seedThenRepair`, R-249)
- Date: 2026-10-12
- Amends: ADR 032 (when built-ins are written, and which ones stop being built-in); [VIEW-02]

## Context

R-45. Read in the code on 2026-10-12:

- **Seeding on every start.** `ensureBuiltinViews` (`packages/core/src/views.ts`) runs on every start (`apps/app/src/store.ts`) and writes, with all its columns, every built-in row this database doesn't have. A device restored from the recovery phrase (Phase 4, [UI-23]) starts with an empty database, so it writes every built-in with a fresh timestamp before sync brings the account's rows, and those writes win over the owner's edits and deletions of Today and the others on every device. ADR 032's "a deletion sticks, also across devices" holds only once the row has synced. `docs/architecture.md` §4 rule 4 says nothing writes synced data at start-up.
- **Retiring by absence.** `retireOldBuiltinViews` (in `maintenance()`, ADR 057) sets `is_builtin: 0` on any built-in whose id isn't in this build's list. The Mac, the agent and a cached phone app will run different versions, so the oldest device demotes the built-ins a newer one added. ADR 032 considered only the other direction (an older built-in that a newer version dropped).
- The app creates an account when it opens without a stored recovery phrase (`openStorage` in `apps/app/src/storage.ts`); until onboarding ([UI-23], Phase 4) that is the first launch.

## Decision

1. **Seeding is an account-creation event.** The built-in views are written once, when this device creates a new account (`seedNewAccount`, `packages/core/src/views.ts`). What a device does when it opens an account is core's `startAccount(ctx, { created })` (`packages/core/src/maintenance.ts`): seed if this device created the account, then the repairs. The app passes `created` from `openStorage`, and keeps a new account's recovery phrase only after `startAccount` has run (`keep()`), so a first launch interrupted before seeding starts again as a new account instead of leaving one with no built-in views (review F1). Opening an existing account never writes them, and a restore (Phase 4) never will: an account with no built-ins yet hasn't synced yet.
2. **Only listed built-ins retire.** The views a version stopped shipping are an explicit list (`RETIRED_BUILTINS`: `this_week`, ADR 031). `maintenance()` makes those ordinary views, as before; a built-in whose key this version doesn't know is left alone, because a newer version made it.
3. **"Restore built-in views" also creates the ones this account never had** (decision 1 means a later version's new built-in isn't written by itself). It is a command the person chooses, one undo step, so a write is right there (§4 rule 4 is about start-up and refresh). [VIEW-02] says so.
4. The rule holds for any future seeded synced row (ADR 035's home time zone): written by an event the person causes, never at start-up.

### What makes each rule true

- Decision 1: `ensureBuiltinViews` is gone; in product code `seedNewAccount` has one caller, the store's start (`startJob`, since ADR 181), which calls it when `openStorage` says the account was `created`; tests and the seed datasets seed a new account through core's `seedThenRepair` (R-249). Tests: `tests/sync/builtins.test.ts` (A creates the account and edits and deletes built-ins while B is offline; B starts with `created: false`; after sync both have A's views; it fails when B seeds at start); `packages/core/src/maintenance.test.ts` (opening an account writes nothing; creating one writes the built-ins).
- Decision 2: `retireOldBuiltinViews` reads `RETIRED_BUILTINS`. Tests: `packages/core/src/maintenance.test.ts` (a built-in with an unknown key survives) and `packages/core/src/views.test.ts` (This week becomes ordinary).
- Decision 3: `restoreBuiltinViews` upserts the missing ones. Test: `packages/core/src/views.test.ts`; the command test in `commands.test.ts` keeps its checks.

## Where this lives

- `packages/core/src/views.ts` (`seedNewAccount`, `builtinViewRow`, `RETIRED_BUILTINS`, `retireOldBuiltinViews`), `packages/core/src/maintenance.ts` (`maintenance`), `packages/core/src/testing.ts` (`seedThenRepair`, for tests), `packages/core/src/operations/views.ts` (`restoreBuiltinViews`), `apps/app/src/storage.ts` (`created`), `apps/app/src/store.ts` (the start). The test seeds (`@cinnabar/core/seed`) and the test core seed a new account the same way.
- Spec: [VIEW-02] (`docs/spec/views.md`). Searched for [VIEW-02] and `ensureBuiltinViews` in tests and code: each caller is a test or seed that makes a new account, and calls `seedNewAccount`.

## Sync impact

The built-in rows are written once per account, by the device that creates it; every other device receives them. A device on an older version no longer demotes a newer version's built-ins.

## Consequences

- A built-in added by a later version appears in an existing account only through "Restore built-in views". If that becomes common, a version could offer it once (an event the person causes).
- Until onboarding exists, deleting the app's local data and starting again creates a new account (as today).

## Revisit if

Onboarding ([UI-23]) is built: its "create" and "restore" paths are where decision 1's two cases live.
