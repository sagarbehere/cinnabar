# Two notes for Evolu (posted 2026-11-03: evoluhq/evolu#774, and a comment on #768, issuecomment-6597573220)

Drafted 2026-11-03 (the 78th session). The owner's choice: the #768 comment waits for the sleep test (after the deploy of
Evolu 8.26.0, B-100); the heartbeat request is an issue of its own, since #768 is closed as fixed. Post the issue first, so
the comment can link it.

## 1. A new issue: the heartbeat's time in the sync state

**Title:** Expose the relay heartbeat's time in the sync state (or count it toward `lastReceivedAt`)

Since 8.26.0 (#768) the relay sends an empty frame after each 30-second ping, and the worker uses it to replace a dead
connection. Thanks again for that. The heartbeat doesn't update a route's `lastReceivedAt`, though, so a healthy but idle
connection keeps the time of its last real exchange.

We show "Synced 5m ago" from `lastReceivedAt`. Without a request of our own, a quiet device that is fine reads "Synced 2h
ago", which looks stale. For now we send one `requestSync` whenever the app is shown again, so the time is fresh when
someone looks.

Could the sync state expose the last heartbeat's time per route, or could the heartbeat count toward `lastReceivedAt`?
Then an app could tell "connected and quiet" from "stale" without sending a request of its own.

## 2. The comment on #768, after the sleep test

Thanks for the quick fix, and for explaining the rules so clearly.

- The app is on `@evolu/common` 8.26.0 (`@evolu/web` 3.7.0), and our relay on `@evolu/nodejs` 4.6.0. The relay uses the default `pingInterval`. It sits behind a Cloudflare tunnel, which keeps an idle WebSocket open for about 100 seconds. The 5-minute `requestSync` timer is gone.
- **A connection that dies while awake:** we have a test that puts a proxy between WebKit and a real relay and stalls it, with no close and nothing passing either way. With the workaround removed, the worker replaced the connection on its own and synced again after about 2 minutes, as the `Idle` rule says.
- **Sleep, same network** (the Mac app, a WKWebView, 4½ and about 5 minutes asleep, `pmset` showing no dark wake): it synced by itself both times. The first time the dot went *Syncing*, then *Can't reach the relay*, and the change made meanwhile on another device arrived a little over 30 s after waking. The console showed two `WebSocket … failed: The network connection was lost`. The second time it was there at once. A Firefox tab on the same Mac had it at once both times. Our guess for the first: macOS keeps TCP keepalive active through sleep, so on the same network the dead socket looked open until your sleep check ran. A reconnect on wake (request 2) would have saved those ~30 s. We didn't have the console at debug level, so we can't name the rule.
- **Sleep, switching Wi-Fi** (6½ minutes asleep, the hotspot it slept on turned off): the change arrived as soon as it woke, on the home network. The dot stayed *Syncing* about 18 s, likely our one request on becoming visible waiting on the old connection, then went green.

So it works for us. Thanks again!

We keep one `requestSync` when the app is shown again, for the "Synced" time only: <link to issue 1>.
