# 160. Device-local state has one catalogue of readers; the relay and the pause are one value (R-142, R-181)

- Status: **accepted (by owner, 2026-10-20, in conversation)** for decision 3 (Q82 of `docs/reviews/2026-10-20-decisions.md`: one value; *Start syncing* and *Join* begin unpaused, a joined account paused here before included); **accepted (by owner's delegation, 2026-10-20)** for decisions 1, 2 and 4, D6 of `docs/reviews/2026-10-20-delegated-decisions.md`; amended by ADR 167 (a collapse writes one task's change; every window hears a change)
- Date: 2026-10-20
- Amends: ADR 145 decisions 2 and 3 (the pause kept with the relay, as one value); ADR 140 (a join carries this device's values through their readers)

## Context

`LocalState.get<T>` cast whatever was stored to the type each caller chose. Seven keys lived in three packages: the relay, the pause and the browser's note were checked when read; the device label, the theme, the collapsed rows and the last view were cast, so a label an older version stored that is reserved now was used as it was. Only `DEVICE_STATE_KEYS`, a hand list, named any of them. Lesson 6's guard (`stored-readers.test.ts`) asked synced values only.

The relay and the pause were two keys. *Remove sync* wrote them one after the other, ordered by a comment, so a crash between the two could reopen the app syncing although it was paused; a join set the relay in the joined account and left that account's old pause.

## Decision

1. **A value kept on this device is a `LocalValue`:** its key, its scope (`'device'`, carried by a join; `'account'`, which stays with the account) and its reader, which returns the value or `undefined` and never throws (lesson 6). Each is defined beside its concept's owner (`relay.ts`, `device.ts`, `commands/theme.ts`, `keeping.ts`), the list's two in `packages/core/src/local-state.ts`, which holds the catalogue `LOCAL_STATE`. It is read only by `readLocal(local, value)` and written by `writeLocal(local, value, next)` (`packages/core/src/local-value.ts`). `LocalState.get` returns `unknown`, so a cast at a call site is the only way around them, and none is left.
2. **What a join carries is derived:** `DEVICE_STATE`, the catalogue's `'device'` values (the label and the theme), each read through its reader in this account and written into the joined one; one that doesn't read isn't carried. The keys keep their stored names (`device_label` among them), so nothing kept is lost.
3. **The relay and the pause are one value,** `sync`: `{ relay, paused }`, or `null` for none. *Start syncing* and *Join* write `{ relay, paused: false }`; pausing and resuming write the pause with the relay kept; *Remove sync* writes `null`. No order of two writes exists. A joined account opens unpaused even if it was paused on this device before: starting or joining is an explicit "sync now" ([UI-23]).
4. **The two old keys are read only while `sync` was never written:** `relay` and `syncPaused`, through readers of their own in the catalogue, so a device set up before keeps syncing (or stays paused) without a write at start; the next start, pause, resume or removal writes `sync`, and the old keys are not read again.

## Where this lives

`packages/core/src/local-value.ts` (`LocalValue`, `readLocal`, `writeLocal`); `packages/core/src/local-state.ts` (`LOCAL_STATE`, `DEVICE_STATE`, `carryDeviceState`, `COLLAPSED`, `LAST_VIEW`); `relay.ts` (`readSync`, `setRelay`, `setSyncPaused`); the app's `storage.ts` and `state/sync.ts`. Spec: [DATA-13], [UI-23], [UI-78], [UI-79]. Guard: `LocalState.get`'s `unknown`; `stored-readers.test.ts` asks every value of `LOCAL_STATE` to take any stored JSON without throwing.

## Sync impact

None: local state never syncs ([DATA-13]).

## Consequences

A new local value is one `localValue(…)` and one line in `LOCAL_STATE`; the reader test covers it from there. The old keys stay on disk, unread once `sync` is written.

## Revisit if

A local value needs a migration beyond reading an old key: then a versioned value, or a one-time rewrite at open.
