# 091. The device label: chosen per device, stored on it, never an identity

- Status: proposed
- Date: 2026-10-12
- Amends: [DATA-09] (where the label comes from); [UI] Settings ("linked devices" goes, N1); ADR 029 (two names left from before the rename)

## Context

R-53: every device signs its writes with the label `mac-studio`, hard-coded in `apps/app/src/App.vue` (in production always; a dev build takes `?device=`). The label feeds `created_by`/`updated_by` ([DATA-09]) and the footer's "last changed by" ([UI-05]). Once a second device syncs, every device would claim to be the Mac. Two names from before the rename to Cinnabar would also become permanent once onboarding reads them: the recovery phrase is stored under `todos:owner` (`apps/app/src/storage.ts`), and the dev handle is `window.__todos`.

*Settled (the owner, 2026-10-01, Q31, N1 and N2 of `docs/reviews/2026-10-01-decisions.md`):*
- the label is named at onboarding, prefilled from the platform, stored on the device only, and can be changed later; it needn't be unique and is never an identity (identity is ids and counters, `docs/architecture.md` §4 rule 5);
- `hermes` (the agent) and `repair` (every repair, ADR 087) are reserved: no device may take them;
- there is no list of linked devices (Evolu can't unlink one): the devices part of Settings shows this device's name (renamable), the recovery phrase (hidden until asked), the relay URL and sync status; locking out a lost device means a new account and an import;
- the existing Mac kept `mac-studio` (moot now: its data starts again, ADR 090).

## Decision (proposed where not settled above)

1. **One reader, one writer, on the device** (R-53's canonical form): the label is `LocalState` key `device_label`, read once at start by `deviceLabel(localState, platform)` in core (`packages/core/src/device.ts`, new), which falls back to the platform's name when none is stored and writes nothing; the store passes it to `createContext` as `device`. Nothing else names a device.
2. **The platform's name as the default** (Q31's "prefilled"): "Mac", "iPhone", "iPad", "Windows" or "Linux", read from the browser's user agent by a new `platformName()` in `apps/app/src/platform.ts` (today the app only tells a Mac from the rest, for its keys; and `isTauri`), with "Browser" when it says nothing usable. Not the computer's own name: that needs an OS plugin in Tauri, and on the web there is none. *Question 1.*
3. **What a label may be:** trimmed, 1–40 characters, and not a reserved label, compared ignoring case (`labelProblem(label)` in core, beside `REPAIR_DEVICE` and `AGENT_DEVICE` in `app-info.ts`).
4. **Renaming now, before onboarding exists:** a field "This device's name" in Settings → General, and a command "Rename this device" (keyboard path, [CMD-01]); a rename applies to writes from then on and changes no stored row. Onboarding ([UI-23], Phase 4) asks for it later with the same check. *Question 2.*
5. **The two old names:** the phrase's key becomes `cinnabar:owner` and the dev handle `window.__cinnabar`, with no read of the old ones (no data to keep, ADR 090); the signature `e2e-app-handle` follows the new name.
6. **Spec:** [DATA-09] says where the label comes from and which are reserved; Settings' list in `docs/spec/ui.md` drops "linked devices" (N1), and `docs/phases.md`'s "devices screen" becomes "this device's name, the phrase, the relay URL and sync status".

## Open questions for the owner

1. The default: the platform's name ("Mac"), proposed; or ask the OS for the computer's name ("Sagar's MacBook Pro") through Tauri's OS plugin, a new Rust dependency, with the platform's name on the web?
2. Renaming: build the Settings field and the command now (proposed: the footer shows the label today, and Phase 4 then only adds onboarding), or wait for Phase 4's devices screen?

## Where this lives

`packages/core/src/device.ts` (new: `deviceLabel`, `labelProblem`, `renameDevice`'s rule), `packages/core/src/app-info.ts` (the reserved labels), `apps/app/src/App.vue` and `apps/app/src/storage.ts` (the names), the store and Settings → General (the field), `scripts/arch/signatures.ts` (`e2e-app-handle`, and a new signature keeping literal device labels out of the app). Core decides what a label may be (§2); the app only stores and shows it.

## Sync impact

None: the label is local; it changes what new writes are signed with, never a stored row. Two devices may share a label (Q31).

## Consequences

The footer and repairs can say which device changed what, as far as people name their devices apart. Phase 4's onboarding asks for a name with an existing check.

## Revisit if

A device list becomes possible (an Evolu feature to unlink a device): then a synced device record, with its own ADR.
