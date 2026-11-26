# Apple's required-reason APIs against the iOS app (R-567): a draft for the owner

Draft, 2026-11-26, for the owner to check before any `PrivacyInfo.xcprivacy` is added (the owner: "Don't add a manifest until I've seen it"). **Settled the same day:** the owner said yes (no ITMS-91053 email had come); Apple's list was read again from its documentation's data (the same five categories; the disk-space list now also names `getattrlist`'s family, `systemFreeSize` and `systemSize`, none in the binary); build 2359's binary imports the same two symbols; the manifest is as below (ADR 207's *As built*).

## How it was checked

Apple's list (the five categories of "Describing use of required reason API", as of the agent's knowledge; to be re-read on Apple's page before the manifest is written) was compared with:
- **What the release binary imports:** `nm -u` and `strings` on the last release build for a device (`release-iphoneos/Cinnabar.app` in Xcode's DerivedData, built 2026-11-26 07:02), the same symbols App Store Connect's scan reads. To be rerun on the next TestFlight build.
- **Our Rust** (`apps/app/src-tauri/src/`): `lib.rs`, `shell_files.rs`, `background.rs`, `device_facts.rs`, `keychain_ios.rs`.
- **The Swift compiled into the app:** the Xcode project's `gen/apple/Sources`, Tauri's iOS API (`tauri-2.12.5/mobile/ios-api`), and the notifications plugin (`tauri-plugin-notifications` 0.5.0-rc.17). The dialog plugin, whose iOS picker reads a file's `modificationDate`, is compiled for macOS only (`Cargo.toml`'s `cfg(target_os = "macos")`, `lib.rs`), and its symbols are absent from the binary.
- **The web view:** WebKit is Apple's own framework and process; the page's JavaScript (Evolu's SQLite in OPFS, `localStorage`) reaches none of these APIs, and `localStorage` is not `UserDefaults`.

## The comparison

| Apple's category | Its APIs (main ones) | In the binary | Where from | Applies? |
|---|---|---|---|---|
| File timestamp | `stat`, `fstat`, `lstat`, `fstatat`, `getattrlist*`, `creationDate`, `modificationDate`, `NSURL…DateKey` | `_stat`, `_fstat` | Rust's standard library under our file code (`shell_files.rs`: `read_to_string` sizes the file with `fstat`; `create_dir_all` asks `stat` whether the folder exists) and the crates beneath Tauri. No code of ours reads a time. | **Yes, by the symbols.** Reason **C617.1**: metadata of files inside the app's container (the account marks and the wake log in the app's data folder). |
| System boot time | `systemUptime`, `mach_absolute_time()` | neither (the clock is `clock_gettime`, not on the list) | — | No |
| Disk space | `statfs`, `statvfs`, `volumeAvailableCapacity…`, `NSFileSystemFreeSize` | none | — | No |
| Active keyboards | `activeInputModes` | none | — | No |
| User defaults | `UserDefaults` / `NSUserDefaults` | none (no symbol, no selector) | — | No |

Also read, not on the list: `isLowPowerModeEnabled` and `thermalState` (`background.rs`, the wake log), `sysctlbyname` for `hw.machine`, `kern.osproductversion`, `kern.iossupportversion` (`device_facts.rs` and the crates; Apple's list names no `sysctl`).

## What the manifest would hold, if the owner agrees

`apps/app/src-tauri/PrivacyInfo.xcprivacy`, copied into the app's bundle as `Info.ios.plist` is merged (the way to wire it, and a test in `tests/integration/tauri-config.test.ts` holding its keys, is the build's unit):
- `NSPrivacyAccessedAPITypes`: one entry, `NSPrivacyAccessedAPICategoryFileTimestamp` with reason `C617.1`.
- `NSPrivacyTracking`: false; `NSPrivacyTrackingDomains`: empty.
- `NSPrivacyCollectedDataTypes`: empty (the app collects nothing; the relay sees ciphertext and an owner id, which is the App Store privacy answers' matter, in `~/cinnabar-launch/`).

## For the owner to check

1. Has App Store Connect sent an "ITMS-91053: Missing API declaration" email for any build so far (it names the category it found)? That would confirm the file-timestamp row from Apple's side.
2. Whether Apple's current list has changed since the categories above (its page, "Describing use of required reason API").
3. Then: yes or no to the manifest as above.
