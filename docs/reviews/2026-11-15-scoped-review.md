# Scoped review, 2026-11-15 (ADR 170)

Reviewed up to: `54f1751f`

**The sweep** (`perf:sweep`, ADR 186 decision 4, as amended 2026-11-14), run by the author alone on 54f1751 (HEAD, after its full run passed): **passed**, 2 passed, 24.0 min. The only jobs over their ceilings were the ones B-101 excuses (they write every task): `task.toggleComplete` {"queries":107,"rows":2}, `task.delete` {"queries":205,"rows":0}, and the Trash after every task is deleted (its set-up, `task.delete`). Nothing to report from it.

Range: `4f9318d8..54f1751f`, 35 commits. The product commits are:
- The fixes of the 2026-11-14 report, R-477–R-486, with their reviews' follow-ups (23ef7f2, 13c2b37, 301008c, 92b4f2b, d0adebd, 7d97105, 8ba6cb4, 55ce758, 6ab6529, 9e95fed, 6262bb3, 54aef68, afcd563, 644a112).
- ADR 207 (Phase 7, the iOS app): unit 0, the host description (be4d865, ba2d540: `host.ts`, `shell_offers`, `deviceNotifier`, `devicePhrases`, signature `is-tauri-outside-platform`); unit 1, the shell builds for iOS (972bae2, 01f3bab: `cfg(apple)`, the three configs, `gen/apple`, `isCode`); unit 3, reminders on iOS (8f5dc39, fc178c4, 8a72785: `Notifier.os`, `notifyWords`, the iOS settings link through UIKit); unit 4, the Keychain and the scanner on iOS (4b284b1, 54f1751).
- 112d390: ADR 170 amended (a commit fixing the last report's findings doesn't count toward the next).
- ADR 208 is proposed and not built. It is read here only against ADR 207's *As built*.

The concepts reviewed, each searched across the repo:
- **What the app runs in and what it offers:** `Host`, `hostOf`, `resolveHost`, `ShellOffers`, `shell_offers`; every `isTauri`, `__TAURI_INTERNALS__` and `userAgent` read in product code; `platformName` and `keyPlatform`, and the keep-data `BrowserHost` (`browserHost`, `inSafariTab`, `hazedTop`); every reader of `host.*`; the scanner's gate (`browserCamera`, `SyncDialog`'s camera); the keeping ask and the service worker's gates.
- **The native platforms as the build states them:** `cfg(apple)` (build.rs), Cargo.toml's target tables, `#[cfg(target_os = …)]` in lib.rs, the capabilities' `platforms`, `tauri.conf.json` and its macOS and iOS files (`tauri-config.ts`, `gen.ts`, `gen:check`), `cspFor`'s targets, `isCode`.
- **The iOS project's keys:** `Info.ios.plist`, `gen/apple/cinnabar_iOS/Info.plist`, `project.yml`, `project.pbxproj`, the entitlements, and what `tauri-config.test.ts` ties together.
- **Words that name an OS or an app:** every "macOS", "System Settings", "Mac app" and "desktop app" in `packages/*/src`, `apps/app/src`, `docs/spec`, `docs/owners.md`; `notifyWords`, `NOTIFY_WORDS`, `NotifyOs`, `NOTIFY_OS`; the command titles `settings.notifySettings` and `settings.notifyOn`; `showProblem`'s labels in `state/reminders.ts`.
- **The phrase store:** `devicePhrases`, `keychainPhrases`, `browserPhrases`, `read_phrase`, `keep_phrase`, the `phrase-store` signature, and [SYNC-21] as amended.
- **The notifier's run:** `Notifier.startRun`, the reminders' `startRun` (`tried`, `started`), `withdraw`, the gone `startFresh` and `leftoversWithdrawn`, `oneWaiting` (`runner.ts`) and its callers, signature `hand-made-one-waiting`, `hand-made-queue`'s move to `command-signatures.ts`.
- **The R-477–R-486 fixes, checked to be whole:** `formatDate` parameters in core (signature `injected-day-formatter`); `NEAR_DAY_WORDS` and every quoted "Today", "Tomorrow" or "Yesterday" in product code; `instantOrNull` and `textOrNull` over the timestamp columns; `CHIP_TEXT`, `INHERITED_TEXT`, `SET_WITH_P_TEXT` against their commands; `quickMarker`, `SettingsField`, `isSettingsField`; `newTaskGroups`; `.no-select` and `.selectable` against every `user-select`; ADR 170's `reportFindings` and `productCommits`.

Read first:
- The backlog. B-139 asked for `build.rs`'s first comment ("Without Xcode (the standing decision)") to be reworded "with the file's next change". 972bae2 changed `build.rs` and left the comment as it was. B-139 is still open, so it is not repeated here; its trigger has passed. B-143, B-144, B-145 and B-150–B-155 are open and not repeated.
- The 2026-11-14 report: every finding, R-477–R-486, is done, and each was checked to be whole (above). The 2026-11-13 report's R-443 says done. Its *Spec/ADR* line listed [UI-107] among what Phase 7's ADR amends, and ADR 207 left it out (R-487).
- ADR 207 with its *As built*, ADR 208, D163, D164; [SYNC-17], [SYNC-18], [SYNC-21], [SYNC-22], [UI-23], [UI-40], [UI-106]–[UI-110]; lessons 1, 8 and 14.
- Checks run here, read-only: `npm run arch:check` stayed within the baseline (18 violations, 161 lines or points over the size limits, 16 duplicated lines). `cargo check` was clean on the host target and on `aarch64-apple-ios-sim`.

#### R-487 Phase 7 swept "macOS" but not "the desktop app" or "the Mac app" where any native app is meant: two security and storage rules, the browser's reminder words and a dozen comments still say the iOS app doesn't exist
- **Severity:** debt
- **Evidence:** fc178c4 ("no comment says macOS where the OS is meant") swept only the word *macOS*. The same idea, "the shell is the Mac", survives in its other forms:
  - **Spec:**
    - [SYNC-17] (`docs/spec/sync-security.md:21`) says "In the Tauri desktop app, Evolu runs with its one-tab SharedWorker fallback". `apps/app/src/platform.ts:5-6` removes SharedWorker in any Tauri shell, the iOS app included.
    - [SYNC-18] (`:22`) says "The built desktop app runs under a strict Content-Security-Policy". The iOS build takes the same `tauri.conf.json` policy.
    - [SYNC-22] (`:52`) says "the desktop app's Content-Security-Policy".
    - [UI-40] (`docs/spec/ui.md:120`) says "not the desktop app, whose data is kept like any app's". `host.ts:39` gives the iOS app `keeping: false` too.
    - [UI-107] (`ui.md:170`) and `NOTIFY_WORDS.browser` (`packages/core/src/reminders.ts:46`) give the web app's words: "Reminders come from the Mac app."
    - [UI-109] (`ui.md:172`) says "macOS delivers those due while the app was closed".
  - **Code and docs:**
    - "the desktop app" where a native app is meant: `packages/core/src/keeping.ts:3`, `commands/registry.ts:217`, `:219`, `packages/ui/src/components/SettingsScreen.vue:71`, `apps/app/src/App.vue:31`, `service-worker.ts:2`, `keep-data.ts:2`, `state/keeping.ts:3`, `:41`, `state/updates.ts:2`, `state/sync.ts:43`.
    - "the Mac app" where any WKWebView shell is meant: `packages/storage/src/evolu/web.ts:21` and `evolu/delete.ts:2`.
    - `docs/owners.md`'s *Keeping the data* row says `browserKeeping` is "null in the desktop app".
    - The CSP's target is `'mac'` (`scripts/lib/csp.ts:7`, `tauri-config.ts:10`).
    - Cargo.toml's `description` says "(desktop shell)".
  - **The finding it continues:** R-443's *Spec/ADR* line (`docs/reviews/2026-11-13-architecture-review.md:58`) named [UI-107] among the rules Phase 7's ADR amends, and ADR 207's *Where this lives* lists only [UI-106]–[UI-108]. R-443 is half done in this respect.
- **Canonical:** "a native app" (or "the shell") where every Tauri build is meant; "the Mac app" only where the rule is the Mac's alone (its window hidden in [UI-90] and [UI-108], `open` in lib.rs). The CSP target is named `'native'`.
- **Steps:**
  1. Reword [SYNC-17], [SYNC-18], [SYNC-22], [UI-40] and [UI-109] to "a native app" (or "the OS delivers", for [UI-109]). [SYNC-17] and [SYNC-18] are claims about storage and security, so their words must cover the iOS build they already govern.
  2. Rename `CspTarget`'s `'mac'` to `'native'`.
  3. Reword the comments and the owners' row listed above, and Cargo.toml's description.
  4. Change [UI-107]'s words and `NOTIFY_WORDS.browser` after the owner answers the open question below.
- **Spec/ADR:** spec edits. [UI-107]'s words need the owner's answer: until Phase 7's exit the iOS app reaches only the throwaway account, so should the browser keep saying "the Mac app" until then, or name both apps now?
- **Guard:** a signature, `desktop-app-wording`: `\bdesktop app\b` in `packages/*/src`, `apps/*/src` and `docs/spec`, allowed nowhere. The phrase can't tell the Mac app from a native app any more, and "the desktop's arrangement" is a different phrase that passes. "The Mac app" can't be told apart by a check; the reviewer reads each new one.
- **Lessons:** 1 (the class fixed only where it was named: the sweep searched one word of the idea) and 14. R-443's guard (`is-tauri-outside-platform`) sees code, not words.
- **Status:** done but [UI-107]'s words (this unit): [SYNC-17], [SYNC-18], [SYNC-22], [UI-39], [UI-40], [UI-81], [UI-82], [UI-109], [CMD-53] say "a native app" (or "the OS"); the comments, the owners' row and Cargo.toml's description; the CSP target `'native'`; signature `desktop-app-wording`. [UI-107] and `NOTIFY_WORDS.browser`: the owner's words (OQ-29, resolved 2026-11-16), in a later unit.

#### R-488 The native platforms are stated in four places, and only two of them are tied together: the capability's list can drift, and lib.rs writes the same command list twice
- **Severity:** minor
- **Evidence:**
  - `apps/app/src-tauri/Cargo.toml:29` names the native platforms as `cfg(any(target_os = "macos", target_os = "ios"))`.
  - `build.rs:26` names them again (`matches!(os, "macos" | "ios")` → `cfg(apple)`). The two comments tie these first two to each other (`Cargo.toml:28`, `build.rs:23`).
  - `capabilities/notifications.json:5` names them a third time (`"platforms": ["macOS", "iOS"]`). Nothing ties this list to the other two. Its drift was half of R-443, and it shows only in the built app ("not allowed" from the plugin), which no automated test runs.
  - `src/lib.rs:80-83` registers `[shell_offers, phrase::read_phrase, phrase::keep_phrase, open_notification_settings]` twice, once under `#[cfg(target_os = "macos")]` and once under `#[cfg(target_os = "ios")]`, letter for letter. The two `open_notification_settings` functions share a name, so one `#[cfg(apple)]` line registers the right one on each OS.
- **Canonical:** `cfg(apple)` is the code's predicate. lib.rs has one `#[cfg(apple)]` handler line beside its `#[cfg(not(apple))]` one, and the capability's platforms are what `cfg(apple)` names.
- **Steps:**
  1. Fold the two handler lines into one `#[cfg(apple)]` line.
  2. Add a test in `tests/integration/tauri-config.test.ts` that reads Cargo.toml's target table, build.rs's `matches!` and the capability's `platforms`, and checks that they name the same OSes.
- **Spec/ADR:** none.
- **Guard:** that test.
- **Status:** done (this unit): one `#[cfg(apple)]` handler line in lib.rs; `tauri-config.test.ts` holds Cargo.toml's target table, build.rs's `cfg(apple)` and the capability's `platforms` to the same OSes (fails when the capability drops `iOS`).

#### R-489 The iOS app's Info.plist keys live in three committed files, and none of them is named as the place an author writes a key
- **Severity:** minor
- **Evidence:**
  - `apps/app/src-tauri/Info.ios.plist:6-10` holds `ITSAppUsesNonExemptEncryption` and `NSCameraUsageDescription`. ADR 207's *As built* says Tauri merges this file into the Info.plist at each build.
  - `gen/apple/cinnabar_iOS/Info.plist:43-46` holds both keys again: a committed copy of the merge's result.
  - `gen/apple/project.yml:39-55` (`info.properties`) holds the rest of that Info.plist, which xcodegen writes out again when `tauri ios init` runs.
  - ADR 207 decision 8 says the Info.plist keys are reviewed in `gen/apple`. `tauri-config.test.ts:39-48` ties the bundle id, the version and the oldest iOS across `project.yml` and the pbxproj, but no key of ours.
  - A key written straight into the committed Info.plist, or the camera string changed in one file only, stays wrong until the next build rewrites it. The diff then shows up in an unrelated commit.
  - *Suspicion, not confirmed:* whether `tauri ios init` or xcodegen keeps a key that exists only in the committed plist. It wasn't run here.
- **Canonical:** `Info.ios.plist` holds every key of ours. `gen/apple/cinnabar_iOS/Info.plist` is output that is held to its sources.
- **Steps:**
  1. Add a test beside the pbxproj one: every key of `Info.ios.plist` appears in the committed Info.plist with the same value, and every other key of the committed Info.plist is one of `project.yml`'s `info.properties` (or Tauri's own `CFBundle…` keys).
  2. Say in ADR 207's *As built* which file an author edits.
- **Spec/ADR:** a line in ADR 207's *As built*.
- **Guard:** that test.
- **Status:** done (this unit): `Info.ios.plist` is where an author writes a key (ADR 207's *As built*); a test holds the committed Info.plist to it and to project.yml's `info.properties` (fails when a value drifts).

#### R-490 `Host.shell` has no reader, and "host" now names six different things in `apps/app/src`
- **Severity:** minor
- **Evidence:**
  - `Host.shell` (`apps/app/src/host.ts:18`) is read only in `host.test.ts`. Every gate reads `keychain`, `notifier`, `scanner`, `updates` or `keeping` (`account-key.ts:64`, `tauri-notifier.ts:16`, `App.vue:51`, `:144`, `service-worker.ts:25`).
  - D163 refused to add the host to `AppOptions` before its first reader because "an option no code reads is dead code (rule 6)". The same argument applies to this field.
  - Beside it, "host" means five more things:
    - keep-data's `BrowserHost` and `browserHost` (`keep-data.ts:17`, `:27`). App.vue renamed its variable to `browser` (`App.vue:56`) to make room for the new `Host`.
    - service-worker's `PageHost` (`service-worker.ts:20`).
    - storage.ts's sync host (`storage.ts:75-119`: `reload`, `signal`, `copy`, `show`).
    - phone-history's `d.host` (`state/phone-history.ts:69-156`).
    - download's `host` (`download.ts:32`).
  - In the iOS shell the keep-data host still gives `iosSafari: true` and `installed: false`, since WKWebView's user agent is Safari's. `keeping: false` keeps that out of `browserKeeping`, but `hazedTop` (`App.vue:57`) reads it. That will matter in unit 5 (the status bar), which is where `shell` would first be read.
- **Canonical:** `Host` is "the host description", the only type of that name. A field without a reader goes until it has one. Keep-data's facts are renamed for what they are, for example `BrowserFacts` (Safari on iOS, an iPhone or iPad, installed).
- **Steps:**
  1. Drop `shell` from `Host`. Its `os` is already used inside `hostOf`. Alternatively, keep `shell` and name unit 5's reader in a comment.
  2. Rename `BrowserHost` and `browserHost`, and `DESKTOP_BROWSER`'s type in `state/testing.ts`.
  3. Leave `PageHost` and the sync and history `host` parameters as they are. They are local parameter names, not types beside `Host`.
- **Spec/ADR:** none.
- **Guard:** the type. Knip's or ESLint's unused-member checks don't see an unread field of an object literal, so a reviewer item: a new `Host` field names its reader.
- **Status:** done (this unit): `Host.shell` dropped (a field joins `Host` with its first reader, its doc says); keep-data's `BrowserHost`/`browserHost` are `BrowserFacts`/`browserFacts`.

#### R-491 Whether the scanner is offered is decided by the OS in TypeScript, while what makes it work is the shell's: nothing ties the iOS scanner to its camera string
- **Severity:** minor
- **Evidence:**
  - `host.ts:39` offers the scanner when `os === 'ios' && browser.camera`.
  - ADR 207 decision 2 says the shell says what it offers, "answered from the same cfgs that compile" it, and lists the scanner among those capabilities. What makes the scanner possible is in the shell: `NSCameraUsageDescription` in `Info.ios.plist:9-10`. Its comment says iOS stops an app that opens the camera without it.
  - The other two offers come from `shell_offers` (`lib.rs:72`). The scanner comes from a TypeScript OS test, so a build or a fork without the plist key would still offer the scanner and be stopped the moment Join opens the camera. A Mac build given the key would still not scan.
- **Canonical:** either `ShellOffers` gains `scanner`, answered by the shell (`cfg!(target_os = "ios")`, the build whose plist carries the key), or the OS test stays and a test ties it to the key.
- **Steps:** the smaller step is the test, in `tauri-config.test.ts`: `hostOf({ os: 'ios', … }).scanner` is true only while `Info.ios.plist` has `NSCameraUsageDescription`. The fuller step is `shell_offers`' `scanner`, which `hostOf` reads.
- **Spec/ADR:** none ([UI-23] already says the iOS app scans).
- **Guard:** that test.
- **Status:** done (this unit), the smaller step: the same test checks `Info.ios.plist` carries `NSCameraUsageDescription`, which `hostOf`'s iOS scanner needs.

#### R-492 R-479's comment in `date-signatures.ts` sits above R-477's signature, and `raw-timestamp-read` has none
- **Severity:** minor
- **Evidence:**
  - `scripts/arch/date-signatures.ts:17-19` holds R-479's reason ("a completion, deletion or purge time read from `task` is an instant or null … through `instantOrNull`").
  - Below it, `:20-21` holds R-477's reason, and then comes `injected-day-formatter` (`:22`).
  - `raw-timestamp-read`, the signature that reason is about, is at `:25`, with no comment of its own, after `near-day-literal`.
  - The cause: 7d97105 added the comment while the signatures were in another order.
- **Canonical:** each signature's reason sits directly above it, as in the rest of the file.
- **Steps:** move `:17-19` to just above `:25`.
- **Spec/ADR:** none.
- **Guard:** none worth a check; minor.
- **Status:** done (this unit): R-479's comment above `raw-timestamp-read`.
