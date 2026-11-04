# 194. The sync status says "Up to date since", from Evolu 8.27.1; no sync request when shown

- Status: accepted (by owner, 2026-11-04, in conversation)
- Date: 2026-11-04
- Amends: ADR 185 decision 3 ("Synced 5m ago" counts from the relay's last answer), ADR 189 decision 2 (a sync check when shown), [UI-76], [UI-77], [SYNC-24]

## Context

The sync status's time ("Synced 5m ago", [UI-76]) counts from a route's `lastReceivedAt`, the relay's last answer for this account. Evolu's heartbeat (8.26.0, #768) keeps a quiet connection alive without counting toward it, so a healthy, quiet device read "Synced 2h ago". ADR 189 decision 2 kept a sync request each time the app is shown again, so the time was fresh when someone looked, and we asked Evolu (#774) to expose the heartbeat's time.

Evolu's maintainer answered (#774, 2026-11-03): the heartbeat belongs to a connection all owners share, so it won't count toward an owner's time, and exposing it would send every tab a new sync state every 30 seconds per connection. `lastReceivedAt` isn't "synced as of": on a quiet connection it ages while all works. *Synced* already means the relay is connected and has nothing new. An app that shows a time should say "Up to date since" the newest `completeAt` of the routes that are `Complete` while *Synced*, which stays true however long the connection is quiet, and since when from the newest `disconnectedAt` while *Disconnected*; then no request is needed to keep a time fresh. Evolu's docs say the same (`Shared.d.ts`, the Sync status section). 8.27.1 also renames the *Offline* status *Disconnected* (a browser can't tell offline from the relay down) and checks each connection every 5 seconds instead of 30, so after a sleep a dead connection is noticed within about 5 seconds of waking.

## Decision

1. **Upgrade to `@evolu/common` 8.27.1** (the app, the web app and the relay together, as 8.26.0 was): Evolu's `Disconnected` is our *Can't reach the relay*, as its `Offline` was.
2. **While *Synced*, the time is "Up to date since <time>"**: the newest `completeAt` of this account's routes that are `Complete`. It is in the dot's tooltip and accessible name ("Synced. Up to date since 09:14.") and in Settings → Sync's note under *Status*; beside the dot, *Synced* still shows no words.
3. **While *Can't reach the relay*, the time is since when**: "Can’t reach the relay since 09:14, or it refused this account.", from the newest `disconnectedAt` of the connections. The status still waits 5 seconds before reading so ([UI-76]).
4. **The time is a clock time, not an age**: "09:14" today, "Tue 09:14" within the last six days, "28 Oct 09:14" before that (in the form of the app's other times, which is 24-hour everywhere today, `localTimeOfDay`: a 12-hour form would come for all of them at once). An age ("3d ago") read oddly after "since" and had to move on every minute.
5. **"Last synced 5m ago" goes** from the other states' words (*Syncing*, the problems): each says what is true now; *Syncing* needs no time, a problem's words say what stopped.
6. **No sync request when the app is shown again**: ADR 189 decision 2's check goes (`checkSync`, `sync-check.ts`, the storage adapter's `checkSync`). Nothing needs a fresh answer to keep the time true, and Evolu's own liveness (8.27.1's 5-second check after waking) replaces a dead connection. A route with a request out still reads *Syncing* (ADR 185 decision 2 stands).

## Where this lives

- `packages/storage/src/evolu/sync-status.ts` (`readSyncStatus`): *Synced*'s time from the `Complete` routes' newest `completeAt` (`answeredAt` goes), *lost*'s from `disconnectedAt` as now; `Offline` renamed `Disconnected`. `SyncStatus`'s `syncedAt` becomes `upToDateSince`, set only for *Synced*, so no other state can show a time it doesn't have.
- Core's sync status words (`packages/core/src/sync-status.ts`, the owner `docs/owners.md` names for [UI-76]; the app's `apps/app/src/state/sync-status.ts`): the full words with the time; a clock-time formatter beside the app's other time formats (`packages/ui/src/logic/format.ts`), unit-tested for today, this week, older.
- ADR 189's check when shown (`checkWhenShown`) and its wiring in `App.vue` go, with the adapter's `checkSync` and its tests; [SYNC-24]'s sentence on asking for a round when shown goes.
- Spec: [UI-76], [UI-77], [SYNC-24]. Tests naming them: `sync-status.test.ts` (storage), the sync words' tests (core), `tests/sync/` for the status over two replicas, the e2e tests of Settings → Sync.
- `infra/` relay: its Evolu version moves with the app's (`npm run deploy:relay`, B-105).

## Sync impact

Writes nothing. The relay and the app move to 8.27.1 together; 8.27.1 keeps 8.26.0's protocol version (1, `Protocol.js` in both), so a device not yet updated still syncs with the relay meanwhile.

## Consequences

- One request less each time the app is shown; the time never reads stale on a quiet device.
- The time can be days old on a device that edits nothing and receives nothing, which is true: it has been up to date since then.
- Repeat the owner's sleep tests on the iPhone after deploying (`docs/reviews/2026-11-03-evolu-768-and-heartbeat.md`).

## Revisit if

Evolu exposes when the relay was last heard from (the maintainer would add it for a *Disconnected* message on request), or a status time is wanted while *Syncing*.
