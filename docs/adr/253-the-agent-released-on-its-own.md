# 253. The agent is released on its own, and tells you when a newer one is out

- Status: **accepted (by owner, 2026-12-09, in conversation: "I'm accepting the ADR as proposed along with all your recommendations")**, after his direction the same day ("keep the agent releases completely independent of the app releases … and once that happens, the agent updates should be as per your recommended (b)") and the recommendations shown before it: the feed at `cinnabar.app/agent/latest.json`, the first version 0.1.0, and compatibility held by the release's check rather than a handshake. Amended 2026-12-09 by the owner (OQ-37, OQ-38: *Amendment*); decision 3 by ADR 254 (proposed).
- Date: 2026-12-09
- Amends: ADR 250 (decision 20's downloads "attached to every release" by its amendment of 2026-12-06; decision 11's version), and the owner's answer to Q155 of `docs/reviews/2026-12-09-architecture-review.md` (one version, one release), which this replaces

## Context

ADR 250's amendment attached the agent's downloads to every release of the app, and Q155 (answered 2026-12-09) kept one version for both. The owner then chose the other way: an agent fix shouldn't wait for, or force, an app release (a Mac update that changes nothing for the app, a version the iPhone skips). Two things couple them and must be held when they part:

1. **GitHub's one "latest" release.** The website's Mac download and the Mac app's update feed (`cinnabar.app/download/mac`, `/mac/latest.json`) forward to the repository's latest release. An agent release marked latest would send them to a release with no `Cinnabar.dmg`.
2. **Stored forms.** The agent is built from the whole repository, core included. Released from a commit that writes a stored form released apps can't read (a new setting, kind of value or field, as the home time zone was), it would write what they read as unset or "needs repair": ADR 240 decision 4's problem, with no app release to wait on.

And nothing tells a person running the agent that a newer one is out: ADR 250 decision 11's gate speaks only when the account holds newer data.

## Decision

1. **Its own version:** `AGENT_VERSION` in `packages/core/src/app-info.ts` beside `APP_VERSION`, starting at **0.1.0**; `help`, the log's first line and MCP's server information show it (ADR 250 decision 11's build line). Its own changelog, `apps/agent/CHANGELOG.md`.
2. **Its own release:** `npm run release:agent`. It refuses what the other deploys refuse (main, committed, pushed, a passed full run) and a version not newer than the latest agent release; builds the three archives (`darwin-arm64`, its native file signed and notarized; `linux-x64`; `linux-arm64`) with `SHA256SUMS` and the feed's file; and publishes the GitHub release `agent-v<version>`, **never marked latest**, so the app's latest release stays the app's. `release:mac` attaches the app's files alone, as today. R-652's rest (a release's files and gates) is built here.
3. **Compatibility by a check, not a handshake:** `release:agent` refuses a commit that writes a stored form the latest app release can't read (decision 4 of ADR 240, held for the agent by the release itself). Each agent release's notes say the earliest app it works with ("Works with Cinnabar 0.11.0 and later"). ADR 250 decision 11's gate still refuses an agent's writes over newer data.
4. **The update notice** (option (b)): at most once a day, the agent reads its feed, **`https://cinnabar.app/agent/latest.json`**, which the website forwards to the newest agent release's file (as `/mac/latest.json` is the app's); `release:agent` checks the forward answers the new version. When a newer version is out, `cinnabar-agent status` says so and where to get it, and `get_context` carries a short note the client can pass on. It never updates itself: on Linux it runs as a sandboxed user that can't replace root-owned files, and a privileged updater is the attack surface ADR 250 avoids. A failed check is logged without task text and changes nothing else.
5. **The README** (`apps/agent/README.md`, shipped in every download and the one install guide) points at `agent-v$v` downloads, held to the archive names by a test (R-692's guard). The website gets one page (the owner, 2026-12-09, option (b)): what the agent does and doesn't do (presets, the hourly ceiling, undo, every change signed), which clients work, and a link to the README for installing; written after the week of use.

## Consequences

- The specs gain the update check ([AGENT-…] for `status` and `get_context`, with its network request named, ADR 250 decision 1's rule that the agent listens on localhost unchanged) and the version lines, before its code.
- About four units, all before the downloads go public, none before the owner's week: the version and changelog; `release:agent` with its gates; the feed and the website's forward; the update notice. During the week the owner installs from builds the agent hands him.
- An agent-only fix is an agent release; an app release no longer carries the agent.

## Not chosen

- One version and one release for both (Q155's (a), ADR 250's amendment): an agent fix would force an app release.
- The feed read from GitHub's API by tag: ties every installed agent to GitHub's API and its limits; the website's address never changes.
- A version handshake between the agent and the account: decision 11's gate already refuses the dangerous direction (an agent older than the data).
- Self-update: see decision 4.

## Amendment (2026-12-09, the owner, in conversation: OQ-37 "(b)", OQ-38 "also (b)")

1. **Decision 4's check has a switch:** `cinnabar-agent updates off|on`, on unless turned off, kept in the installation's settings; off, the agent makes no request ([AGENT-46]).
2. **Decision 3's app release** is the one ADR 254's mark names ("every native app is on X"), not the Mac's GitHub release, once ADR 254 is accepted; until then, the Mac's, as built.

