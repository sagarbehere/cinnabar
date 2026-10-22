# 146. Adding a device: a warning, then the code until Done, and the words on request

- Status: **accepted (by owner, 2026-10-19, in conversation)**: the two steps as rendered, without the countdown (the code stays until *Done*); Esc closes it too; the app's own text in the code, of three shown (its own text; a link to the web app; waiting for the phone); a "Show the words" toggle, of three (a toggle; the words always under the code; the code only); jsQR, dev only, to decode it back in the test; amended by ADR 149 (Copy copies the code's text; a selection of the words leaves their numbers out) Decisions 3 and 5 amended by ADR 171: the phone scans the code with Join's scanner, and jsQR is a dependency of `packages/ui`, loaded only when Join scans (Phase 5).
- Date: 2026-10-19
- Amends: ADR 137 decision 5 (the code was hidden again after a minute); ADR 141 (names the test's decoder)

## Context

ADR 137 decision 5: Settings → Sync → *Add a device* shows a QR code holding the phrase and the relay, only after a warning, hidden again after a minute or on leaving the screen; typing the 24 words stays possible. ADR 141 chose `uqr` to draw it, its output tested by decoding it back. In phase 4 nothing here scans a code (the Mac and a browser); the phone app (phase 5) will. Rendered: a box in Settings → Sync opening a dialog, a warning first and then the code.

## Decision

1. **A box in Settings → Sync,** above *Remove sync*, opens a dialog (*Add a device…*, also in the palette). Its first page warns that the code is the key to all the data; *Show the code* (Enter) goes on. Nothing secret shows before it.
2. **The code stays until *Done*** (Enter), Esc, or closing; there is no countdown. While it shows, the dialog holds the keys, so nothing else is reached without closing it.
3. **The code holds the app's own text:** `cinnabar-join:1?relay=<relay>&phrase=<the 24 words, joined by +>`. Only Cinnabar reads it: *Join* accepts it pasted into the phrase field, taking the relay from it; the phone app scans it in phase 5. A camera app shows only text; nothing becomes a link, and nothing reaches a browser's history.
4. **"Show the words"** swaps the code for the 24 numbered words, as set-up shows them, and "Show the code" swaps back: one form of the secret on screen at a time. A key (`W`) does the same.
5. **jsQR (1.4.0, Apache-2.0, no dependencies), pinned exactly, as a dev dependency of `packages/ui`,** decodes the code in a unit test; it never ships.

## Where this lives

- The text in the code, and reading it back: core, `packages/core/src/account.ts` (`joinText`, `readJoinText`), with the Join page's check (`joinPlan`).
- The dialog: `packages/ui/src/components/AddDeviceDialog.vue` (`uqr`'s modules drawn by `qrModules`, ADR 141); its state and command in `apps/app/src/state/sync.ts` and `packages/core/src/commands/sync.ts`.
- Spec: [UI-80] (the box and the dialog); [UI-23]'s *Join* takes the code's text.

## Sync impact

None: it shows what this device already holds.

## Consequences

The phone app needs a scanner in phase 5 that reads the same text. A screenshot of the open dialog holds the phrase, as a photo of the words would.

## Revisit if

The phone app opens a link more easily than it scans, or a code needs a version 2 (the `1` in the text).
