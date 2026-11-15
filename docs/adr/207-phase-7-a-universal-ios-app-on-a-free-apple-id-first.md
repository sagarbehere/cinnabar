# 207. Phase 7: one universal iOS app from the same code, on a free Apple ID first; its units, its spike and its exit

- Status: **accepted (by owner, 2026-11-15, in conversation: "I'm accepting ADR 207 as proposed")**; its answers to Q125–Q132 the owner's (2026-11-13 and 2026-11-14, in conversation); decisions 4 and 9 to be amended by ADR 208 (proposed: background refresh on iOS), decision 3 amended by ADR 209 (a reinstall starts as a fresh install)
- Date: 2026-11-14
- Amends: ADR 016 (the iPhone gets a native app; the PWA stays first-class until this phase's exit, then keeps a floor), ADR 140 (the phrase in the iOS Keychain), ADR 171 (the scanner in the iOS app), ADR 199 decision 1 (Phase 7's first question, answered)

## Context

ADR 199 made Phase 7 a native iOS and iPadOS build wrapping the existing code, so that the phone and the iPad remind as the Mac does. The 2026-11-13 architecture review listed what an iOS target needs (its *Readiness for Phase 7*, twelve points, and R-443: "the Mac app" is decided four ways, by Rust `cfg`s, a capability's platform list, a bare `isTauri` and a user-agent sniff, so an iOS build would fail every plan, keep the phrase in `localStorage` and lose the scanner), and asked Q125–Q132. The owner answered them on 2026-11-13 as recommended, and on 2026-11-14, for how the devices are signed:

- **A free Apple ID first** (Xcode signed in, a Personal Team): the iOS Simulator and the owner's 13" iPad Pro only. **Never Developer Mode on the owner's iPhone** (its banking apps). A free install stops opening after 7 days and is re-signed from Xcode.
- **The $99 Apple Developer Program and TestFlight for the iPhone** once the iPad build works; this phase's exit needs it (Q125, re-asked 2026-11-14).
- **One universal build** for iPhone and iPad.
- **Beside Phase 6's week** (2026-11-13 to 2026-11-20 at the earliest): the native app on a throwaway account; changes to shared code reviewed, not deployed, until Phase 6's exit is recorded.

## Decision

### What the native app is

1. **One universal Tauri 2 iOS app** (iPhone and iPad), built from `apps/app` as the Mac app is: the same Vue code, the same storage (Evolu over OPFS in WKWebView, under `tauri://localhost`), the phone's arrangement on an iPhone and on an iPad held in portrait as the PWA has it today. Its minimum iOS is the lowest the spike (decision 9) proves the storage on, never under 15 (the notifications plugin's floor).
2. **One host description, never a guess** (R-443): the shell says what it is and what it offers at launch (a `shell_offers` command answered from the same `cfg`s that compile the plugins), as `Shell = { kind: 'browser' } | { kind: 'tauri'; os: 'macos' | 'ios' }` with its capabilities (phrase store, notifier, scanner, updates, keeping, the OS's name), in `apps/app/src/host.ts`. Every gate reads it; `isTauri` stays only for Evolu's SharedWorker workaround (ADR 014); nothing reads the user agent for it. Guard: `AppOptions` takes the host description, `Notifier` and `PhraseStore` are built only from it, signature `is-tauri-outside-platform`.
3. **What the iOS app gets from the shell** (Q126, Q128):
   - the phrase in the **iOS Keychain** (`keyring`'s apple-native store: a generic password, this app's access group, not synchronizable), which **survives deleting the app**: a reinstall opens the same account on an empty database and syncs it back (ADR 140 decision 4, B-22), said in [SYNC-21];
   - **Join's camera scanner** ([UI-23], ADR 171), with `NSCameraUsageDescription`; the Mac app still shows codes and doesn't scan;
   - **reminders** through tauri-plugin-notifications, as on the Mac ([UI-106]–[UI-110]); the link to the notification settings in a few lines of Swift (`UIApplication.openNotificationSettingsURLString`), not `open`;
   - **the words name the OS** that holds the setting ("iOS has notifications off for …", *Settings* against *System Settings*), from the host's OS name (Q128, R-444's rest);
   - **no in-app update banner** (updates come from TestFlight, later the App Store) and **no keeping ask** (the spike decides whether the app's container needs one).
4. **A phone opened rarely reminds less** (Q129): the plan is made only while the app runs, so after 7 days unopened it reminds nothing more, and another device's changes reach its reminders only when it opens (a click on a stale one already says "That task is done"). Accepted and said in [UI-108]; the spike measures iOS's background refresh, and a later ADR may use it.
5. **A reminder shows on each device whose switch is on** (Q132): the per-device switch ([UI-106]) is the answer; the owner confirms it in the week after the phone reminds.

### How it is built and signed

6. **The identifiers** (Q130): the bundle id `com.codemastery.cinnabar` (ADR 029, `app-info.ts`) is the default, overridable by an environment variable read only in `scripts/lib/tauri-config.ts`; the team id only from the environment (Tauri's `APPLE_DEVELOPMENT_TEAM`), never in a file, so a fork builds under its own team. ADR 154 stays for the Mac's debug builds.
7. **The config**: `tauri-config.ts` emits `tauri.conf.json` plus `tauri.macos.conf.json` and `tauri.ios.conf.json`, all under `gen:check` (the Mac's window size and `dmg` move to the macOS file). **The build number** TestFlight needs to rise is the commit count of the build's commit on `main` (`git rev-list --count`), beside ADR 150's version line; `version` stays the marketing version. `ITSAppUsesNonExemptEncryption` is false from the first build (Q131: only standard algorithms, the mass-market exemption; the owner reads Apple's question before the first upload).
8. **`gen/apple`** (the Xcode project `tauri ios init` writes) is committed, with no team id in it, so the Info.plist keys, entitlements and the Swift for the settings link are reviewed like code; `isCode` covers all of `src-tauri/` but `target/` and `gen/schemas/` (R-443's step), so its changes are reviewed and run the checks.

### The order of work

9. **Units, each reviewed and pushed as any unit; the native app installed only on the throwaway account until the exit:**
   - **Unit 0, the host description** (decision 2, R-443): shared code; no behaviour changes on the Mac or the web, so it can deploy after Phase 6's exit.
   - **Unit 1, the shell builds for iOS**: the Rust `cfg(any(macos, ios))` for the plugin and `keyring`, the capability's `"iOS"`, the three configs (decision 7), `gen/apple` (decision 8); the app runs in the Simulator.
   - **Unit 2, the storage spike** (Q127), on the iPad, as ADR 014's gate G3 did for the web: an account made, synced and filled with the 10,000 tasks; then a force-quit, a reboot, a reinstall over it (an update), and storage pressure (the iPad nearly full): every time the account opens as it was, without a full re-sync. Also measured: iOS's background refresh (Q129), and a reminder's click on a killed app (the readiness list's point 7). Written up as this ADR's *As built*. **If the storage doesn't hold, the phase stops** and the owner decides.
   - **Unit 3, reminders on iOS**: the notifier, the permission's states (provisional and ephemeral read as granted), the settings link, the words per OS (decision 3); [UI-106]–[UI-108] amended.
   - **Unit 4, the phrase and the scanner**: the Keychain store, the scanner, the camera's usage string; [SYNC-21], [UI-23] amended.
   - **Unit 5, the native phone checks**: the safe areas, the keyboard's inset, the back swipe and the status bar in the shell; a manual iOS checklist in `docs/runbooks.md` (no tool drives the Tauri shell on iOS; the readiness list's point 11), run on the iPad before TestFlight.
   - **Unit 6, TestFlight**: the program paid, the app's record in App Store Connect, an upload script beside the deploy scripts, the build on the owner's iPhone; the spike's "week away" check on this build (a free install stops opening after 7 days).
10. **The exit** (Q125): the native app the owner's daily app on the iPhone and the iPad for a rolling week without data loss, through the hand checks Phase 5 asked of the PWA; reminders shown on both; every Phase 7 spec ID tested or marked manual. Then the PWA on iOS keeps a floor rather than first-class: no new iOS-only PWA features, its existing ones kept working (the update banner, the storage ask, the share sheet, the scanner), and a short PWA check on the iPhone before each later phase's exit. Whether to list the app on the App Store, paid or free, is decided after this phase, with the relay for buyers.

## Where this lives

the host description (a new `host.ts` in `apps/app/src/`, unit 0), `apps/app/src-tauri/` (`Cargo.toml`, `src/lib.rs`, `capabilities/`, `gen/apple/`), `scripts/lib/tauri-config.ts`, `scripts/lib/paths.ts` (`isCode`), `apps/app/src/account-key.ts`, `apps/app/src/tauri-notifier.ts`, `packages/core/src/reminders.ts` (the words); `docs/spec/sync-security.md` [SYNC-21], `docs/spec/ui.md` [UI-23], [UI-106]–[UI-108]; `docs/runbooks.md` (the iOS checklist, the upload); `docs/phases.md`'s Phase 7.

## Sync impact

None of its own: the iOS app is one more device of the account, syncing through the relay as the Mac app and the PWA do. The spike (unit 2) proves its storage keeps what it synced.

## Consequences

- The owner's iPhone gets the native app only through TestFlight: the exit costs the $99 program.
- Two apps can be on one iPhone (the PWA and the native app), each its own device of the account, as a Safari tab and the PWA are today (Q97).
- A reinstall reopens the same account; to start over is *Erase this device's data* ([UI-93]) first.
- Anyone else running Cinnabar needs a Mac, Xcode and an Apple account of their own for the native app; the PWA stays their way onto an iPhone.

## Revisit if

The spike fails on iOS's storage; Apple's free signing stops allowing the iPad; or the owner wants the App Store (a listing changes the build number, the review and the PWA's floor).

## As built

- **Unit 0** (2026-11-15, be4d865, ba2d540): `host.ts` and `shell_offers` as decision 2 says, but `Host` holds only what something reads (R-490, fbd8c09): its offers (`keychain`, `notifier` as the OS's name, `scanner`, `updates`, `keeping`), not decision 2's `Shell` union, which nothing read; the shell's `os` may also read `'other'` (a fork's Linux or Windows build), inside `hostOf`. The notifier and the phrase store are built only from the host (`deviceNotifier`, `devicePhrases`); `AppOptions` was to take it with its first store reader (B-153, D163); unit 3 served that reader through the notifier instead (D164).
- **Unit 1** (2026-11-15): `cfg(apple)` (build.rs: macOS or iOS) compiles keyring, the notifications plugin and the phrase commands in, the same predicate as Cargo.toml's target table; the settings link stays macOS's until unit 3. On iOS `shell_offers` offers neither the Keychain nor reminders yet: units 4 and 3 turn them on with `cfg!(apple)`, the predicate that compiles them in (review F3 of 972bae2). The capability lists `"iOS"`. The three configs (decision 7), the oldest iOS 15.0. `gen/apple` committed (no team id; its iOS icons from the square icon, `npm run icons`); its bundle id, version and oldest iOS are the configs' (a test; a change reruns `tauri ios init`). `ITSAppUsesNonExemptEncryption` false from this first build, in `src-tauri/Info.ios.plist`, which Tauri merges into the Info.plist at each build. Every Info.plist key of ours is written there and only there; the committed Info.plist is the build's output, held to it by a test (R-489). **The team id:** Tauri reads `APPLE_DEVELOPMENT_TEAM` over `bundle.iOS.developmentTeam` (its config schema says so), confirmed. The Simulator build runs and opens an account. The build number and the bundle-id override come at build time with unit 6 (B-154): a generated config holding a commit count would always be stale to `gen:check`.
- **Unit 2, the storage spike** (2026-11-15, on the owner's iPad Pro 13-inch (M5), iPadOS 27.0, a debug build of 25e4a0f signed by the free Apple ID's team): **unsynced, by the owner's choice** (a throwaway account the relay doesn't admit; with no relay to refill it, a loss would show as missing tasks, so it is the stricter test of the storage). The 10,000 tasks of `npm run large-export` imported into an empty account in about 5 s; one task added by hand after it (10,001). A force-quit, a reboot, and a new build installed over the old one (an update): each time the account opened as it was, 10,001 tasks and the hand-added one, the list shown at once (the Inbox a moment late the first time after the update). **Deferred by the owner (2026-11-15):** storage pressure (B-155), and with it the measure of iOS's background refresh (Q129: nothing uses it, decision 4); both before the exit. A reminder's click on a killed app is tried with unit 3's build. The minimum iOS stays 15.0 until then.
- **Unit 3, reminders on iOS** (2026-11-15): `shell_offers` offers the notifier on `cfg(apple)`; the `Notifier` carries its OS's name, so Settings' words name it (`notifyWords`, D164; B-153 closed: `AppOptions` takes no host); the button *Open notification settings* opens the app's page in iOS's Settings through UIKit from Rust (objc2, the crates Tauri's iOS runtime already builds), not Swift: decision 3's "a few lines of Swift" would need a plugin package, and the page opens on iOS 15 where the notifications page's constant doesn't exist (D164). The plugin already reads provisional and ephemeral permission as granted. In the Simulator the app starts with the notifier and the plugin withdraws what earlier runs left (its log), with no error. **Still to try on the iPad** (no taps in the Simulator from here): the permission dialog, a reminder with the app closed and killed (unit 2's leftover), the settings link (compiled for iOS and reasoned, not yet seen opening: review F3 of 8f5dc39), a click.
- **Unit 4, the phrase and the scanner** (2026-11-15): `shell_offers` offers the Keychain on `cfg(apple)`; `keyring`'s iOS store is a generic password in the app's own access group, not synchronizable, readable while the device is unlocked (which ADR 208's background wake would meet: its Q135). In the Simulator: an install over a build that kept the phrase in `localStorage` moved it to the Keychain and opened the account; the app deleted and installed again found the same item, unchanged, and opened with it ([SYNC-21]). The scanner is offered where iOS's web view has a camera, with `NSCameraUsageDescription` in `Info.ios.plist`. **Still to try on the iPad:** the scanner (the Simulator has no camera; whether the web view asks for the camera once or twice), and the Keychain across a reinstall on the device.
- **ADR 209 built** (2026-11-15): a reinstalled native app starts as a fresh install (`keychainPhrases`' mark, `forget_phrase`, `hasDatabaseFiles` for an install from before the mark). In the Simulator: an update over the old install kept its Keychain item and account; deleting and installing again made a new item and a new account, Today with its header and + button.

