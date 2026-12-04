# 155. CI stays manual, out of Phase 4's exit; the Mac app stays

- Status: **accepted (by owner, 2026-10-20, in conversation)**; decision 1 amended by ADR 246 (the workflow removed)
- Date: 2026-10-20
- Amends: `docs/phases.md` (Phase 4, Enforcement → CI); the deviation of 2026-09-29

## Context

Phase 4's plan had CI (GitHub Actions running `npm run verify`) switched back on to run by itself, with the E2E tests that assume macOS fixed first. The deviation of 2026-09-29 made it manual only while the repo is a private backup that nobody else pulls. That is still so: one person commits; the hooks refuse a commit `verify:fast` hasn't passed and a push without a review; `verify:commit` runs the full suite on a separate copy of the repo; the VPS runs the end-to-end tests on Linux. What CI would add (a clean machine, a check nobody can skip, other people's pull requests) matters once others contribute, and each run costs 11–16 minutes of GitHub's free allowance, after every unit pushed.

Planning the exit, the owner also asked why a Mac app is built when an installed web app runs on every desktop. ADR 001 took the Tauri shell from the brief and never weighed it against an installed web app. Weighed in the conversation: the Mac app keeps the recovery phrase in the Keychain (ADR 140), its data can't be evicted as a browser's can (ADR 148), and later it can schedule reminders while closed (Phase 7) and take a system-wide shortcut, which a web app can't without a server that reads the data; against it, its toolchain, signing (ADR 154), a second build to test that automation can't drive, and updates by hand.

## Decision

1. **CI is no part of Phase 4's exit.** The workflow stays manual (`workflow_dispatch`); the deviation of 2026-09-29 holds past Phase 4.
2. **The Mac app stays**, beside the web app.

## Where this lives

`docs/phases.md` (Phase 4; Enforcement → CI); `.github/workflows/ci.yml`'s comment.

## Sync impact

None.

## Consequences

Phase 4's exit no longer waits on the macOS-assuming E2E tests being seen to pass on GitHub's Linux runners. The chaos test's "Mac app" stays part of the exit.

## Revisit if

The repo goes public or someone else contributes (when CI turns on is the owner's call then); for the Mac app, if Phase 7's reminders are dropped from the desktop.
