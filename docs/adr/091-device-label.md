# 091. The device label: chosen per device, stored on it, never an identity

- Status: **accepted (by owner, 2026-10-12, in conversation)**: decisions 1–6 as proposed; question 1, the platform's name as the default; question 2, build the Settings field and the command now; amended by ADR 095 ("Android", a sixth platform name)
- Date: 2026-10-12
- Amends: [DATA-09] (where the label comes from); [UI] Settings ("linked devices" goes, N1); ADR 029 (two names left from before the rename)

## Context

R-53: every device signs its writes with the label `mac-studio`, hard-coded in `apps/app/src/App.vue` (in production always; a dev build takes `?device=`). The label feeds `created_by`/`updated_by` ([DATA-09]) and the footer's "last changed by" ([UI-05]). Once a second device syncs, every device would claim to be the Mac. Two names from before the rename to Cinnabar would also become permanent once onboarding reads them: the recovery phrase is stored under `todos:owner` (`apps/app/src/storage.ts`), and the dev handle is `window.__todos`.

*Settled (the owner, 2026-10-01, Q31, N1 and N2 of `docs/reviews/2026-10-01-decisions.md`):*
- the label is named at onboarding, prefilled from the platform, stored on the device only, and can be changed later; it needn't be unique and is never an identity (identity is ids and counters, `docs/architecture.md` §4 rule 5);
- `hermes` (the agent) and `repair` (every repair, ADR 087) are reserved: no device may take them;
- there is no list of linked devices (Evolu can't unlink one): the devices part of Settings shows this device's name (renamable), the recovery phrase (hidden until asked), the relay URL and sync status; locking out a lost device means a new account and an import;
- the existing Mac kept `mac-studio` (moot now: its data starts again, ADR 090).

## Decision

1. **One reader, one writer, on the device** (R-53's canonical form): the label is `LocalState` key `device_label`, read once at start by `deviceLabel(localState, platform)` in core (`packages/core/src/device.ts`, new), which falls back to the platform's name when none is stored and writes nothing; the store passes it to `createContext` as `device`. Nothing else names a device.
2. **The platform's name as the default** (Q31's "prefilled"): "Mac", "iPhone", "iPad", "Windows" or "Linux", read from the browser's user agent by a new `platformName()` in `apps/app/src/platform.ts` (today the app only tells a Mac from the rest, for its keys; and `isTauri`), with "Browser" when it says nothing usable. Not the computer's own name: that needs an OS plugin in Tauri, and on the web there is none. *Question 1.*
3. **What a label may be:** trimmed, 1–40 characters, and not a reserved label, compared ignoring case (`labelProblem(label)` in core, beside `REPAIR_DEVICE` and `AGENT_DEVICE` in `app-info.ts`).
4. **Renaming now, before onboarding exists:** a field "This device's name" in Settings → General, and a command "Rename this device" (keyboard path, [CMD-01]); a rename applies to writes from then on and changes no stored row. Onboarding ([UI-23], Phase 4) asks for it later with the same check. *Question 2.*
5. **The two old names:** the phrase's key becomes `cinnabar:owner` and the dev handle `window.__cinnabar`, with no read of the old ones (no data to keep, ADR 090); the signature `e2e-app-handle` follows the new name.
6. **Spec:** [DATA-09] says where the label comes from and which are reserved; Settings' list in `docs/spec/ui.md` drops "linked devices" (N1), and `docs/phases.md`'s "devices screen" becomes "this device's name, the phrase, the relay URL and sync status".

## The owner's answers (2026-10-12)

1. The default is the platform's name ("Mac"); no OS plugin.
2. Build the Settings field and "Rename this device" now; Phase 4's onboarding only adds the question at setup.

## What makes each rule true

- *One reader, one writer:* `deviceLabel` and `renameDevice` in `packages/core/src/device.ts` are the only code that knows the `LocalState` key; `App.vue` reads the label once at start and the store passes it to `createContext`. The signature `literal-device-label` (`scripts/arch/signatures.ts`) refuses a quoted `hermes`, `repair` or `mac-studio`, and a device given as a literal value, anywhere in product code but `app-info.ts`; the seed's sample device is the one reasoned exception. Tests: `packages/core/src/device.test.ts`, `scripts/arch/arch.test.ts`.
- *The default:* `platformName(userAgent, maxTouchPoints)` in `device.ts`. Tests: `device.test.ts`; `tests/e2e/device-name.spec.ts` (the field shows one of the names before any rename).
- *What a label may be:* `labelProblem`, applied by `renameDevice`, which throws a `CoreError` the field shows. Tests: `device.test.ts`; the refused name in `device-name.spec.ts`.
- *A rename signs later writes, changes no row:* `renameDevice` sets `ctx.device` and writes only `LocalState`. Tests: `device.test.ts` (an earlier task keeps its label); `device-name.spec.ts` (the footer after an edit); kept across a reload, also in `device-name.spec.ts` (Chromium only: Playwright's WebKit gives the page no lasting storage).
- *The keyboard path:* the command `settings.renameDevice` ([CMD-48], `packages/core/src/commands/settings.ts`), from the palette; the test `device-name.spec.ts` runs by keyboard alone (`keyboardOnly`); `commands.test.ts` covers both forms.
- *The old names:* `cinnabar:owner` in `apps/app/src/storage.ts`, `window.__cinnabar` in `App.vue` and the end-to-end helpers; the signature `e2e-app-handle` looks for the new name.

## Built (2026-10-12): details settled while building

These follow from the decisions above; none changes one.
- `platformName` lives in core (`device.ts`), not in `apps/app/src/platform.ts`: the default is a stored value (it signs writes), so the rule that picks it is core's (`docs/architecture.md` §2); the app passes `navigator.userAgent` and `navigator.maxTouchPoints`. An iPad asking for the desktop site says "Macintosh" and is told apart by its touch screen. Android says "Linux" in its user agent but is none of the named platforms, so it is "Browser" (a question for the owner, below).
- The development build's `?device=` URL override is gone ("nothing else names a device"; no test or script used it).
- The command is `settings.renameDevice` ([CMD-48], a new ID): from the palette it opens Settings → General with the name selected in its field; the field runs it with the typed name. Settings' commands moved to `packages/core/src/commands/settings.ts` beside it.
- The existing `literal-device-label` signature was widened instead of adding a second one.
- *Question for the owner:* should an Android device be called "Android" (a sixth name), or stay "Browser" as built?

## Where this lives

`packages/core/src/device.ts` (new: `platformName`, `deviceLabel`, `labelProblem`, `renameDevice`), `packages/core/src/commands/settings.ts` (the command), `packages/core/src/app-info.ts` (the reserved labels), `apps/app/src/App.vue` and `apps/app/src/storage.ts` (the names), the store and Settings → General (the field), `scripts/arch/signatures.ts` (`e2e-app-handle`, and `literal-device-label` widened to keep every literal label out of product code). Core decides what a label may be (§2); the app only stores and shows it.

## Sync impact

None: the label is local; it changes what new writes are signed with, never a stored row. Two devices may share a label (Q31).

## Consequences

The footer and repairs can say which device changed what, as far as people name their devices apart. Phase 4's onboarding asks for a name with an existing check.

## Revisit if

A device list becomes possible (an Evolu feature to unlink a device): then a synced device record, with its own ADR.
