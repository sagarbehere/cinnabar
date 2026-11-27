# 219. The Mac app updates itself

- Status: **accepted (by owner, 2026-11-22, in conversation: "I'm accepting the ADRs as written")**; asked about by the owner before launch, revised the same day after an independent review against the `tauri-plugin-updater` 2.13.3 source, the Tauri CLI, the config generation and the signing set-up; each finding folded in below. **Amended 2026-11-27 (by owner, in conversation):** first a direct, signed `.dmg` with an update notice, for good; then, in the owner's order, the Mac App Store as a second channel or this ADR's self-updater (see the amendment below).
- Date: 2026-11-22
- Amends: ADR 154 (local signing for development builds only; releases are signed with the Developer ID)

## Context

At launch the Mac app is a signed, notarized `.dmg` downloaded from the website (the owner, 2026-11-22). The iPhone and iPad app updates through the App Store, and the web app takes a new version on its next open ([UI-81]). Nothing updates the Mac app: a person keeps the version they downloaded until they think to download another.

Tauri's updater plugin does this for an app outside a store. The app fetches a JSON file (`latest.json`: version, notes, date, and per platform a download address and a signature) from an address in its config; the release build makes an update bundle (on macOS the `.app` as a `.tar.gz`) and signs it with an updater key, a key pair separate from Apple's; the app carries the public key and refuses a bundle whose signature doesn't verify; installing swaps the `.app` on disk.

What the review found the plan must also face:
- **The repository is private today**, so its releases can't be read by an installed app; the website rules say it goes public before the launch.
- **There is no signed, notarized release build yet**: the Mac app is built `--debug` and signed locally (ADR 154); the notarized `.dmg` was left until development pauses.
- **Every build is version 0.1.0**, written by hand in `scripts/lib/tauri-config.ts` and `Cargo.toml`.
- **The generated Tauri configs are committed** and checked against their source (`gen:check`), so a value from the environment can't be written into them; and the CLI refuses a build with an updater public key but no private key, and the plugin refuses to start without a public key.
- **`latest.json` isn't signed**: only the bundle is. Without more, a release with a high version number and an old, genuinely signed bundle would downgrade every copy.
- **An app run from the `.dmg` itself, or from Downloads while still quarantined (translocated), can't replace itself**; one in an `/Applications` the user can't write asks for an administrator's password.
- **An update reaches every copy within hours.** ADR 209 F6 names the risk this makes real: a release whose Tauri or WebKit upgrade moved where the webview keeps its data would make every Mac forget its recovery phrase and start a new account.
- **The Keychain is fine across updates**: a Developer ID–signed app's Keychain item is tied to its bundle id and team, so updates and renewed certificates read it without a prompt. The exception: the owner's Mac, whose item was made by the locally signed builds, prompts once at the first Developer ID build.

## Decision

1. **Preconditions.** The repository is public before the first Mac release. The update address built into the app is on the website's domain and redirects to the GitHub release's files (the owner, 2026-11-22), so the host can change without stranding installed copies.
2. **First, a release build**: signed with the Developer ID, the `.app` notarized and stapled by `tauri build` (the existing App Store Connect API key), the `.dmg` notarized and stapled on its own (`notarytool`, `stapler`, checked with `spctl`), and tried on a clean Mac account. ADR 154 is amended: local signing for development builds only.
3. **One version.** The version lives in `packages/core/src/app-info.ts` beside the name; the configs, Cargo and Settings read it; a release is a committed "release x.y.z" commit. iOS's marketing version moves with it.
4. **The updater only in a release build.** A tested `macReleaseConfig(env)` in `scripts/lib/tauri-config.ts` (as `iosReleaseConfig` is) adds `bundle.createUpdaterArtifacts`, `plugins.updater` (`pubkey` from `CINNABAR_UPDATER_PUBKEY`, `endpoints` from `CINNABAR_UPDATE_URL`, `requireSignedVersion: true`) and the version, passed to the release build alone through `tauri build --config`, never written by `npm run gen`. The app registers the plugin only when its config has an updater section, so a development build or anyone's own build never checks, and its Settings say "This copy doesn't update itself". Nothing in the code names the owner's addresses or keys.
5. **Signed versions, no downgrades.** `requireSignedVersion` from the first release (the bundle's signature carries its version); `allowDowngrades` never set. A bad release is fixed only by releasing a higher version. The notes are shown as plain text.
6. **In the app, from Rust.** The check, the download and the install run in the shell, behind three app commands (check, the held update's state, install and restart); the page gets no updater or process permission, as with the export's Save dialog. `AppHandle::restart()` restarts.
7. **When it checks and installs.** At launch, every 6 hours, and when the Mac wakes or the window takes the focus if a check is due. A newer version found is downloaded and verified at once, and held. It is installed when the person chooses *Restart to update*, or when the app quits normally (so the next launch is the new version, as on the web), unless installing would need an administrator's password, which only *Restart to update* asks for.
8. **What the person sees.** The notice the web app shows ([UI-81], its "never in a native app" changed): "A new version is ready", *Restart to update*, *What's new* (the release's page), *Hide the update notice*. Settings → General: the version, *Check for updates* ("Up to date", "Downloading…", or the restart offer), *What's new*. States: up to date, downloading, ready, failed with its reason (offline or the address down: quiet, tried again at the next check), and "Move Cinnabar to Applications to get updates" when the app runs from the disk image or a translocated copy (told by its path).
9. **One release command**, `npm run release:mac`: refuses as the deploys do (`main`, committed, pushed, a passed full run or `--without-full-run "<reason>"`: the refusals shared with `deploy-web.ts` and `testflight.ts`, not written again), and a version not newer than the latest release; builds with `macReleaseConfig`; notarizes and staples the `.dmg`; signs the bundle with the updater key; writes `latest.json` (the signature inline); creates the GitHub release as a draft, uploads the `.dmg` and the bundle, and publishes, so "latest" never points at missing files. The repository and the address come from the environment or `gh`.
10. **A release gate for the data.** Before a release goes out, the hand check in `docs/runbooks.md` passes and is recorded: install the previous release, add tasks with sync off, update to the candidate, and find the same account and tasks with no Keychain prompt. The release command refuses a version without that record. The sync impact below depends on it.
11. **The keys.** The updater's private key is a password-protected file; the key and its password are kept as two items in the login keychain and the owner's password manager. If the key is lost, installed copies can't update and need one manual download. To change keys, a release signed with the old key carries the new public key, and every copy moves over with no download.
12. **Apple Silicon only** (the owner, 2026-11-22): the release is built for `aarch64-apple-darwin`, and `latest.json` names `darwin-aarch64` alone; an Intel Mac isn't offered the app. Revisit if someone on an Intel Mac needs it.
13. **Later platforms, one format each** (the owner, 2026-11-22: keep the release burden minimal). Windows and Linux use the same plugin, key and `latest.json`, one entry per platform. Each ships a single format that updates itself: on Linux, an AppImage only (an AppImage needs FUSE, which a few minimal distributions lack: the download page says how to add it); on Windows, one installer (NSIS), not both NSIS and MSI. `.deb` and `.rpm` packages are not released: the repository's README says how to build them from source (`tauri build --bundles deb,rpm`), and that such a build doesn't update itself. iOS never uses the updater (the App Store).

## Amendment (2026-11-27): a direct download first, always; then the Mac App Store or the self-updater, in the owner's order

**Accepted (by owner, 2026-11-27, in conversation)**: asked why the Mac app should update itself and shown the alternatives with their costs, the owner first chose the Mac App Store with the `.dmg` as its fallback, then the same day replaced that: "I don't want my own app distribution to be at the mercy of Apple, unless absolutely needed … some privacy-conscious users would appreciate a direct download", and "We should do 1 first, no matter what. After that, I might choose to do either of 2 or 3 first. If I do 3 first, it makes 2 (the Mac store) fully optional."
1. **First, whatever comes after: the direct download.** Decision 2's release build (Developer ID, notarized, stapled), offered on the website as the Mac download at launch, and in the app a check for a newer version (from the release's address, decision 1) showing the web app's notice ([UI-81]) with *Download*, which opens the website's download page: no updater, no updater key, no install by the app. Its exact words and when it checks are settled in its unit. The direct download stays a channel for good, whatever else is added: the Mac's distribution doesn't depend on Apple's store.
2. **Then, in the order the owner chooses, either:**
   - **The Mac App Store, as a second channel beside the download.** A spike first: the Mac app built for the store in Apple's sandbox, each thing the shell needs tried there (the Keychain item, reminders with the app closed, the export's Save dialog, the shell's files, the web view's storage, `open_link`, sync), its result recorded here; if it works, the store version offered beside the download (one listing with the iOS app if App Store Connect allows it). The two are separate installs: the store version keeps its data in its sandbox container, so moving between them starts empty and rejoins by the recovery phrase, as a new device; the download page and Help say so, and the spike checks the Keychain item across the two. Each Mac release then passes decision 10's data check on both builds.
   - **Or the self-updater (decisions 4–11) for the direct download,** replacing point 1's notice. Built first, it makes the Mac App Store fully optional.
3. Decisions 3 (one version, built 2026-11-26), 12 (Apple Silicon only) and 13 (one format per later platform) stand. Nothing of this before the iPhone's week (Phase 7's exit).

## Where this lives

The Tauri shell (`apps/app/src-tauri`: the plugin behind the config check, the three commands, install at quit), `scripts/lib/tauri-config.ts` (`macReleaseConfig`, tested), `packages/core/src/app-info.ts` (the version), the app's update notice and Settings → General ([UI-81], [UI-22]), a *Check for updates* command in `packages/core/src/commands`, `scripts/` (the release command, its rules in a tested module beside the shared deploy refusals), `docs/runbooks.md` (the release, the gate, the keys), ADR 154's amendment, and the website (how the Mac app updates).

## Sync impact

None, provided the webview's storage stays where it was: an update replaces the app, not its data, and the new version opens the same database through the start's usual path. Decision 10 checks that for every release.

## Consequences

- A Mac user gets new versions without visiting the website, within hours of a release.
- Each release needs the release command on the Mac with the Developer ID, the API key and the updater key at hand, and the data check of decision 10.
- About 5–6 units and two hand checks: the release build; the version and the config; the updater in the shell; the notice, Settings and the command; the release command; the runbook. A real update from one release to the next can only be tried with two releases.

## Revisit if

The repository stays private (the files would need another host). (The Mac App Store, this section's first case, is one of the 2026-11-27 amendment's next steps, beside the download.)
