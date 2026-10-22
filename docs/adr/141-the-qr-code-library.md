# 141. The QR code for adding a device: uqr

- Status: **accepted (by owner, 2026-10-18, in conversation)**: `uqr`, of the three choices shown (uqr, qrcode, leaving *Add a device* for later); amended by ADR 146 (the test's decoder, jsQR) and ADR 171 (jsQR ships, as Join's scanner)
- Date: 2026-10-18

## Context

ADR 137 decision 5: Settings → Sync → *Add a device* shows a QR code holding the recovery phrase and the relay, after a warning, hidden again after a minute or on leaving the screen. The app draws no QR code yet, and a new dependency needs an ADR (`docs/adr/README.md`).

The code holds the account's key, so the library must not send it anywhere or need anything the Content-Security-Policy refuses (ADR 093: no generated code, images only from the app or `data:`).

## Decision

**`uqr`** (unjs, MIT, no dependencies, about 10 KB), pinned exactly. It encodes in the page (`encode`); `packages/ui/src/logic/qr.ts` draws its modules as one SVG path (R-186: not uqr's SVG string, shown as markup): no canvas, no image URL, no network, nothing the CSP has to allow. Its output is tested by decoding it back in a unit test.

## Where this lives

- A dependency of `packages/ui`, used only by the component that shows the code (with *Add a device*, ADR 137 decision 5).
- Spec: the ID for *Add a device*, written with its code.

## Sync impact

None: it draws what this device already holds.

## Consequences

- One small dependency, read before upgrading, like every pinned one.
- `qrcode` (larger, with canvas and data-URL renderers the app wouldn't use) is the fallback if `uqr` stops being maintained.

## Revisit if

`uqr` is abandoned, or a phone camera fails to read its codes.
