# 011. Relay on its own hostname with a Cloudflare Access Bypass policy

- Status: accepted (by owner, 2026-09-27)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

The VPS sits behind a Cloudflare tunnel with Access. Webview WebSockets can't carry Access headers.

## Decision

The relay sits on its own hostname behind the Cloudflare tunnel with an Access *Bypass* policy (plus a WAF rate limit). Everything else stays behind Access.

## Consequences

The app can reach the relay; the relay only sees ciphertext. WebSockets need keepalive or reconnect because Cloudflare drops idle connections (verified in Phase 4).

## Revisit if

—
