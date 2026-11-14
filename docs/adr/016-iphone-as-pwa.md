# 016. iPhone ships as a PWA, not a Tauri iOS app

- Status: accepted (by owner, 2026-09-27); amended by ADR 136 (the static host is Cloudflare Pages); amended by ADR 147 (a direct upload; the service worker waits for the person) and ADR 148 (persistent storage asked for when sync starts, or from Settings; by the installed app on iOS at launch, 2026-10-31); amended by ADR 207 (proposed: a native iOS app; the PWA first-class until Phase 7's exit, then a floor)
- Date: 2026-09-27
- Amends: ADR 001 (the iPhone app is a PWA, not Tauri iOS).

## Context

A native iOS app needs the Apple Developer Program (US$99/year) for anything beyond 7-day free provisioning. The owner does not want to pay it (brief §19.1, OQ-07). The Vue app already builds for the web (E2E tests run against the web build), and Evolu's primary target is the browser (SQLite in WASM on browser storage). Data safety comes from sync: every change reaches the relay and the Hermes replica, so losing a device's local copy is recoverable from the mnemonic.

## Decision

- On iPhone, the app is the web build installed as a **Progressive Web App** (Safari → Add to Home Screen): a web manifest plus a service worker that caches the app shell for offline launch.
- The web build is served as static files from the VPS on its own hostname through the Cloudflare tunnel, with an Access **Bypass** policy like the relay (ADR 011). Access login redirects break Home Screen apps, and the host serves only code, never data.
- Spike gate G3 becomes: data persists in a Home Screen web app in iOS Safari across force-quit and relaunch, and restore from the mnemonic works. It is checked on the owner's iPhone against a build served over HTTPS. Full Xcode is no longer needed.
- Desktop stays on Tauri 2 (ADR 001). Tauri iOS stays possible later.

## Consequences

- No Xcode, no signing, no 7-day expiry. Updates ship by deploying the static build.
- **No reminders on iPhone in v1.** iOS web apps can't schedule local notifications. Web Push would need a push server, which this project doesn't have. Revisit in Phase 6, for example a small push sender inside the agent service.
- iOS may evict web storage under severe storage pressure. Mitigation: request persistent storage (`navigator.storage.persist()`), and since everything syncs, eviction costs only unsynced offline edits. The user-facing docs say so.
- Trust: whoever controls the static host can serve code that reads the keys. The app host must be locked down like the relay.
- To keep a native app cheap later, platform features (notifications, key storage, file export) sit behind small interfaces in `apps/app`, with web and Tauri implementations. `core` and `filter` are platform-free already.
- Switching to Tauri iOS later means paying for the developer program, building the same Vue code with Tauri iOS, and re-running the old G3 check (Evolu inside the iOS webview). Existing users restore from the mnemonic and sync; there is no data migration.

## Revisit if

Reminders on iPhone become essential, iOS web storage proves unreliable in daily use, or the owner decides to pay for the developer program.
