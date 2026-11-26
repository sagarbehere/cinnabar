# 234. A backup restored onto a new phone opens the account as it was

- Status: **accepted (by owner, 2026-11-26, in conversation)**: the owner chose option 1 when shown this ADR ("Restore opens as it was"), after Q139's earlier answer (a fresh install) had been conditioned on a collision risk that the reading below finds absent
- Date: 2026-11-26
- Relates to: ADR 209 (a reinstall starts fresh), ADR 211 (a storage iOS cleared told apart from a reinstall), ADR 140 (where the phrase is kept), [SYNC-21]; the 2026-11-25 review's R-557 and Q139

## Context

An iPhone's backup (iCloud, or an encrypted one in Finder) holds the app's web view storage, where Evolu's SQLite database lives, and the phrase's Keychain item, which is `kSecAttrAccessibleAfterFirstUnlock`, not `…ThisDeviceOnly` (`apps/app/src-tauri/src/keychain_ios.rs`), so it travels with such a backup. Nothing in the app excludes either from backup. Restored onto a new phone, the app therefore opens the account as it was: its data, its phrase, its relay setting, this device's local values. No ADR decides that. ADR 209 decides a *reinstall* (the app deleted, then installed again: a fresh install), which is another case: there the database is gone and only the Keychain item stayed.

The review (R-557) suspected a sync risk: the old phone and the restored one "holding one device's identity", two devices writing as one Evolu device. Q139's answer took that risk as the reason to start a restore fresh.

**What Evolu 8.27.2 does** (read 2026-11-26, `@evolu/common`'s `local-first/Timestamp.js`, *Duplicate node IDs*, and `local-first/Shared.js`, `createGeneration`): a change's timestamp is (millis, counter, node ID), and identical timestamps would be one message to sync, so a copied database stamping with the same node ID as its original could lose changes silently. Evolu foresaw exactly this case ("as when an operating system backup is restored to a new phone while the old one stays in use") and makes the node ID **random per session**: the SharedWorker generates one each time it starts using a database, and every timestamp of that session carries it; the stored clock keeps only millis and counter monotonic. A restored copy starts a new session, so it stamps with a new node ID before it writes. Only a copy of a *running* session (a restored virtual machine snapshot) keeps its node ID, which a phone's backup never is. So the suspected collision can't happen on the version the app runs.

What a restore does carry, besides the account:
- **This device's name** (`DEVICE_LABEL`, [DATA-09]): both phones sign their changes with the same name ("updated by iPhone") until one is renamed in Settings. Every iPhone is named so by default anyway; nothing is identified by it (§4 rule 5).
- **The reminders' bookkeeping** (`REMINDER_KEYS`, D147): iOS doesn't restore an app's pending notifications, while the keys naming them come back with the database. The planner reads the OS's own list beside the keys, so the restored phone should plan them again; to be checked by hand (decision 3).
- **An account that doesn't sync**: its backup is its only other copy. Starting a restore fresh would lose all of it on a move to a new phone, which is the commonest reason to restore.

## Options

1. **A restore opens the account as it was** (today's behaviour, now decided). Nothing excluded from backup; the Keychain item stays as it is. The new phone has everything at once, synced or not; a syncing account syncs on as a second device would.
2. **A restore starts as a fresh install** (Q139's answer before the reading): the web view's storage excluded from backup and the Keychain item made `…ThisDeviceOnly`; the restored phone opens empty and a syncing account comes back by its phrase. Its reason, the collision, doesn't hold, and it loses a non-syncing account's data on every move to a new phone.

## Decision

1. **Option 1:** a backup restored onto a new phone opens the account as it was; nothing is excluded from backup, the Keychain item's accessibility stays `AfterFirstUnlock` (readable in a background wake once the phone has been unlocked, ADR 208; its `…ThisDeviceOnly` twin would be too, but wouldn't travel with a backup).
2. **The safety claim gets a test of the real flow** (CLAUDE.md rule 5, lesson 11): in `tests/sync/`, a replica on a database file writes and closes; a copy of that file is opened as a second replica (the restore); both write the same task's title within the same millisecond's reach, and both sync through the test relay; both, and a third replica joining by the phrase, end with the same value, and the two copies' timestamps carry different node IDs. It fails if Evolu ever stamps a copied database with its stored node ID, which is what an Evolu upgrade must not bring back unnoticed.
3. **Hand check on the iPhone before Phase 7's exit:** after a restore (or, on the Simulator, a copy of the app's container onto a second simulated phone), the reminders are planned again on the restored phone, and both phones' changes reach each other.
4. **[SYNC-21]** gains a sentence: a backup restored onto a new device opens the account as it was, and both devices sync on as two devices (a reinstall is ADR 209's).

## As built

Decision 2: `tests/sync/restore.test.ts` (2026-11-26), on the sync harness's devices on database files (`files`) and a device joining later (`join`). With Evolu's session node id replaced by a constant, the two copies never converge: the test fails as decision 2 asks.

## Consequences

- The new phone of someone who doesn't sync keeps their tasks; one who syncs has them at once, without re-entering the phrase.
- Two phones may sign with the same name until one is renamed; the restore's phone could be renamed by a hint later, if it proves confusing (not built).
- If Evolu ever went back to a stored node ID, decision 2's test fails on the upgrade, and this ADR is revisited (option 2 then has a reason).

## Revisit if

Decision 2's test fails on an Evolu upgrade; or the hand check shows reminders not planned again after a restore.
