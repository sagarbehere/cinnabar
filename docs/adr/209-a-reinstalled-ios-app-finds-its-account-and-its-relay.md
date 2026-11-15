# 209. A reinstalled iOS app finds its account and its relay, and says what it is waiting for

- Status: **proposed** (2026-11-15; found in ADR 207 unit 4's Simulator test, not yet shown to the owner)
- Date: 2026-11-15
- Amends: ADR 140 decision 4 (the webview's data cleared, the Keychain item kept), ADR 137 decision 2 (the relay a device setting); answers B-22

## Context

On iOS the Keychain keeps the account's phrase when the app is deleted ([SYNC-21], ADR 207 unit 4), and deleting and installing an app again is ordinary there. The relay, though, is kept in the app's own storage ([SYNC-19]), which goes with the app. So the app installed again opens the same account on an empty database, with no relay: it never syncs back, even an account that syncs; it has no built-in view, so no header, no + button, and no way to Settings → Sync but the palette from a keyboard (B-22; seen in the Simulator, 2026-11-15). A device seeds the built-in views only when it creates the account ([DATA-20]'s seeding, §4 rule 4), and must not seed an account that already has them elsewhere: deterministic ids would overwrite the person's edits of them with newer defaults.

The same empty state, briefly, is every joined device's before its first sync, and on the Mac a cleared webview's (ADR 140 decision 4).

## Decision

1. **The relay is kept beside the phrase** where the phrase is in a keychain (the Mac's, iOS's): the shell's Keychain item holds the account's sync settings too (the relay and whether sync is paused), written whenever they change; at open, a device whose own storage has no sync settings but whose keychain has them takes them from there. The local state stays the setting's home ([SYNC-19]); the keychain is its copy for a reinstall. In a browser nothing changes: the phrase and the relay live and go together.
2. **An account opened on an empty database says so** (B-22), in place of the list while no view has arrived, with Settings reachable:
   - with a relay: "Getting this account from <relay>…", the views shown as they arrive;
   - with none: "This account's data was kept only on this device, and went with the app." and two buttons: *Start a new account* (the erase, [CMD-53]) and *Join an account…* (the sync dialog, [UI-23]).
3. **No seeding** of an account this device didn't create (§4 rule 4 stands).
4. **The order**: before the iPhone's TestFlight build (ADR 207 unit 6), after the owner's answer to ADR 208's Q135 (the item's accessibility applies to the sync settings too).

## Questions for the owner

- **Q136:** the words of decision 2, and whether *Start a new account* asks first (it forgets an account that may still live on another device, if the person forgot it synced: it says "This device will start a new, empty account").
- **Q137:** whether a reinstall should instead offer the choice up front ("Open the account this iPhone had, or start a new one?"), a question only a reinstall asks, against ADR 139's no first-launch flow.

## Consequences

- A synced account comes back by itself after a reinstall; an unsynced one says plainly that its data is gone, with the two ways on.
- One more value in the Keychain item, and a migration of the item's shape (the phrase alone today).

## Where this lives

`apps/app/src-tauri/src/lib.rs` (the item), `apps/app/src/account-key.ts` and `storage.ts` (the sync settings' copy), core's empty-account words beside `account.ts`, the list's empty state; `docs/spec/sync-security.md` [SYNC-19], [SYNC-21]; `docs/spec/ui.md` (the empty account's screen).

## Sync impact

None: the sync settings are a device's own and never synced; the copy only restores what this device had.

## Revisit if

The owner prefers the reinstall question (Q137), or Evolu gains a way to tell an empty account from a new one.
