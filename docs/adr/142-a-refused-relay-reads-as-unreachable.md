# 142. A refused account and an unreachable relay are one status, for now

- Status: **accepted (by owner, 2026-10-18, in conversation)**: one honest message, of the two shown (one message; the relay accepting and then closing); decision 1 amended by ADR 143 (being offline is the same status)
- Date: 2026-10-18
- Amends: ADR 137 decision 6 (the status's words name the cause)

## Context

ADR 137 decision 6 has the status dot's words name the cause, "The relay refused this account" among them. A browser's WebSocket doesn't give the page the HTTP status of a refused handshake (only an error and close 1006), and Evolu's sync state keeps only an error's type (`SyncTransportError`: `type`, `at`): a refusal and a relay that is down are both `WebSocketConnectError`. B-15 (the refusals now pass the tunnel whole, `infra/relay/refusals.ts`) helps a Node client, the README's checks and the logs, not the app.

The other way shown: the relay completes the upgrade for an owner it doesn't admit and closes at once, and the app reads "closed by the relay right after connecting" as refused. It would accept anyone's connection for a moment, and rest on a heuristic.

## Decision

1. **One status for both:** "Can't reach the relay, or it refused this account", with this account's owner id beside it in Settings → Sync (to check against the relay's list, ADR 137 decision 4).
2. **Ask Evolu** to keep a connection's close code and a failed handshake's reason in its sync state; when it does, the status names the cause again (decision 6 as written).

## Where this lives

The status's words, in core beside the status (with Settings → Sync and the dot, ADR 137 decision 6).

## Sync impact

None.

## Consequences

The person checks the relay's address and its list of owners themselves; the words say both.

## Revisit if

Evolu's sync state carries the close code or the handshake's status.
