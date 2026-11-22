# 219. The Mac app updates itself

- Status: **proposed** (the owner asked whether Tauri's auto-updates are worth building before launch, 2026-11-22, in conversation)
- Date: 2026-11-22

## Context

At launch the Mac app is a signed, notarized `.dmg` downloaded from the website (the owner, 2026-11-22). The iPhone and iPad app updates through the App Store, and the web app takes a new version on its next open ([UI-81]). Nothing updates the Mac app: a person keeps the version they downloaded until they think to download another. The website says nothing about it, since nothing is decided.

Tauri's updater plugin (`tauri-plugin-updater`, with `tauri-plugin-process` for the restart) does this for an app distributed outside a store:
- The app fetches a small JSON file from an address set at build time. It names the newest version, its notes, and, per platform, a download address and a signature.
- The build makes an update bundle beside the `.dmg` (on macOS, the `.app` as a `.tar.gz`) and signs it with an updater key, a key pair separate from Apple's. The app carries the public key and refuses a bundle whose signature doesn't verify, so a download from anywhere else can't install. The bundle is also signed with the Developer ID and notarized, as the `.dmg` is.
- The app downloads the bundle, replaces itself, and starts the new version when it restarts.

## Decision

1. **The Mac app checks for a new version** when it starts and every 6 hours while it runs, through the updater plugin, and only when the build was given an update address (decision 5); a build without one (a developer's) never checks.
2. **It downloads in the background and asks before restarting.** Once the new version is downloaded and verified, the app shows the notice the web app shows for its updates ([UI-81]): "A new version is ready" with *Restart to update*, and *Hide the update notice*. It never restarts by itself: a restart in the middle of typing loses nothing ([UI-90]), but it still surprises. A check that fails (offline, the address down) says nothing and tries again at the next check; a bundle that fails its signature is discarded and logged.
3. **Settings → General** shows the app's version and *Check for updates*, which checks at once and says "Up to date" or offers the restart. The palette has *Check for updates* too.
4. **Releases live on the public repository's GitHub Releases**: each release holds the `.dmg` (for a first install, which the website links to), the update bundle and its signature, and `latest.json`, which the app reads from the repository's "latest release" address. No server of ours, and the website's download link can point at the same latest release.
5. **Nothing in the code names the owner's addresses or keys** (Cinnabar is open source, for anyone to run): the update address and the updater's public key come from the build's environment (`CINNABAR_UPDATE_URL`, `CINNABAR_UPDATER_PUBKEY`), as the Apple signing identity does (ADR 154), and the private key signs only on the release machine (`TAURI_SIGNING_PRIVATE_KEY`). Someone building their own copy points it at their own releases and key, or leaves it out.
6. **One release command**, `npm run release:mac`: builds the app with the update address and key, signs and notarizes the `.dmg` and the bundle, signs the bundle with the updater key, writes `latest.json`, and creates the GitHub release with all four (through `gh`). It refuses a version that isn't newer than the latest release, and a tree that isn't committed and pushed. The steps and where the keys live go in `docs/runbooks.md`.
7. **The updater's private key is kept like the Developer ID certificate**: in the login keychain and the owner's password manager. If it is lost, installed apps can't update and need one manual download of a build carrying a new public key; the runbook says so.
8. **Later platforms** (Windows, Linux) use the same plugin and the same `latest.json`, one entry per platform. iOS never does (the App Store).

## Where this lives

The Tauri shell (`apps/app/src-tauri`: the plugins, the capability, the build's environment), the app's update notice (the owner of [UI-81]'s notice, extended to a native update), Settings → General ([UI-22]), a command in `packages/core/src/commands` for *Check for updates*, `scripts/` (the release command, its rules in a tested module), `docs/runbooks.md` (the release and the keys), the website's Quick start and FAQ (how the Mac app updates). Spec: [UI-81] gains the Mac app's update; a new rule for the check and Settings' version line.

## Sync impact

None: an update replaces the app, not the data. The new version opens the same database; a version that changes the stored data already goes through the start's migration path.

## Consequences

- A Mac user gets new versions without visiting the website; a fix reaches them within hours of a release.
- Each release needs the release command run on the Mac with both keys at hand; a release can no longer be "rebuild and send the file".
- About 2–3 units: the plugin, the check and notice, Settings and the command; then the release command and the runbook.

## Open for the owner

- How often to check (decision 1: every 6 hours), and whether to download at once or only when asked.
- GitHub Releases (decision 4) or the website's own host for `latest.json` and the files.

## Revisit if

The Mac app moves to the Mac App Store, or the repository stops being public (the releases' address would need another host).
