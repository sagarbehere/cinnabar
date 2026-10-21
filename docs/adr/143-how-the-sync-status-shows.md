# 143. How the sync status shows: quiet when well, one status for every lost connection

- Status: **accepted (by owner, 2026-10-18, in conversation)**: of the options rendered, footer B (quiet when well), Settings layout 1 (the status as the first row); one status for offline, unreachable and refused; a 5-second wait; the status opens Settings → Sync; then, of three ways to fit the words beside the footer's icons, shorter words (A); decision 5 amended by ADR 145 (the switch first, Stop in a box); decision 1 amended 2026-10-21 by the owner's Q83 (`docs/reviews/2026-10-20-decisions.md`, chosen from renders): every state shown without words has its own shape
- Date: 2026-10-18
- Amends: ADR 137 decision 6 (offline is no longer its own status); ADR 142 decision 1 (its status covers being offline too)

## Context

ADR 137 decision 6 puts a dot in the sidebar's footer with words for synced, syncing, offline, paused and needs attention; ADR 142 made a refused account and an unreachable relay one status, since a browser can't tell them apart. Being offline can't be told from either at first: every one is a WebSocket that fails to connect, and Evolu reports all three as `Offline` (every relay disconnected), with the transport's error type and when it disconnected.

Evolu's advice for its status: show nothing while syncing or synced (an indicator that changes with every edit distracts, and a screen reader announces each change); a quiet line, in a live region that stays mounted, for being offline or an error; and perhaps a few seconds' wait before showing offline, since waking from sleep reconnects quickly. Three footers and two Settings layouts were rendered in the app's tokens for the owner to choose from.

## Decision

1. **The footer is quiet while all is well:** a dot alone while syncing, synced or local only; the dot and short words when the person needs to know something (the connection is lost, a problem, paused). The full words are the dot's tooltip and its accessible name. The short words fit beside the footer's three icons, about 95 pixels at the sidebar's width: "Can’t reach relay", "Relay full", "Update needed", "Changes refused", "Can’t store data", "Sync problem", "Change skipped" (rather than giving them a line of their own, or moving the icons up beside *New view*). Dots differ in shape as well as colour (filled while connected, a ring while not syncing on purpose), so colour is never the only cue.
   - **The dot's shapes** (Q83, R-182): a ring for local only and paused, a ring with a dot in it for syncing (not animated), a filled dot for synced and for a problem; colour adds the rest (accent, green, amber). The states shown without words differ by shape, so colour is never the only cue (`SYNC_DOT_SHAPE`, `packages/ui/src/logic/sync-dot.ts`).
2. **One status for every lost connection:** offline, the relay down, or refusing this account all read "Can’t reach the relay, or it refused this account" (short: "Can’t reach relay"). There is no separate *Offline*.
3. **It waits 5 seconds:** a connection lost for less reads as syncing.
4. **The status is a button:** a click, a tap, Enter, or *Sync status* in the palette opens Settings → Sync, where the full words are.
5. **Settings → Sync shows the status as its first row,** with what to check in the note under it, then the relay, then the owner id with *Copy* (ADR 137 decision 4).

## Where this lives

- The status as storage reads it: a type of storage's own (`SyncStatus`, `packages/storage/src/adapter.ts`), read from Evolu's `syncState` by `packages/storage/src/evolu/sync-status.ts`; no Evolu type leaves storage.
- What it says, and the wait: core, `packages/core/src/sync-status.ts` (the sync row of `docs/architecture.md` §1).
- The app's state and commands: `apps/app/src/state/sync.ts`, `packages/core/src/commands/sync.ts`; the dot in `Sidebar.vue`, the rows in `SettingsScreen.vue`.
- Spec: [UI-76] (the status), [UI-77] (Settings → Sync); [UI-03] points to them. Nothing implemented the old *Offline* words.

## Sync impact

None: it reads the sync engine's state and writes nothing.

## Consequences

- A person who is simply offline reads that the relay can't be reached, which is true; the words don't claim the relay refused.
- When Evolu keeps close codes (ADR 142 decision 2), a refusal can be told apart again; being offline could then be told apart by the browser's own network state.

## Revisit if

Evolu's sync state carries the close code, or people read the lost-connection words as an alarm when they are only offline.
