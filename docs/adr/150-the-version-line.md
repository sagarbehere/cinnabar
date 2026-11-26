# 150. Settings → General shows the build's version: its commit date and short hash

- Status: **accepted (by owner, 2026-10-19, in conversation)**: a version line in Settings → General (asked for while testing the web app's update banner, since nothing showed which build a window runs); it says the commit date and short hash, of three (the hash only; a release number bumped by hand); then, for a build from a source tree without git (a downloaded archive, a packager's sandbox), `CINNABAR_VERSION` names it, else "unknown build", of three ("unknown build" only; failing the build)
- Amended by ADR 235 (2026-11-26): the build is named in Help → About as its version, build number and hash; Settings → General's row is gone
- Date: 2026-10-19

## Context

Since the web app updates itself (ADR 147), a window may run an older build than the last deploy, and the Mac app is rebuilt by hand. Nothing showed which build was running. ADR 147's rendered options had a "Version" line in Settings → General; the update banner was chosen instead, and no line was added.

## Decision

1. **Settings → General's last row is *Version***, in the Mac app and the web app alike ([UI-82]).
2. **It says the build's commit date and short hash**: `2026-10-19 · 4a56da2` (the committer's date, `git log -1 --format=%cs`, and the hash `git rev-parse --short HEAD` prints). It is fixed when the app is built, so it names the code the window runs; the hash matches `git log` and Pages' list of deployments.
3. **A build with uncommitted changes adds "· modified"**; on Vite's development server it says "development".
4. **`CINNABAR_VERSION`, when set at build time, is the line as it is** ("1.2.0"), so a packager names their release, git or not. Without it, a source tree that isn't a git checkout builds as "unknown build"; a build never fails for want of git.

## Where this lives

- The words: core (`packages/core/src/app-info.ts`, `versionText`), from the build's facts.
- The facts: `scripts/lib/build-info.ts` reads them from git at build time; `apps/app/vite.config.ts` hands them to the app as a constant (`apps/app/src/build-info.ts`).
- The row: `packages/ui/src/components/SettingsScreen.vue`. Spec: [UI-82].

## Sync impact

None.

## Consequences

Each build differs by its line; two windows on different builds say so.

## Revisit if

Cinnabar gets numbered releases (an app store, a changelog per release).
