# 185. Sync notices a dead connection: a sync check when shown, online and every 5 minutes; "synced" from the relay's last answer

- Status: decisions 1 and 4 superseded by ADR 189 (2026-11-03: Evolu's worker notices a dead connection itself); decisions 2 and 3 accepted (by owner's delegation, 2026-10-20; the direction by the owner, 2026-10-31, in conversation: detect a dead connection on wake, when shown and online, rebuild it, no green while changes wait unanswered, "last synced" from the last exchange; the interval and the brief *Syncing* of a check are D89); decision 3 superseded by ADR 194 (2026-11-04: "Up to date since")
- Date: 2026-10-31

## Context

The owner's Mac app, opened on Oct 22, stopped syncing for three days under a green dot until it was restarted. Evolu 8.23's (and 8.24.1's) sync worker sends nothing while idle: a connection that dies without a close (a Mac asleep, a network changed) goes unnoticed until its next request, and "until then, changes from other devices stop arriving while routes still read complete" (`Shared.d.ts`, Liveness). It reconnects a socket on which a request has waited 90 seconds unanswered, and it notes that "a periodic empty request would notice it without waiting for the app to send", deferred upstream. `Evolu.requestSync(ownerId)` asks for a round through the owner's routes now. And "Synced 50m ago" counted from the last *complete* round (`completeAt`), not from the relay's last answer, so a healthy but quiet account read as long unsynced, and a stalled one as recently synced.

## Decision

1. **A sync check** (the connection's `check` in `apps/app/src/storage.ts`, storage's `checkSync`: `requestSync` for this account): when the page is shown again ([UI-90]), when the browser says it is back online, and every 5 minutes while the page is shown (`SYNC_CHECK_MS`); never while sync is off or paused. A check is a request: on a live connection the relay answers at once and nothing changes; on a dead one the request waits, and after Evolu's 90 seconds the connection is rebuilt.
2. **No green while a request waits:** a route with a request out reads *Syncing* (Evolu's own reading), so a check on a dead connection turns the dot from *Synced* to *Syncing*, then *Can't reach the relay* once the connection drops and stays down for 5 seconds ([UI-76]). A dead connection is found within about 90 seconds of the app being shown or coming online, and within about 6½ minutes while it stays shown (a Mac woken from sleep: its timers resume).
3. **"Synced 5m ago" and "Last synced" count from the relay's last answer** (the latest `lastReceivedAt` of any route, a full round's `completeAt` when none), not the last complete round. With the check, a healthy device reads at most about 5 minutes.
4. **Upstream** (sent at the owner's word, 2026-10-31: evoluhq/evolu#768): ask Evolu for the periodic empty request in the worker (its own deferral), and a reconnect-now (B-76). The check stays until Evolu does it.

## Consequences

- A check every 5 minutes while shown: a request of a few hundred bytes and its answer; none while hidden, so a phone in a pocket sends nothing.
- The dot shows *Syncing* for a check's round trip (tens of milliseconds on a live connection): accepted; *Syncing* already shows for every change from another device.
- B-76 (reconnect at once when shown) still waits for Evolu: a check on a connection already known lost waits out Evolu's back-off (at most 30 seconds).

## Where this lives

- `packages/storage/src/evolu/open.ts` (`checkSync`); `packages/storage/src/evolu/sync-status.ts` (`syncedAt`).
- `apps/app/src/sync-check.ts` (when to check: since ADR 189, each time the app is shown again, `checkWhenShown` on the page's `onShown`, with no timer; before it, `whileShown` every `SYNC_CHECK_MS`, both gone from it), started in `apps/app/src/App.vue`; the browser's online event through `apps/app/src/page-life.ts`.
- Spec: [SYNC-24] (the check), [UI-76] (the times).
- Tests: `timing.test.ts` (when: `whileShown`), `sync-check.test.ts` (the wiring), `sync-status.test.ts` (the time); `tests/chaos/browsers.spec.ts` (by hand, a real relay): a connection whose relay stops answering leaves *Synced* within Evolu's 90 seconds after a check, and syncs again once it answers.

## Sync impact

None on stored data: a request for a round Evolu already makes; no write.
