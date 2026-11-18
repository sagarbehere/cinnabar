# 209. A reinstalled native app starts as a fresh install: a phrase left in the keychain is forgotten

- Status: **accepted (by owner, 2026-11-15, in conversation)**: decision 1, "I choose option 1 if a user deletes the app. That's on them."; Q136, "Yes, the Mac should follow the same rule."; ADR 211 proposes to amend it (a storage cleared by iOS told apart from a reinstall)
- Date: 2026-11-15
- Amends: ADR 140 decision 4 (the webview's data cleared, the Keychain item kept), ADR 207 decision 3 (the phrase "survives deleting the app"); narrows B-22 to a joined device before its first sync

## Context

iOS keeps an app's Keychain items when the app is deleted. Since ADR 207 unit 4 the account's phrase is one of them ([SYNC-21]), while the database and the relay setting ([SYNC-19]) live in the app's own storage, which goes with the app. A reinstalled app therefore opened the old account with no data, no built-in views (a device seeds them only for an account it creates, §4 rule 4) and no relay, so it never synced back: neither a fresh install nor the old app (B-22; the Simulator, 2026-11-15). Two ways out were weighed with the owner: make a reinstall a fresh install, or keep the relay beside the phrase so the old account comes back by itself. The owner chose the first: deleting the app is the person's choice, and its data goes with it; a synced account is reached again by joining, as any new device does (the scanner, or the phrase and the relay, [UI-23]).

## Decision

1. **A native app that finds a phrase in the keychain but no storage of its own** (no local state of this install: the app deleted and installed again, or its data cleared) **forgets that phrase and starts as a fresh install**: it deletes the keychain item, creates a new account, seeds its built-in views, and opens on Today, as a first launch does ([UI-23]: a new account, no sync). The old account is reached again only by joining it.
2. **How "no storage of its own" is told**: a marker the app writes to its own storage (`localStorage`, which it reads before the phrase; the local state lives in the account's database, opened with it) whenever it keeps a phrase in the keychain. An install from before this decision has no marker yet: its database's files in the origin's storage show it is the same install, and it gets the marker then. A phrase with neither is a removed install's. Never inferred from an empty account, which a joined device also has before its first sync.
3. **The phrase moved out of `localStorage`** (ADR 140's move, `keychainPhrases`) is unchanged: it happens within one install's storage, which holds both.
4. **B-22 narrows** to a joined device before its first sync, which has a relay and fills as it syncs.
5. **The spec**: [SYNC-21] says a reinstall starts a new account, and that the old one is joined again like any device.

## The owner's answer

- **Q136:** the same on the Mac (deleting the Mac app, or clearing its webview's data, leaves the macOS Keychain item too): yes, one rule for every native app.

## Consequences

- No half-state: a reinstalled app is a fresh install, as the PWA is when its site data is cleared.
- Someone whose only device was the deleted app, and who kept no copy of the phrase, can't reach their synced data again: the owner's accepted cost.
- The Keychain item is deleted by the app itself, so no other app or device is involved.
- **What it can't tell apart** (review F6 of 5e1afb3): the trigger is "this install's storage is gone", not "the person deleted the app". Storage gone any other way (the OS clearing the webview's data under storage pressure, a Tauri upgrade moving where the webview keeps it) forgets the phrase too, where before it stayed readable (though, without the relay, the account didn't sync back either). B-155's spike checks whether iOS ever clears it; the Mac doesn't clear an app's data by itself.

## Where this lives

`apps/app/src/account-key.ts` (`keychainPhrases`: the marker, the forgetting), `apps/app/src-tauri/src/lib.rs` (a command to delete the item), `docs/spec/sync-security.md` [SYNC-21], ADR 207's *As built*; B-22's entry.

## Sync impact

None: a new account, as at a first install; the old account and its relay copy are untouched.

## Revisit if

People lose accounts this way often enough to want the reinstall to offer the old one back.
