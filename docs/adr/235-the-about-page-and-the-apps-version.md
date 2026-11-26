# 235. The About page and the app's version

- Status: **accepted (by owner, 2026-11-26, in conversation)**: a readable version and a build number with its hash, semantic versioning, one source for the version, dropping Settings → General's version row, a link to the source and the rest of the page (decisions 1–4, 7); then, when shown this ADR and two rendered layouts, layout B, the links as build settings, the licences in the app, and the full list before the App Store release (decisions 4, 5, 6, 8)
- Date: 2026-11-26
- Amended 2026-11-26 (by owner, in conversation): decision 5's links live in `project-links.json`, a file in the repository, not in build settings: they are the project's public links, not the owner's private ones
- Relates to: ADR 150 (the version line, amended), ADR 232 decision 2 (the diagnostics' header, amended), ADR 219 decision 3 (one version), [UI-117], [UI-82]; B-214, the 2026-11-25 review's R-552

## Context

Help → About holds placeholders ([UI-117]). Settings → General's *Version* row says "2026-10-19 · 4a56da2", a commit's date and hash (ADR 150), which reads as nothing to anyone but the developer. The version number, 0.1.0, is written by hand in two places (`scripts/lib/tauri-config.ts`, `Cargo.toml`); ADR 219 decision 3 already wants one. The app is AGPL with an app-store permission, and the filter language MIT: people using it should be able to reach its source and licence from the app, and the open-source code it contains asks for its notices to come with it. CLAUDE.md's fixed point keeps the owner's accounts and addresses out of the code, and a link to the source names an account.

## Decision

1. **Semantic versioning, one number.** `APP_VERSION` in `packages/core/src/app-info.ts`, beside the name; `tauri-config.ts` reads it and a test holds `Cargo.toml`'s to it (ADR 219 decision 3, built here). 0.1.0 until the public launch, which is 1.0.0; then a minor step for a release with new features, a patch step for one of fixes alone, raised by hand in a release commit.
2. **The build: its commit count and short hash**, "Build 2277 · 4a56da2", on every platform: the count the iPhone's and iPad's builds already carry to TestFlight and the App Store (`iosReleaseConfig`), so the number in About, in TestFlight and in *Diagnostics* is one number. "· modified", "Development" and `CINNABAR_VERSION` as ADR 150 has them; the commit's date goes.
3. **About is where the build is shown**; Settings → General loses its *Version* row (ADR 150 decision 1 amended). *Diagnostics*' header shows the same words, its build number once (ADR 232 decision 2 amended).
4. **The page** ([UI-117]), the owner's layout B: the app's icon and name, and under them "Version 1.0.0 · Build 2277 (4a56da2)"; then a list whose rows open their page or link (*Licence*, *Source code*, *Support*, *Website*); *Built with* (Evolu, SQLite, Vue, Tauri, the fonts, each with its licence); and *All open-source licences*.
5. **The project's links are a file in the repository**, `project-links.json` (amended 2026-11-26; first: build settings, `CINNABAR_SOURCE_URL`, `CINNABAR_WEBSITE_URL`, `CINNABAR_SUPPORT_EMAIL`, which every build of the owner's had to remember to set, a row silently missing when one didn't): the source's, the website's and the support address, read when the app is built; a fork edits the file, a link left out is no row, and a bad value or an unknown key stops the build. The owner, 2026-11-26: these are the project's public links, which the fixed point on the owner's machines, addresses and accounts never meant to keep out (CLAUDE.md says so now). Not chosen: the links written in `app-info.ts`, beside code.
6. **The licences are shown in the app**, on a page of their own under About, from the repository's licence files bundled at build time, so they read offline and need no address; *All open-source licences* likewise. Not chosen: links to the licence files beside the source.
7. **A link opens in the browser**: in the web app a new tab; in the native apps the system's browser or mail, through a shell command that opens only `https:` and `mailto:` addresses (as `open_notification_settings` opens Settings), with no new plugin.
8. ***All open-source licences* is generated** when the app is built, from the production dependencies (npm's lockfile for the web page, `cargo metadata` for the shell): each package's name, version and licence, each distinct licence text once, and the copyright lines of packages that ship a licence file. A unit of its own, before the App Store release (not after the launch).

## As built

Unit 2 (2026-11-26): decisions 4–7. The page in layout B (`AboutHelp.vue`, its rows `aboutRows` in `packages/ui/src/logic/about.ts`), each row a command (`help.licence`, `help.source`, `help.support`, `help.website`), its title the row's label; *Licence* a page under About (`LicenceHelp.vue`, `helpSubpage`), its texts the repository's files loaded with the command's first run; the links `projectLinks` in `scripts/lib/build-info.ts` (from `project-links.json` since the amendment), refusing a value that isn't an `https:` address or an email address; opened by `apps/app/src/links.ts`: a new tab (`noopener`), or the shell's `open_link`, which checks the scheme again (macOS's `open`, UIKit's `openURL` on iOS). *Built with*'s licences are held to their packages' by `tests/integration/built-with.test.ts`. 

Unit 3 (2026-11-26): decision 8. `scripts/lib/licences.ts`: npm's lockfile walked from the shipped workspaces' own dependencies as Node resolves them (storage's Node-only adapters, `@evolu/nodejs` and `better-sqlite3`, left out by name; workspaces followed, not listed; an optional package not installed skipped); for a native build, `cargo metadata` on Tauri's target, normal dependencies only. Each package's licence files (`LICENSE*`, `COPYING*`, `NOTICE*`) grouped by text without copyright lines, title line, spacing or case; packages without one listed apart. A Vite virtual module (`virtual:open-source-licences`) makes it when first asked for, on the development server too, and the page loads it only when opened (the iOS app's: about 315 packages, 37 texts, 300 KB). Vue's own dependencies list its compilers, which the bundle doesn't contain: the list follows the declared dependencies, so it errs on the side of more.

## Consequences

- One number names a build everywhere it is shown; the date and hash a developer wants stay in the build line's hash.
- A release becomes a deliberate step: raising `APP_VERSION`.
- Forks name their own project without editing code (decision 5's choice).

## Revisit if

The App Store's review asks for a different licence display, or the generated list proves too large for a page.
