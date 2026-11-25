# 152. Deleting an account's data from the relay: how, and when

- Status: **proposed; deferred by the owner (2026-10-19, in conversation)**: not in Phase 4; not for the launch either (the owner, 2026-11-25, Q140: "Build it only when someone asks for their relay data to be deleted"): built only when someone asks for their data on a relay to be deleted, preferably on Evolu's own deletion if it exists by then. Until then the relay's users are the owner, family and friends testing it. The open points below are settled when the work starts.
- Date: 2026-10-19
- Amends: ADR 137 decisions 8 and 10 (when they are built, and how; what deleting does stays as accepted)

## Context

ADR 137 decision 8 promises *Delete my data from the relay and stop syncing*: the device proves it holds the write key, the relay deletes everything it keeps for the owner and then refuses that owner, so a device still connected doesn't upload it all again; such a device says that sync was stopped elsewhere and keeps its data. Decision 10: turning sync on again from any device of the account is checked against a hash of the write key the refusal kept; the refusal is removed after 90 days.

What Evolu gives (`@evolu/common` 8.23):
- The relay's storage has `deleteOwner(ownerId)`, which removes the owner's write key, messages, timestamps and usage in one transaction. No protocol message reaches it.
- The client's `evolu.deleteOwner` is declared and documented, and throws "not implemented" (as `deleteDatabase` does, B-21).
- The relay keeps the write key it first saw for an owner (`evolu_writeKey`) and checks every later write against it.

Evolu has an open request, [evoluhq/evolu#656](https://github.com/evoluhq/evolu/issues/656) (opened 2026-01-07, no answer yet), "Permanently delete an Owner and its data on the relay". Its design differs from ADR 137 on two points:
1. **Other devices wipe their own data** when the relay tells them, with a notice signed by the owner's key; ADR 137 keeps it ("keeps its data").
2. **The owner id is burned on that relay for good**: the relay keeps the signed record forever and refuses every later write; to sync again, a device starts a new account. ADR 137 lets sync come back for 90 days by the write key, and forgets the refusal after that.

Who uses the relay now: the owner, and soon the owner's family and friends, each on their own account, admitted by the relay's list (`CINNABAR_RELAY_OWNERS`, ADR 135). Phase 4's exit (`docs/phases.md`) doesn't need deleting.

## Decision (proposed)

1. **Deferred** (settled by the owner): not in Phase 4. It comes before a release to everyone, and then perhaps only when someone asks (B-27). Meanwhile, a tester who wants their data gone asks the owner, who takes their id off the relay's list and deletes it by hand (open point E).
2. **Evolu's first.** When the work starts, read #656 and Evolu's changelog. If Evolu ships deletion, use it, and amend ADR 137 decisions 8 and 10 to what it does wherever the two differ (open point A). Our own request below is built only if it doesn't.
3. **Our own, if needed: a plain HTTPS request beside the WebSocket**, not a new message in Evolu's protocol, which we would have to keep in step with every Evolu release (B-26). `POST /owner/delete` on the relay's own address, with the owner id and the write key in the body: the relay compares the key with the one it keeps for that owner (`evolu_writeKey`), and if they match, in one transaction, calls the storage's `deleteOwner` and keeps a refusal: the owner id, a SHA-256 hash of the key, and the date. The key travels only over TLS, as it does with every write.
4. **The refusal is answered as its own status.** While a refusal stands, the upgrade gate (`refusals.ts`, [SYNC-20]) answers that owner **410 Gone**, a complete response like its 400 and 401, so a client can tell "deleted here" from "not admitted" and "relay down". The app then stops syncing on that device (as *Stop syncing on this device* does), keeps its data, and says that the data was deleted from the relay from another device (open point B).
5. **Turning sync on again** (ADR 137 decision 10): `POST /owner/resume` with the owner id and the write key; the relay checks the key against the refusal's hash and removes the refusal, and the device's first sync uploads its whole copy. A refusal older than 90 days is removed when the relay starts and once a day; after that, the first write registers the key again, as a new account would.
6. **Proposing it to Evolu:** #656 exists, so no new request. A comment there giving our use case (a person deletes the relay's copy but keeps the data on their devices; sync can come back) is posted only with the owner's yes (open point C).

## Open points (settled when the work starts)

- **A.** If Evolu ships #656 as written, adopt its semantics (other devices wipe; the owner id is burned for good, so syncing again means a new account and a new phrase) or keep ADR 137's on top of it? Recommendation: adopt Evolu's, unless it proves wrong for a person who only wants to stop syncing; one way to delete is easier to explain than two.
- **B.** The words the stopped device shows, and whether it offers *Turn sync on again* there or only in Settings → Sync.
- **C.** Whether to comment on #656, and what.
- **D.** Whether the refusal should also be signed by the owner's key (as #656 asks) so a relay can't forge one. Here the relay is the person's own choice and a forged refusal only stops sync, losing nothing, so a hash may be enough.
- **E.** Whether the by-hand deletion for testers gets a small script in `infra/relay/` (the owner id → `deleteOwner`, with the relay stopped) before the feature, or stays a documented SQL procedure in `infra/relay/README.md`.

## Where this would live

- The relay's requests and the refusal table: `infra/relay/` (a module beside `settings.ts` and `refusals.ts`, tested against a real relay storage), the 410 in `refusals.ts`.
- The app's request and the stopped status: core's sync settings beside `relay.ts`, the status words with [UI-23]'s neighbours; new spec IDs in `docs/spec/sync-security.md` and `docs/spec/ui.md`, written with the code.

## Sync impact

None until built. When built, deleting writes nothing synced: it removes the relay's copy only, and a device that learns of it stops syncing without changing its data.

## Consequences

- Until it is built, a person can't remove their copy from the relay themselves; with a handful of known testers, the owner does it on request.
- Waiting may let Evolu's own deletion replace ours, and keeps the relay on Evolu's protocol alone.

## Revisit if

Someone asks for their data to be deleted before this is built; a release to everyone is planned; or Evolu answers #656.
