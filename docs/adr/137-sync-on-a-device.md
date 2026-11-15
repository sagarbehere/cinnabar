# 137. Sync on a device: the account, the relay setting, adding a device, status, pausing and deleting

- Status: **accepted (by owner, 2026-10-18, in conversation)**: the split, the flows and the three open points as proposed (A, B, C); then decision 10 with a hash of the write key and a 90-day limit; then decisions 1 and 4: subscribing hands the owner id to the checkout, and a sync code is optional. Decision 3 amended by ADR 139 (a dialog in Settings → Sync instead of a first-launch flow); decision 6 amended by ADR 142 (a refused account and an unreachable relay are one status, for now) and ADR 143 (quiet while well; being offline is that status too); decision 5 amended by ADR 146 (no countdown: the code stays until Done); decision 9 amended by ADR 147 (the web build's headers: the same policy without Tauri's sources); decisions 8 and 10 amended by ADR 152 (deferred until before a release to everyone; how, proposed).; decision 2 to be amended by ADR 209 (proposed: the relay kept beside the phrase in the keychain)
- Date: 2026-10-18
- Supersedes: ADR 130 (the relay belonged to the build, and onboarding didn't ask for one)

## Context

Cinnabar will be open source, and sync may later be sold (B-13) without the seller learning what people store. ADR 130 put the relay in the build; the owner chose instead a setting each person controls (OQ-24, 2026-10-17).

What Evolu gives (`@evolu/common` 8.11):
- **The account secret** is 32 random bytes, shown as a 24-word recovery phrase. From it, one way (SLIP-21), come the **encryption key** (never leaves a device), the **write key** (sent to the relay, which keeps it to check later writes) and the **owner id** (a pseudonym the relay sees in `?ownerId=`).
- **Sync status** per owner: `syncing`, `synced`, `offline` or `error`, with when it last synced and the latest error.
- **No way to delete an owner's data from a relay.** The relay's storage has `deleteOwner`, but no protocol message reaches it, and the client's side is a stub.
- **The relay keeps every encrypted change**, deleted tasks included: that is how merging works.

## Decision

1. **Three things, kept apart.**
   - **The account** is the recovery phrase: it holds the keys, so every device that syncs needs it, and it never leaves the owner's devices.
   - **The owner id** names the account to a relay, and reveals nothing of the phrase.
   - **The write key**, derived from the phrase too, is sent with every write; the relay keeps the first one it sees for an owner and checks later writes against it. It allows writing to the relay, never reading: the relay holds it, the owner id and ciphertext, and still reads nothing.
   - **A subscription** to the hosted relay is attached to an owner id. The hosted service keeps only *owner id → subscription → paid until*; every device of the account presents the same owner id when it connects, and the relay's gate (`isOwnerAllowed`) asks the service whether it is admitted and paid up. The owner id comes from the phrase on the device, never from the service, which never sees the phrase. The usual way to subscribe hands the account's owner id to the checkout (decision 4), so nothing is typed or kept. A **sync code**, a random credential with no link to the account, is optional: for a gift, a prepaid code bought anonymously (then billing never links a payer to an owner id), or moving a subscription to another account; redeemed once, by one device, and kept by the service only as a hash. Neither is needed for a self-hosted relay. (Changed 2026-10-18 in conversation: the code was the only way.)
2. **The relay is a setting on each device** (`LocalState`, [DATA-13]): a new device needs the relay before anything syncs, so the relay can't itself sync. With none set, a device is local-only. A build may name a default, offered when sync is turned on (none does yet: decision 12, B-38).
3. **Starting** ([UI-23], changed): the first launch offers *Start using Cinnabar*, which creates an account on the device with no sync, or *I already use Cinnabar*, which joins an account by scanning a code from another device or typing the phrase, plus the relay. Joining replaces the device's own empty account; a device that already holds tasks is told so and offered an export first. Onboarding says, once, that the phrase is the only way back to the data: lose every device and the phrase, and nobody can recover it.
4. **Turning sync on**, Settings → Sync: choose a relay (a URL, or the build's default once one names it: decision 12, B-38). For the hosted relay: *Subscribe*, which opens the checkout with this account's owner id (sent in the request's body, never in the link, which reaches logs and referrers), or *Redeem a sync code*; then sync starts, and the screen shows the subscription's end, asked of the service by owner id. Renewing or resuming keeps the same subscription, through the payment provider's own pages. For a relay with an allowlist, the screen shows the owner id to add. Phase 4 builds the allowlist path, which the owner's relay uses; subscribing and redeeming come with a hosted service (B-13). (Changed 2026-10-18 in conversation: a sync code was the only way.)
5. **Adding a device**, Settings → Sync → *Add a device*: a QR code holding the phrase and the relay, shown only after a warning that it is the key to all the data, and hidden again after a minute or on leaving the screen. Typing the 24 words stays possible.
6. **The status dot** in the sidebar's footer: synced, syncing, offline or paused, or needs attention, each with words (on hover, on tap, and to a screen reader), never colour alone; the words name the cause ("The relay refused this account", "Over this account's storage", "Synced 2 min ago"). It reads Evolu's per-owner status.
7. **Pausing and stopping, on one device:** *Pause sync* stops connecting until resumed, edits kept and sent later; *Stop syncing on this device* forgets the relay, the data stays.
8. **Deleting the data from the relay**, Settings → Sync → *Delete my data from the relay and stop syncing*: the device proves it holds the write key, the relay deletes everything it keeps for the owner and then refuses that owner until sync is turned on again, so a device still connected doesn't upload it all again; such a device shows that sync was stopped elsewhere and keeps its data. The refusal keeps a hash of the owner's write key, never the key, so that turning sync on again (decision 10) can be checked against it. Our relay adds this request (`infra/relay`), and it is proposed to Evolu.
9. **The Content-Security-Policy** of the Mac app and the web build allows `wss:` to any host (it named the build's relay, [SYNC-19]): the person chooses the relay. Every other source stays as strict as now.

10. **After a deletion, sync comes back** when it is turned on again from any device of the account: the device sends the write key, and the relay checks it against the hash the refusal kept (open point A). The refusal holds only the owner id, that hash and the date, and is removed after 90 days; after that, turning sync on starts as a new account on that relay. A leaked refusal can't be used: the relay asks for the key, not the hash. (Changed 2026-10-18 in conversation from keeping the key itself.)
11. **The QR code carries the phrase** (decision 5), rather than pairing through the relay with a short code, which would need a pairing service (open point B).
12. **The release build's default relay** is none until a hosted service exists, then `wss://sync.cinnabar.app`: a default that refuses everyone would only confuse (open point C).

## Where this lives

- The relay setting, onboarding and Settings → Sync: core's device settings beside `device.ts` (a new row in `docs/architecture.md` §1), the app's state modules, `packages/storage/src/evolu/open.ts` (the transports, [SYNC-15]).
- The delete request: `infra/relay/` ([SYNC-20]'s neighbour), with a test.
- The CSP: `scripts/lib/csp.ts` (moved from `scripts/lib/tauri-config.ts`) and the web build's headers.
- Spec: [SYNC-19] rewritten (the relay is the person's setting), [UI-23] rewritten (starting and joining); new IDs for adding a device, the status, pausing, stopping and deleting, written with their code.

- Built, decisions 2 and 9 (2026-10-18): `packages/core/src/relay.ts` (`relayProblem`, `readRelay`, `setRelay`, in LocalState; it refuses an address with a query, a fragment, an `=` or a user, B-18); Evolu opens local-only (`transports: []`) and `syncThrough(relay)` (`packages/storage/src/evolu/open.ts`, `useOwner`) starts syncing once the device's relay is read (`apps/app/src/storage.ts`); the sync tests' replicas start the same way (`tests/sync/harness.ts`). The Mac app's CSP `connect-src` has `wss:` and `ws:` to `localhost` and `127.0.0.1` (`scripts/lib/csp.ts`); the web build's half of decision 9 comes with its headers ([SYNC-14]). Decision 3's screens come next: the relay lives in the account's own LocalState (Evolu's database is per owner), so joining an account sets the relay in the joined account once it is open.

## Sync impact

The relay setting is local to the device and never synced. Deleting writes nothing synced: it removes the relay's copy only. Joining an account replaces the device's own account, which it holds before any sync.

## Consequences

- A released build works with any relay; a self-hoster needs no rebuild.
- The CSP is wider for `wss:`; the data is end-to-end encrypted either way.
- A hosted, paid relay fits without the app storing anything about the person: the code activates an owner id, and the relay holds ciphertext.

## Revisit if

Evolu ships its own deletion or pairing, or the hosted service needs something the app must store.
