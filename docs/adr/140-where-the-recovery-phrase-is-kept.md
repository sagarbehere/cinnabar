# 140. Where the recovery phrase is kept, and what joining leaves behind

- Status: **accepted (by owner, 2026-10-18, in conversation)**: decisions 1–4 as written; after review F1 of d7a23543, one Keychain item per origin and decision 4 (also the owner's, in conversation); what a join carries amended by [160](160-device-local-state-has-one-catalogue-of-readers.md) (each value through its reader; the joined account unpaused); amended by ADR 207 (the phrase in the iOS Keychain); decision 4 to be amended by ADR 209 (proposed: the relay kept beside the phrase in the keychain)
- Date: 2026-10-18
- Amends: ADR 139 decision 3 (joining replaces this device's account, whose database stays on disk until Evolu can delete it)

## Context

Evolu leaves keeping the account's phrase to the app: it needs the phrase when it opens, to derive the owner and so the name of the account's database (`${appName}-${id}`: one database per account). Since ADR 083 the app keeps it in the webview's `localStorage` (`cinnabar:owner`, `apps/app/src/storage.ts`), meant to last until onboarding. In the Mac app that is a plain file in the webview's data; the macOS Keychain keeps secrets encrypted, unlocked with the login.

A browser has no safer place than its origin's storage: OPFS, which holds the database, `localStorage` and IndexedDB are cleared together ("Clear site data") and evicted together (Safari's 7-day rule for a site used in a tab), so moving the phrase between them gains nothing (OQ-19).

Joining another account (ADR 139 decision 2) opens that account's own database. Evolu's `deleteDatabase` is a stub in 8.23 (it throws "todo"), and its pooled OPFS files can't be removed safely from outside.

## Decision

1. **The Mac app keeps the phrase in the macOS Keychain**, through two commands of the app's own (`keyring` crate): one item per origin of the webview under the bundle identifier, since each origin has its own database (the built app's `tauri://localhost`, `tauri dev`'s server). On the first launch of a build with the Keychain, a phrase in `localStorage` moves to the Keychain and is removed from `localStorage` only after the Keychain returns it; a phrase there that differs from the Keychain's is an error at launch, never one silently chosen.
2. **The web build keeps it in `localStorage`**, as now.
3. **Joining replaces this device's account; its database stays on disk, unreachable** (its phrase is forgotten) until Evolu can delete a database (B-21). *Export first* (ADR 139 decision 3) is the way to keep its tasks.
4. **The webview's data cleared, the Keychain item kept:** the app opens that account on an empty database, as a device that joined does before its first sync: with sync on, the relay sends everything back; without, the account is empty, with no built-in views until B-22.

## Where this lives

- The phrase's place: `apps/app/src/account-key.ts` (the Keychain in the Mac app, `localStorage` in a browser), used only by `apps/app/src/storage.ts`; the Keychain's two commands in `apps/app/src-tauri/src/lib.rs`. A new row in `docs/architecture.md` §1.
- Built with this ADR: the Keychain and the move ([SYNC-21], new; signature `phrase-store`).
- Built with the dialog (ADR 139): joining in `apps/app/src/storage.ts` (`joinAccount`: core's `joinPlan` checks first; it opens the joined account, sets its relay in that account's LocalState, [SYNC-19], closes it, keeps its phrase, then the window reloads onto it), and [UI-23] rewritten.

## Sync impact

None: the phrase and the relay are this device's, never synced.

## Consequences

- The phrase is no longer a plain file in the Mac app's webview data.
- A Mac build that isn't signed with a stable identity (the debug builds) may ask once per new build to read the Keychain item; "Always Allow" keeps it for that build.
- The end-to-end tests run the web build, so the Keychain path is tested by unit tests with the commands faked, and by hand on a built app.
- A device that joined holds the replaced account's database until B-21.

## Revisit if

Evolu ships `deleteDatabase` (then B-21), or the iPhone's PWA (Phase 5) needs another place.
