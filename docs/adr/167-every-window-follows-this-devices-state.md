# 167. Every window of the app on a device follows what the device keeps (R-212, Q99)

- Status: **accepted (by owner's delegation, 2026-10-20)**, D26 of `docs/reviews/2026-10-20-delegated-decisions.md` (Q99 answered: two windows are meant to work)
- Date: 2026-10-21
- Amends: ADR 160 (a collapse writes one task's change; every window hears a change to what the device keeps)

## Context

A browser can open the web app in two windows or tabs on one account; Evolu runs them on one database through one worker, and the spec already describes them ([UI-73]'s "Another window", [UI-81], ADR 057's change from another window). Q99 asked whether that is meant to work; the review left it for Phase 5, but R-212 is part of Phase 4's exit.

Each window read what the device keeps (ADR 160) once, at open, and kept a copy: the relay and the pause (`openStorage`, then `state.sync`), the collapsed rows (`store.ts`, written back whole from the copy), the device's label (`ctx.device`) and the theme. The values are kept in Evolu's local-only `_ui` table, which keeps no history, so the change counter that tells a window about a change from elsewhere (ADR 057) never moves for them. So a collapse in one window dropped the other window's collapses, and a pause in one window closed only its own connection: Evolu keeps a relay's connection while any window uses it, so the device went on syncing while one window said *Paused*. Whether to connect was decided in two places (`storage.ts`, `state/sync.ts`).

## Decision

1. **Two windows of the app on one account are meant to work** (Q99), in a browser; the desktop app has one window.
2. **One rule decides the connection:** `connectionFor(sync)` (`packages/core/src/relay.ts`) is the relay to connect through, or null while local-only or paused. The app's connection only follows it (`follow(relay)`: connects, moves or closes when the relay differs from the one it uses, and does nothing otherwise).
3. **Every window hears a change to what the device keeps:** `LocalState.onChange(listener)` calls the listener when a kept value changes, made by this window or another (Evolu answers a query on `_ui` afresh in every window after any write). Each window then, in queued jobs (the sync module's for the sync value, the store's for the label and the theme), reads them again and follows them: the connection by decision 2, *Settings → Sync* and the status, the label its writes are signed with, the theme. Following writes nothing, so two windows can't echo each other.
4. **A collapse writes one task's change:** `setCollapsed(local, id, collapsed)` (`packages/core/src/local-state.ts`) reads the list as kept now, changes that task and writes it back, so another window's collapses stay. A window doesn't redraw another's collapses: which rows are open is what that window shows, until the app next opens. The last view is one value, so the window used last decides where the next launch opens.
5. **A join moves every window** (review F1 of 8dc2c0f): the account itself is the device's too. A browser keeps the phrase in `localStorage`, whose `storage` event reaches only the other windows, so another window that hears a new phrase kept reloads onto that account (`PhraseStore.onKept`), as the joining window does; without it, it would go on writing to, and syncing, the account the device left. The Mac app has one window and no such event.

## Where this lives

`packages/core/src/relay.ts` (`connectionFor`), `local-state.ts` (`setCollapsed`); `LocalState.onChange` (`packages/storage/src/adapter.ts`; the Evolu adapter, the memory one); the app's `storage.ts` (the connection; a join heard from another window), `account-key.ts` (`onKept`), `state/sync.ts` (`follow`, in a job of its own), `state/loading.ts` (`setExpanded`), `store.ts` (`followDevice`: the name and the theme); `packages/ui/src/logic/theme.ts` (`follow`). Spec: [DATA-13], [UI-78].

## Sync impact

None: local state never syncs ([DATA-13]). A pause in any window now closes the device's connection, as [UI-78] says.

## Consequences

A new value kept on the device that a window copies needs a line in the job that follows (decision 3). Two windows collapsing the same moment could still lose one collapse (a read and a write a few milliseconds apart); one person can't press in two windows at once.

## Revisit if

A collapsed row should follow across windows live, or the phone's app runs several windows.
