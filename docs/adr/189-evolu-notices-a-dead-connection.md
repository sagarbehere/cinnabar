# 189. Evolu notices a dead connection; the app's sync check goes

- Status: accepted (by owner's delegation, 2026-10-20; the choice by the owner, 2026-11-02, in conversation, recorded in B-100: upgrade to Evolu's answer to #768 and remove ADR 185's check entirely). Supersedes ADR 185's decisions 1 and 4; its decisions 2 and 3 stand.
- Date: 2026-11-03

## Context

ADR 185 added a sync check because Evolu's worker sent nothing while idle, so a connection that died without closing (a Mac asleep, a network changed) went unnoticed under a green dot. Its decision 4 asked Evolu for a fix (evoluhq/evolu#768). Evolu answered in `@evolu/common` 8.26.0, `@evolu/web` 3.7.0 and `@evolu/nodejs` 4.6.0. The relay sends an empty frame when a connection opens and after each ping (`createRelay`'s `pingInterval`, 30 seconds by default, never more than its heartbeat). The worker replaces a connection after a sleep of 5 seconds or more, after 2 to 2.5 minutes without a frame, or after a request it sent goes unanswered (`transportReplaced` in Evolu's console at debug level names the rule). The owner chose to take that and remove the app's own check (2026-11-02), rather than keep both.

## Decision

1. **Evolu 8.26.0** for the app (`@evolu/common` 8.26.0, `@evolu/web` 3.7.0, `@evolu/nodejs` 4.6.0) and for the relay (`infra/relay`). The relay keeps Evolu's default `pingInterval` (30 seconds). Cloudflare's tunnel keeps an idle WebSocket for about 100 seconds, so a frame every 30 seconds keeps it open.
2. **No sync check:** the app no longer asks for a sync round when it is shown again, when it comes back online, or every 5 minutes. `checkSync`, the app's `startSyncChecks` and `SYNC_CHECK_MS` go. ADR 185's decisions 1 and 4 are replaced by this.
3. ADR 185's decision 2 stays: a route with a request out reads *Syncing*, never *Synced*. Its decision 3 stays too: "Synced 5m ago" counts from the relay's last answer. With a frame every 30 seconds, a healthy device's "last answer" is never more than about 30 seconds old.

## Consequences

- No request from the app every 5 minutes. The relay's ping, at most every 30 seconds, is the liveness signal, and Evolu handles it.
- A dead connection is replaced within about 2.5 minutes while the app runs, and at once after a sleep of 5 seconds or more.
- B-76 (reconnect at once when the app is shown) isn't in 8.26.0: if a back-off delay still shows after a wake, tell Evolu.
- **The owner's check** (B-100): deploy the app and the relay, then put a Mac to sleep a few minutes, once on the same network and once changing Wi-Fi. After waking, the dot should leave *Synced* and sync again within about 30 seconds. If it doesn't, the check comes back (ADR 185's decision 1) and #768 is reopened.

## Where this lives

- `package.json`, `packages/storage/package.json`, `infra/relay/package.json`: the versions.
- Spec: [SYNC-24] (what the engine does), [UI-76] (the times, unchanged).
- Removed: the app's sync check and its test, `checkSync` (`packages/storage/src/evolu/open.ts`), `SYNC_CHECK_MS` (`packages/ui/src/logic/timing.ts`).

## Sync impact

None on stored data: the same sync protocol, one fewer request kind from the app.
