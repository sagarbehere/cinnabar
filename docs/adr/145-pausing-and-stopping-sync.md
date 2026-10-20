# 145. Pausing and stopping sync on a device: a switch, a box, one question

- Status: **accepted (by owner, 2026-10-19, in conversation)**: of the three layouts rendered, 3 (a switch, and Stop in a box); a pause lasts until resumed; Stop asks one question; then, since a switch next to "Stop syncing" reads as two ways to stop, Stop is named *Remove sync from this device* (of three names shown: Disconnect this device, Forget the relay, Remove sync), the switch keeping its name; decisions 2 and 3 amended by [160](160-device-local-state-has-one-catalogue-of-readers.md) (the relay and the pause one value)
- Date: 2026-10-19
- Amends: ADR 143 decision 5 (Settings → Sync's rows)

## Context

ADR 137 decision 7: *Pause sync* stops connecting until resumed, edits kept and sent later; *Stop syncing on this device* forgets the relay, the data stays. Three layouts for Settings → Sync were rendered in the app's tokens: buttons under the rows; *Pause* in the Status row and Stop in a box; a switch and Stop in a box.

## Decision

1. **A switch, "Sync on this device",** is Settings → Sync's first row: off is paused. *Pause sync* and *Resume sync* in the palette do the same.
2. **A pause lasts until resumed:** it is kept on the device (LocalState, never synced), so the app reopens paused and opens no connection.
3. **Stopping is *Remove sync from this device*,** in a box at the bottom of Settings → Sync, like Settings → Views' *Delete view*, and asks once: "Remove sync from this device?", *Cancel* focused, *Remove sync* (`R`) drawn as destructive. Its note says the data stays: "Forgets the relay. This device keeps its data; to sync again, set up sync." It forgets the relay and the pause; the data stays; *Set up sync…* is offered again.

## Where this lives

Core's `relay.ts` (the pause beside the relay, both this device's) and `sync-status.ts` (the words); the commands in `packages/core/src/commands/sync.ts`; the app's `apps/app/src/state/sync.ts` and `storage.ts` (the connection, stopped and started). Spec: [UI-78], [UI-79]; [UI-76] and [UI-77] name them.

## Sync impact

None: the relay and the pause are this device's own state; edits made while paused are stored as always and sent on resuming.

## Consequences

Turning sync back on after removing it needs the relay typed again (the phrase is still on the device).

## Revisit if

People expect a pause to end by itself.
