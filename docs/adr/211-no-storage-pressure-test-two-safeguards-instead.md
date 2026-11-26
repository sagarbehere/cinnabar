# 211. No storage-pressure test on iOS; two safeguards instead

- Status: **accepted (by owner, 2026-11-18, in conversation)**: decisions 1 and 2 ("skip it with these two safeguards in place"), and decision 3 as written ("Yes, I accept the ADR as written"), with a Help page on removing Cinnabar from a Mac, its data included. Amended the same day (by owner, 2026-11-18, in conversation): the shell's mark keeps the account's relay (decision 3's last bullet), since the relay is kept in the web view's storage and goes with it.
- Date: 2026-11-18
- Amends: ADR 207 decision 9 and unit 2 (the storage spike under pressure, B-155, a gate of the phase), ADR 209 (a reinstall starts fresh: a storage cleared by iOS is told apart from it)

## Context

ADR 207 made a storage test a gate of Phase 7: the iPad nearly full, left overnight, then the account opened as it was. Its question: does iOS clear an app's web-view storage (Evolu over OPFS, under `tauri://localhost`) under storage pressure, as Safari may clear a website's? It is undocumented for an app's own WKWebView. The unpressured part passed on the iPad (2026-11-15: a force-quit, a reboot, an update over it). The owner (2026-11-18) finds filling an iPhone or an iPad to near full too cumbersome to do, and the Simulator can't stand in (it shares the Mac's disk and doesn't run iOS's purge).

What a clearing would do today: the database gone, the phrase still in the Keychain, and ADR 209's mark gone with the database (it is kept in the web view's `localStorage`), so the app takes it for a reinstall and starts a new, empty account without a word. With sync on, nothing is lost but what that device hadn't synced yet; the old account is joined again by its phrase.

## Decision

1. **The pressure test is dropped** (the owner, 2026-11-18): B-155 closes; Phase 7's exit no longer waits on it. The risk is taken knowingly, with decisions 2 and 3 against it.
2. **The native app asks the OS to keep its storage**: `navigator.storage.persist()` at each start, as the web asks ([UI-40], ADR 148), but with nothing shown (ADR 207 decision 3: no keeping ask in the native app). Whether iOS honours it for an app's web view can't be proven without the test; it costs nothing.
3. **A cleared storage says so, and offers the account back**, instead of a silent new account:
   - The shell keeps a mark of its own, a small file in the app's data folder (Tauri's `app_data_dir`, outside the web view's storage, inside the app's container), written whenever a phrase is kept and removed when one is forgotten. iOS deletes the folder with the app; it leaves it when it clears web data.
   - At start, a phrase in the Keychain with no storage of this install (ADR 209's test): with the shell's mark there, the storage was cleared, not the app reinstalled. The app then shows, before opening anything: **"This device’s data was cleared, by iOS or by you. Your account is still on the relay and your other devices."** with *Open my account again* (the same phrase, an empty database, which syncs back; Enter) and *Start a new account* (ADR 209's fresh start). Without the shell's mark, ADR 209 stands: a reinstall starts fresh.
   - On the Mac, deleting the app keeps both its web data and its data folder, so the screen shows only when the web data alone was cleared.
   - **The mark keeps this account's relay, or none** (the owner's choice, 2026-11-18, of the two put: this, or *Open my account again* opening Join with the phrase filled in for the person to type the relay). The relay is kept in the web view's storage (`LocalState`, ADR 160), so a clearing takes it too: without it, *Open my account again* would open the account empty and never sync, and the screen couldn't tell which words to show. The address isn't secret (the phrase is, and stays in the Keychain). The mark is written with the relay whenever a phrase is kept (a join's relay; none for a first launch or an erase) and whenever this device's relay changes (set, changed, removed; a pause keeps it), and once at a start where it differs, so an install from before the mark gets one. *Open my account again* opens the phrase and syncs through the mark's relay, unpaused, as a join does (ADR 160). No relay in the mark: the words of the Consequences, with *Start a new account* alone.

## Consequences

- An account that never synced (no relay) can't be filled back: *Open my account again* opens it empty; the screen's words say where the account still is only when it syncs (the words change to "This device’s data was cleared, and this account never synced, so its tasks can’t come back." with *Start a new account* alone).
- One more file the shell owns; ADR 209's `localStorage` mark stays for the browser and as the web view's own record.

## Where this lives

The shell's mark: `apps/app/src-tauri/src/lib.rs` beside `keep_phrase`/`forget_phrase` (a file per origin under `app_data_dir`, its text core's: `shellMarkText`, `readShellMark`); written by `keychainPhrases`' `keep` and `remember`, the latter called by sync's one reader (`follow`, ADR 167); the start's decision: `apps/app/src/account-key.ts` (`keychainPhrases`); the screen: a new start-up screen in `apps/app`, its words in core; the persist call: `apps/app/src/main.ts` through `host.ts`. Spec: [SYNC-21], [UI-40], a new [UI-nn] for the screen.

## As built (2026-11-18, aab970d and 8cd01b6)

- Decision 2: `keepNativeStorage` (`apps/app/src/host.ts`) calls `navigator.storage.persist()` at each start of a native app, showing nothing; its answer is not read (nothing could act on it), an error is logged.
- Decision 3: the mark is one file per origin under `app_data_dir` (`lib.rs`, `read_mark`/`keep_mark`/`forget_mark`), its text core's (`shellMarkText`, `readShellMark`, `packages/core/src/cleared-storage.ts`); the start's decision is `keychainPhrases` (`apps/app/src/account-key.ts`), the question `cleared-question.ts`, the screen `ClearedStorage.vue` ([UI-111]); its words for a device that never synced are D170's.
- The Mac's Help page on removing Cinnabar (D171): `removing-help.ts`, shown only where `Host.removingHelp` ([UI-112]). *Withdrawn 2026-11-26 (the owner): the steps are on the website's Install page; the page, the module and the host's flag are gone.*
- Not tried on a device: a storage iOS cleared by itself (none seen); the screen was checked by clearing the web view's data on the Simulator (`docs/runbooks.md`).

## Sync impact

None: the account and the relay are untouched; *Open my account again* is ADR 209's old reopening of a kept phrase on an empty database, with the relay the mark kept set as a join sets it, so it syncs back as a joined device does; nothing is seeded, as the account isn't new ([VIEW-02]).

## Revisit if

A device shows the screen in real use (then iOS does clear app web views, and the storage needs moving out of the web view), or Apple documents the policy.
