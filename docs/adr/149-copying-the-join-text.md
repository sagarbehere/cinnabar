# 149. Add a device copies the code's text; a selection of the words copies only the words

- Status: **accepted (by owner, 2026-10-19, in conversation)**: found while joining a browser on the same Mac to the Mac app, where nothing could be copied; *Copy* copies the join text (the code's own text), of three (the join text; the 24 words, as set-up's *Copy*; both); and a selection of shown words leaves their numbers out, of two (leave as is)
- Date: 2026-10-19
- Amends: ADR 146 (Add a device's pages, decision 4)

## Context

ADR 146: *Add a device* shows a QR code holding `cinnabar-join:1?relay=…&phrase=…`, or the 24 numbered words (`W`); *Join* accepts that text pasted into its phrase field and takes the relay from it. It assumed the other device scans the code or someone types the words. Joining a browser on the same computer, the owner could do neither: the dialog has no *Copy*, unlike set-up's phrase page (ADR 139), and selecting the words copied their numbers with them.

## Decision

1. **Add a device has *Copy*** on its code and words pages, beside *Show the words* / *Show the code*, and the same key as *Copy owner id* (`Mod+C`, ADR 144: a declared key and a button, not a palette command; while text is selected the key copies that, as anywhere). It copies the code's text, `joinText`, so *Join* on the other device takes one paste, with the relay in it. Its toast: "Copied: paste it into Join on the other device."
2. **A selection of shown words copies only the words** (set-up's and Add a device's): the numbers stay on screen but outside any selection, so what is copied is the words in order, which *Join* reads (any whitespace between them).

## Where this lives

- The toast's words: core's `account.ts` (`JOIN_TEXT_COPIED`), beside `joinText`; the key: `ADD_DEVICE_KEYS.copy` (`packages/core/src/commands/keymaps.ts`).
- The button and key: `packages/ui/src/components/AddDeviceDialog.vue`; the copy: `copyNow` (`apps/app/src/state/copy-now.ts`, as the phrase and the owner id are copied); the numbers: `packages/ui/src/components/PhraseWords.vue`.
- Spec: [UI-80].

## Sync impact

None: it copies what this device already holds.

## Consequences

The clipboard holds the phrase after *Copy*, as after set-up's *Copy*: the key to all the data, wherever the clipboard goes (a clipboard history, another device's shared clipboard). The dialog's warning page already says what the code is.

## Revisit if

The phone app (phase 5) opens a link more easily than it reads pasted text.
