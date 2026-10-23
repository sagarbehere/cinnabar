# 176. Erasing this device's data: Settings → Data starts this device over with a fresh, empty account

- Status: accepted (by owner, 2026-10-23, in conversation: "yes to the erase feature": *Erase this device's data…* in Settings → Data, behind a confirmation, starting a fresh, empty account, removing nothing from the relay or other devices); the details below the choice (the words, *Export first*, what the device keeps, deleting the files under Evolu) accepted (by owner's delegation, 2026-10-20), D43
- Date: 2026-10-23

## Context

Nothing in the app lets a person start this device over. On the iPhone the only way is to delete the Home Screen app, which the owner needed after importing 10,000 test tasks into a throwaway account (2026-10-23); in a desktop browser it is the browser's site data, and in the Mac app nothing at all. *Join and replace* ([UI-23], ADR 140) replaces this device's account with another, but leaves the replaced account's database on disk, unreachable, because Evolu's `deleteDatabase` is a stub (B-21). The owner asked for an erase that leaves a fresh, empty account.

## Decision

1. **Where:** Settings → Data ends with a box, *Erase this device's data*, saying "Removes every task, view and setting on this device and starts it over with a new, empty account. Nothing is removed from your relay or your other devices.", and *Erase…*, drawn as destructive. It is a command, *Erase this device's data…* (`data.erase`, `danger`), in the palette too; it has no key of its own (Tab reaches the button, as *Remove sync…*'s).
2. **It asks first**, naming what goes: "Erase this device's data?", "Every task, view and setting on this device is removed, and it starts over with a new, empty account. This can't be undone." While this device syncs, it adds: "Your tasks stay on your relay and your other devices; this device leaves that account. To join it again you need its recovery phrase." When this device has changes the relay hasn't received (its sync status isn't *Synced*, [UI-76]), or doesn't sync, it adds *Export first*, as *Join and replace* does ([UI-23]). Buttons: *Cancel* (focused; Esc) and *Erase* (destructive).
3. **What erasing does**, in this order (D58, which changed it from the first draft's, where the new phrase was kept before the delete): the device's own state that isn't the account's data is kept (its name and theme, as a join carries them: `carryDeviceState`); a new account is made, as on a first launch (its built-in views: `seedNewAccount`), without sync, and kept nowhere yet; the other windows of the app are told, and let go of the old database; this window lets go of it; the old account's database is deleted from this device; only then is the new account's phrase kept in place of the old, so the old one is forgotten here; the window reloads onto the new account, and the other windows follow it there (ADR 167 decision 5). An erase that can't delete the files erases nothing (D56, D60); one whose new phrase can't be kept says so (D62).
4. **The old database is really deleted**, not left on disk, or the word "erase" isn't true. Evolu can't yet (B-21), so the storage package deletes the database's files itself (`deleteDatabaseFiles`: the browser's origin-private file system, which the Mac app's webview uses too), under Evolu's own lock for that database, after every window has let go of it, with a test in Chromium and WebKit that they are gone (D57, D59). *Join and replace* can use the same function; until it does, B-21 stays open. If the files can't be deleted safely in a build, the build stops and asks the owner, rather than ship an erase that leaves data behind.
5. **Not undoable**, and nothing is synced by it: the relay and other devices keep the old account's data, and their copy is how a person who kept the phrase gets it back.

## Where this lives

- `packages/storage/src/evolu/delete.ts`: deleting a closed database's files; `apps/app/src/storage.ts`: `eraseAccount`, beside `joinAccount` (the order of decision 3); the old phrase is forgotten by keeping the new one in its place (`devicePhrases` keeps one).
- `packages/core/src/commands/data.ts`: `data.erase`; its words in core beside the data commands' (`packages/core/src/keeping.ts`'s neighbours).
- `packages/ui/src/components/SettingsScreen.vue`: the box and the question (`ConfirmDialog`).
- Spec: [UI-93] in Settings → Data's rules and [CMD-53] for the command; [UI-73]'s messages for an erase in another window, one that erased nothing (D60) and one that couldn't keep its new account (D62).

## Sync impact

None on synced data: it writes nothing to the relay. The new account is local until sync is set up. The old account's data stays on the relay and on other devices.

## Consequences

- Starting over no longer means deleting the app, in any build.
- The storage package reaches under Evolu to delete files: one function, tested, to be replaced by Evolu's `deleteDatabase` when it exists (B-21).

## Revisit if

Evolu implements `deleteDatabase` (use it), or the person needs to erase an account from the relay too (a different feature: the relay's data, ADR 135).
