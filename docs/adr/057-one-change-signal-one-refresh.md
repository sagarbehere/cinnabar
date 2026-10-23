# 057. One change signal from the adapter, one refresh, repairs in their own job

- Status: accepted (by owner, 2026-10-02, in conversation); amended by [159](159-the-store-is-built-in-layers-and-starts-as-a-job.md) (each module's refresh step; no coalescing); amended by ADR 181 (the start's repairs run in the job after it)
- Date: 2026-10-02
- Amends: ADR 053 (what follows a command inside its job: the refresh is started by the change signal, not by the command)

## Context

Findings R-46, R-23 and R-17 of `docs/reviews/2026-10-01-architecture-review.md`:
- **R-46.** The store learns that data changed by subscribing to `max(updatedAt)` of six tables and `count(*)` of tasks, compared as values. Evolu stamps a synced change with the time it was made, so a change made earlier on another device (offline, or with a clock behind) arrives below the maximum and nothing refreshes. `sidebar_group` isn't watched at all. **Measured 2026-10-02** on two Evolu replicas through the relay: a note made on the phone while offline reached the Mac and the signal didn't fire.
- **R-23.** Four refresh paths: the subscription, an explicit `refresh()` after every command (so each command refreshes twice), `loadOutline()` calls after some commands, and reloads per screen. Every refresh also runs repairs (`retireOldBuiltinViews`, `repairCycles`), so the read path writes.
- **R-17**, its adapter-contract part: the app queries Evolu's system columns for the signal, and core names `ownerId`, `createdAt` and `updatedAt` in `export.ts`.

What Evolu does, read in `@evolu/common` 8.11.0: every change it applies, made here or received, adds a row to `evolu_history` (it never deletes from it), so its largest `rowid` only grows. A subscribed query's listeners run in the same message that completes a local write, before the write's `onComplete` (`Evolu.js`, `OnPatchesByQuery`). Measured: `SELECT max(rowid) FROM evolu_history` fired for the earlier-stamped synced note, and costs ~0.02 ms.

## Decision

Settled with the owner in conversation, 2026-10-02:

1. **The adapter says that data changed: `StorageAdapter.onChange(listener)`**, driven by a counter, never by compared values. On Evolu it subscribes to `max(rowid)` of `evolu_history`. On the SQLite stand-in, it counts each write. `subscribe(query, …)` leaves the interface, and the app names no tables and no Evolu columns.
2. **The change signal is the one trigger for a refresh.** A command doesn't call `refresh()`. Its write makes the signal fire, and the refresh it causes runs once, in the job that made the change, so a key queued behind the command sees the new list. A change from elsewhere (sync, another window) refreshes in a job of its own. The extra `loadOutline()` calls and per-screen reloads after commands go; what a screen shows is reloaded by a step of the one refresh, chosen by the screen. One command → one refresh.
3. **Repairs run in `maintenance()`, a core function, in a job of their own, never inside a refresh.** It runs once at start, and in the job each change notification posts (one while one is waiting). That job then refreshes if the count moved since the last refresh. It checks first and writes only when something needs repair, as a system write that isn't on the undo stack. If it writes, the signal fires again and the next pass finds nothing to do. Its parts today: retiring old built-in views ([VIEW-02]) and repairing cycles ([TREE-09]). Q25, Q29 and Q32 add theirs later.
4. **The contract part of R-17:** `onChange` replaces `subscribe`. The adapter declares its own columns (`columns`: the ones only this device has, the ones the store manages, and which is the row's change time). Core takes them from there, so it names no Evolu column. A new ownership signature, `evolu-system-column`, keeps `ownerId`, `createdAt` and `updatedAt` out of core, filter, ui and the app. Moving `tasks_v` off the interface and the `LocalState` re-export are the next small unit.

### What makes each rule true

- **Rule 1:** `onChange` is the only change notification on `StorageAdapter`; the type has no `subscribe`. The contract test (`packages/storage/src/contract.test.ts`, both adapters) checks that a write fires it, and a sync test (`tests/sync/`) checks that a change made earlier on another replica fires it on this one.
- **"In the job that made the change" (rule 2):** the adapter contract says `onChange` fires before `mutate` resolves for this device's own writes. The contract test checks it on both adapters, so an Evolu upgrade that changes the order fails there. The store's change tracking lives in `apps/app/src/changes.ts`, with unit tests. It counts notifications. The end of a command's job refreshes if the count moved since the last refresh. A notification posts its own job only if none is waiting, and that job refreshes only if no refresh has caught up yet. So a burst of notifications (an import's batches, a sync batch) gives one repair check and at most one refresh, never one per notification.
- **Rule 3:** `refresh()` calls no writing function. `maintenance()` is the one caller of the repair functions. A core unit test checks that `maintenance()` on clean data calls no `mutate`, and one on broken data repairs it.
- **Rule 4:** the signature `evolu-system-column` (`scripts/arch/signatures.ts`, with its let-through and catch tests).

## Where this lives

- `packages/storage/src/adapter.ts`: `onChange`, `columns`; both adapters implement them.
- `packages/core/src/maintenance.ts`: `maintenance(ctx)`.
- `apps/app/src/changes.ts`: counting notifications and deciding when a job refreshes (unit tests); the store wires it.
- `docs/architecture.md` §1: "Knowing that data changed", "Refreshing" and "Repairs after sync or import" become built; §4 rule 4 says that `maintenance()` is the one writer at start-up, and only to repair.
- Spec: [SYNC-03] says the storage layer, not the app, tells that data changed, whatever the change's timestamp.
- E2E: `syncedChange` in `tests/e2e/support/device.ts` (support.ts until ADR 058) stops calling `refresh()`. It writes, then waits for the app's queue to go idle (the refresh job the signal posted), so the subscription path is the one tested.
- Searched for [SYNC-03] and [UI-53] in tests and code: the [UI-53] tests keep their assertions and go through the new `syncedChange`.

## Sync impact

What changes is when this device notices a synced change: now always, whatever its timestamp. Repairs write as before, at different moments: after a change instead of during every refresh. They are deterministic, so every device computes the same result (`docs/architecture.md` §4 rule 3).

## Consequences

- (2026-10-16, R-112) A command's `schema()` keeps core's contract, the current schema: the store reuses the last refresh's copy only while no change has come since that refresh (`ChangeTracker.upToDate`, `currentSchema` in `apps/app/src/state/commands.ts`), so a job queued before a synced rename doesn't decide from the old names. `loaded` stays what the screen last loaded.

- A change synced from a device whose clock is behind, or made offline earlier, now shows up.
- Each command refreshes once instead of twice; reading never writes.
- The counter depends on Evolu keeping `evolu_history` as an append-only rowid table. Evolu's own comment plans a more compact history, and an upgrade that changes it fails the contract test.

## Amended (2026-10-20, ADR 159)

The refresh's steps beyond the list are each module's own (`onRefresh`), not a list in the store; every refresh runs inside a job, the first one included, so `refresh` no longer coalesces calls that overlap.

## Revisit if

Evolu exposes its own change notification, or changes how it stores history.
