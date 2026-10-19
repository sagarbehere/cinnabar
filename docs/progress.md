# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-19, end of the forty-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress.** The web app is live at `https://app.cinnabar.app`; the owner's Mac app and a browser sync through `wss://sync.cinnabar.app` (checked by hand, 2026-10-19). |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the forty-second session** (all pushed; details in `git log`):
- **The favicon** ([UI-39], ADR 147 decision 7 amended): the mark alone, cropped, the dark theme's red in a dark browser; `public/icons/favicon.svg` by `npm run gen`, a 32 px PNG by `npm run icons`. Deployed by the owner.
- **ADR 152** (proposed, deferred; B-27): deleting from the relay waits until before a release to everyone, perhaps until asked; Evolu's own request is [evoluhq/evolu#656](https://github.com/evoluhq/evolu/issues/656), whose design differs (other devices wipe; the owner id burned).
- **ADR 153** (B-26, [SYNC-23]): the relay answers `GET /version` (protocol, `@evolu/common`); `deploy:web --relay wss://…` warns on another protocol, notes otherwise; `infra/relay/README.md`'s *Upgrading Evolu*.
- **ADR 154** (B-25): Mac debug builds signed with a local self-signed certificate ("Cinnabar Local Signing", the login keychain) via `APPLE_SIGNING_IDENTITY`, so the Keychain remembers every build; the recipe in the ADR.
- Owner checks done: the update banner, the version line, the Keychain prompt.

## Next: Phase 4's rest, in a fresh session

1. **Phase 4's exit** (`docs/phases.md`): the Mac app and the browser converge under a scripted chaos test (random offline periods, concurrent edits); conflict and reparent-race integration tests (two replicas); 10+ minutes idle ([SYNC-12]) with B-24's budget beside it (the owner's yes first, rule 11); CI back on (fix the E2E tests that assume macOS first); the periodic architecture review (due at the exit); then `phase:exit` and `docs/status.json` → 4.
- Deleting from the relay is deferred (ADR 152, proposed; B-27): before a release to everyone.
- Ask Evolu to keep close codes (ADR 142 decision 2): only with the owner's yes before filing.

## Waiting on the owner

- **Update the relay on the VPS** to this repo's `infra/relay/` (`rsync`, `stage.sh`, then `sudo bash ~/cinnabar-relay/install.sh`; `infra/relay/README.md`), so `/version` answers; until then `deploy:web --relay` says "not checked".
- **Once, on the Mac:** `security set-key-partition-list -S apple-tool:,apple: -s -l "Cinnabar Local Signing" ~/Library/Keychains/login.keychain-db` (asks for the login password), so signing a build stops asking twice. The next build opened asks for the Keychain once more ("Always Allow"), then no more.

## Also due

- **Small backlog items** (B-10, B-14, B-17, B-21, B-22, B-23) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154) and runs the visual snapshots.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`. Its coverage map is its own; layout changes get their snapshot check on the Mac. Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`, 2026-10-19). Others (family, friends): each their own account; add their owner ids to `CINNABAR_RELAY_OWNERS` (`ssh -t … "sudo sed -i 's/^CINNABAR_RELAY_OWNERS=.*/&,<id>/' /etc/cinnabar-relay/env && sudo systemctl restart cinnabar-relay"`).
- **The web app:** deployed by the owner from the Mac (`docs/process.md`, the web app section; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153); `deploy:web --relay` warns on a protocol mismatch.

## Things to watch in daily use

- An edit that takes a task out of the view keeps it there for 5 s ([UI-46]); completing is instant, Undo in the toast (ADR 036).
- Subtasks inherit a parent's due date and deadline, so on that day the open branch shows in Today.
- Removing a task's only date or tag sends it back to the Inbox if never processed; a drop on the Inbox clears them.
- A click in a multi-selection waits 0.3 s for a double-click ([UI-55]); a second click at a row that just left is ignored for 0.5 s ([CMD-33]).
