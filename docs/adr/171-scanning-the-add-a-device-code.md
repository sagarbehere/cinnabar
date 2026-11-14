# 171. Scanning *Add a device*'s code: a scanner in the web app, behind a camera allowed for the app itself

- Status: accepted (by owner, 2026-10-22, in conversation: Q96 option 1, "a scanner in the app", then "go ahead with R-206 first, then the scanner"; to be tried in the installed app, and taken out if its camera fails there); the details below the choice accepted (by owner's delegation, 2026-10-20), D33; amended by ADR 207 (proposed: the scanner in the iOS app)
- Date: 2026-10-22
- Amends: ADR 147 (decision 2's `Permissions-Policy`: the camera for the app's own origin), ADR 146 (decision 3: the phone scans the code with Join's scanner in Phase 5; decision 5: jsQR, a dependency of `packages/ui` that ships, loaded only when Join scans), ADR 141 (the decoder ships)

## Context

*Add a device* shows a code holding `cinnabar-join:1?relay=…&phrase=…` ([UI-80], ADR 146); *Join* takes that text pasted, or the 24 words typed ([UI-23], ADR 149). The iPhone, the device that most needs to join, can't scan it: the web build turns the camera off (`Permissions-Policy: camera=()`, ADR 147), and the decoder the tests use (jsQR, ADR 141) is a development dependency. The iOS Camera app can't hand a `cinnabar-join:` text to the installed app, and an `https://` code would open a Safari tab, whose storage isn't the installed app's (the owner's check, 2026-10-22) and whose history would keep the phrase. Pasting works through Universal Clipboard only between devices on one Apple account. The owner chose a scanner in the app (Q96), to be tried on the iPhone in the installed app.

## Decision

1. **Join's page gets *Scan the code*** where the app runs in a browser that offers a camera (`navigator.mediaDevices.getUserMedia`), not in the desktop app, which shows codes rather than scans them. It has no key of its own, unlike the dialog's *Copy* (ADR 144) and *Export first* ([UI-23]): it is for a device with a camera, held in the hand, and Tab reaches it (D35). It shows the camera's picture in the dialog, the back camera first, with *Cancel* (Esc), which goes back to the fields.
2. **A code read fills Join's fields**: the phrase and the relay, read by `readJoinText` (core, the reader the pasted text goes through), and the page shows them; *Join* (or *Join and replace*) stays the person's click. A code that isn't one this app made is read past: the scanner keeps looking.
3. **The decoder is jsQR** (ADR 141 already decodes the app's codes with it in tests), moved to a dependency of `packages/ui` and loaded only when *Scan the code* is pressed, so the app's first load doesn't carry it.
4. **The camera is allowed for the app's own origin**: `Permissions-Policy: camera=(self), microphone=(), geolocation=()` on the web host and the preview server; no other origin, no frame, gets it. The stream stops when the code is read, at *Cancel*, and when the dialog closes or leaves Join's page.
5. **When the camera can't be used** (refused, none, or the browser's error), the page says so in words core holds ("The camera isn't available here. Allow it in this device's settings, or paste the text or type the words."), and the fields stay as they were; a read that fails (the decoder didn't load, or threw) says "The scanner couldn’t start. Try again, or paste the text or type the words.", since the camera worked (R-231).
6. **Taken out if it fails on the iPhone**: if the installed app can't get the camera, the button and the policy change go (Q96 option 2: paste stays), in one commit that says why.

## Where this lives

- `packages/ui/src/logic/qr-scan.ts`: `readCode(picture)` (the jsQR call, the one place the decoder is named; dark on light only, as the app draws its codes), `scanCamera(video, wanted, host)`: the stream, the frame loop on the window's animation frames, and `stop()`, the camera let go however it ends (a read, *Cancel*, a failed read, the camera taken away); and `browserCamera(window)`, the host, injected so the logic is tested with a fake.
- `packages/ui/src/components/SyncDialog.vue`: the button, the camera's view, *Cancel* (Esc; Enter does nothing while it scans); its `camera` from the app (`apps/app/src/App.vue`: not Tauri, and `getUserMedia` present).
- `packages/core/src/account.ts`: the scanner's words beside `joinText` and `readJoinText`.
- `scripts/lib/csp.ts`: `webHeaders`' `Permissions-Policy`; `tests/integration/web-headers.test.ts`.
- Spec: [UI-23] (Join's page), [UI-80] (the code is scanned by *Join*'s scanner).

## Sync impact

None: it fills two fields; *Join* is unchanged.

## Consequences

- The iPhone joins by pointing it at the Mac's screen; paste and typing stay.
- One more permission the web app can ask for, for its own origin only.
- jsQR (131 KB minified, 47 KB gzipped, its own chunk) is fetched only by a device that scans; the service worker precaches it, so the installed app scans offline.

## Revisit if

The installed app on the iPhone can't use the camera (decision 6), or jsQR fails to read the app's codes from a screen (ADR 141's "Revisit if" too).
