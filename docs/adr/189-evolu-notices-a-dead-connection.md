# 189. Evolu notices a dead connection; the app checks only when shown

- Status: accepted (by owner's delegation, 2026-10-20; the choice by the owner, 2026-11-02, in conversation, recorded in B-100: upgrade to Evolu's answer to #768 and remove ADR 185's check; decision 2 amended by the owner, 2026-11-03, in conversation: keep the check when shown, review F2 of b12ced5). Supersedes ADR 185's decisions 1 and 4; its decisions 2 and 3 stand.; decision 2 superseded by ADR 194 (2026-11-04: no sync request when shown)
- Date: 2026-11-03

## Context

ADR 185 added a sync check because Evolu's worker sent nothing while idle, so a connection that died without closing (a Mac asleep, a network changed) went unnoticed under a green dot. Its decision 4 asked Evolu for a fix (evoluhq/evolu#768). Evolu answered in `@evolu/common` 8.26.0, `@evolu/web` 3.7.0 and `@evolu/nodejs` 4.6.0. The relay sends an empty frame when a connection opens and after each ping (`createRelay`'s `pingInterval`, 30 seconds by default, never more than its heartbeat). The worker replaces a connection after a sleep of 5 seconds or more, after 2 to 2.5 minutes without a frame, or after a request it sent goes unanswered (`transportReplaced` in Evolu's console at debug level names the rule). The owner chose to take that and remove the app's own check (2026-11-02), rather than keep both.

## Decision

1. **Evolu 8.26.0** for the app (`@evolu/common` 8.26.0, `@evolu/web` 3.7.0, `@evolu/nodejs` 4.6.0) and for the relay (`infra/relay`). The relay keeps Evolu's default `pingInterval` (30 seconds). Cloudflare's tunnel keeps an idle WebSocket for about 100 seconds, so a frame every 30 seconds keeps it open.
2. **A sync check only when shown:** the app asks for a sync round (`checkSync`) when it is shown again (opened from the background, its window unhidden), never on a timer or when the browser comes back online. A Mac woken with the window on screen isn't "shown again": Evolu's new connection after the sleep makes its own round. `SYNC_CHECK_MS` and the online listener go. The check stays because Evolu's heartbeat keeps a connection alive without counting as an answer: a route's `lastReceivedAt` moves only with a real message, so with no request a quiet, healthy device read "Synced 2h ago" (review F2 of b12ced5). Checking when shown keeps the time fresh when the app comes back into view; a window left on screen on a quiet account still shows its time growing ("Synced 2h ago"), which the owner accepted over a timer. ADR 185's decisions 1 and 4 are replaced by this. If Evolu exposes the heartbeat's time (asked: evoluhq/evolu#774), the check can go.
3. ADR 185's decision 2 stays: a route with a request out reads *Syncing*, never *Synced*. Its decision 3 stays too: "Synced 5m ago" counts from the relay's last answer, which on a quiet device is the last check, made when the app was last shown.

## Consequences

- No request from the app every 5 minutes, only one each time it is shown again. The relay's ping, at most every 30 seconds, is the liveness signal, and Evolu handles it.
- A dead connection is replaced within about 2.5 minutes while the app runs, and at once after a sleep of 5 seconds or more.
- B-76 (reconnect at once when the app is shown) isn't in 8.26.0: if a back-off delay still shows after a wake, tell Evolu.
- **The owner's check** (B-100): deploy the app and the relay, then put a Mac to sleep a few minutes, once on the same network and once changing Wi-Fi. After waking, the dot should leave *Synced* and sync again within about 30 seconds. If it doesn't, the check comes back (ADR 185's decision 1) and #768 is reopened.

## Where this lives

- `package.json`, `packages/storage/package.json`, `infra/relay/package.json`: the versions.
- Spec: [SYNC-24] (what the engine does), [UI-76] (the times, unchanged).
- The check when shown: `apps/app/src/sync-check.ts` (`checkWhenShown`), started in `App.vue`; `checkSync` in `packages/storage/src/evolu/open.ts`. Removed: `SYNC_CHECK_MS` (`packages/ui/src/logic/timing.ts`) and the page's online listener.

## Sync impact

None on stored data: the same sync protocol; the app's request is the same kind, only rarer (when shown, not every 5 minutes).
