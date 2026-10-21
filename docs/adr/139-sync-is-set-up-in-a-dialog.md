# 139. Sync is set up in a dialog, not a first-launch flow

- Status: **accepted (by owner, 2026-10-18, in conversation)**: decisions 1–5 as written; decision 3 amended by ADR 140 (the replaced account's database stays on disk)
- Date: 2026-10-18
- Amends: ADR 137 decision 3 (starting); [UI-23]

## Context

ADR 137 decision 3 has the first launch offer *Start using Cinnabar* or *I already use Cinnabar*. The owner is wary of it (2026-10-18): a first-launch flow runs once for most people, so it is the path least exercised, it has many edge cases (a launch stopped halfway, a phrase mistyped, a relay that refuses), and when one breaks it is the first thing a person sees. Most people start on one device without sync; only some add a second.

Today the app needs no flow: the first launch creates a local account quietly (`apps/app/src/storage.ts`, ADR 083) and opens on the list; the device's name is in Settings → General ([CMD-48]).

## Decision

1. **No first-launch flow.** The first launch opens on the list, on a new local account, as now. The device's name stays in Settings → General, prefilled with the platform's ([DATA-09]).
2. **Sync is set up in one dialog,** opened from Settings → Sync and from the palette (*Set up sync…*, a command with a keyboard path). It offers:
   - **Sync this account:** the relay (an address, or the build's default once one has it, B-38; checked by `relayProblem`); then the recovery phrase is shown with the warning that it is the only way back to the data (lose every device and the phrase, and nobody can recover it), and sync starts.
   - **Join an account I use on another device:** the recovery phrase (typed; scanned from another device's code once *Add a device* exists, ADR 137 decision 5) and the relay. This device then opens the joined account and sets the relay in it ([SYNC-19]: the relay is kept in the account's own local state).
3. **Joining on a device that holds tasks:** the dialog says how many and offers *Export first* (the existing export, [EXP-01]); then joining replaces this device's account. A device that holds none joins at once. Merging this device's tasks into the joined account (through the merge import, [EXP-03]) is left for later: built-in views and settings exist on both sides.
4. **The phrase warning** is shown where the phrase starts to matter: when sync is set up (2), and in *Add a device* (ADR 137 decision 5). Not on the first launch.
5. **A hint on an empty first list,** one line, says that someone who already uses Cinnabar elsewhere joins from Settings → Sync.

## Settled while building (the owner, 2026-10-18, in conversation)

- **The layout** (A of three shown): a 440px dialog like the question; a first page with the two ways as rows (↑ ↓ and Enter, or 1 and 2); then each way page by page, Esc going back a page and closing from the first.
- **The phrase page** has a *Copy* button (⌘C); *Start syncing* asks for no "I've written it down" check: the warning is enough.

## Built (2026-10-18)

The dialog `packages/ui/src/components/SyncDialog.vue` (its keys `SYNC_DIALOG_KEYS`), its state `apps/app/src/state/sync.ts`, the commands `sync.setUp`, `sync.start` and `sync.join` (`packages/core/src/commands/sync.ts`), the checks and words in `packages/core/src/account.ts`, Settings → Sync showing the relay or *Set up sync…*, and the hint `JoinHint.vue`. A device that syncs isn't offered *Set up sync…* again until stopping sync exists (ADR 137 decision 7). Tested end to end by keyboard (`tests/e2e/sync-setup.spec.ts`).

## Spec

[UI-23] is rewritten to say this when it is accepted, in the commit that builds it.

## Sync impact

None beyond ADR 137: the relay stays per device and per account; joining opens another owner's database, which Evolu keeps apart by owner.

## Consequences

- One path, reachable at any time, tested in every end-to-end run rather than only on a fresh install; the same place holds pausing, stopping and *Add a device* (ADR 137 decisions 5, 7).
- A person setting up a second device opens the app on an empty list first, then joins from Settings → Sync.

## Revisit if

People miss the join path in practice, or merging a device's tasks on join is asked for.
