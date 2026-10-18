# Progress and handoff

Where things stand and what to do next. Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-17, the thirty-sixth session._

## Where we are

| Phase | State |
|---|---|
| 0–2 | Done. |
| 3 — views, drag and drop, properties settings | Code complete; daily use by the owner. `docs/status.json` = `{"phase": 3}`. |
| 4 — sync on: the Mac and the browser (ADR 136) | The relay is live; the rest not started. **Next.** |
| 5 — the iPhone, fully · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

- **Both architecture reviews are done:** 2026-10-01 (R-01…R-55) and 2026-10-16 (R-56…R-125), in `docs/reviews/`. The next periodic review comes at Phase 4's exit, or 7 days of active work after 2026-10-16, whichever is first (`docs/process.md`).
- **The steering was rebuilt this session (ADR 134):** a small reading set held to budgets by `docs:check`; `docs/lessons.md` (15 classes) in place of the guidance log; `docs/process.md` in place of 25 process ADRs; `docs/backlog.md` as the one place for deferred work; the `Sweep:` block for class fixes; the reviewer reruns the sweep, on Opus when a unit has one. New checks: see the session's commits.

- **The relay is live at `wss://sync.cinnabar.app`** (ADR 135, `infra/relay/`): `cinnabar-relay.service` behind the locally managed tunnel `cinnabar` (`cinnabar-tunnel.service`), admitting no owner yet (an unlisted owner gets 401). Admit the owner's id when Phase 4 first turns sync on. Hostnames: `cinnabar.app` the website, `app.cinnabar.app` the web app and PWA (its origin is permanent), `sync.cinnabar.app` the relay; the domain is on Cloudflare's free plan.

## Waiting on the owner

- A WAF rate-limit rule for `sync.cinnabar.app` (Security → WAF), if not added yet.

- D10–D12 in `docs/reviews/2026-10-17-delegated-decisions.md`, to read when convenient (built as recommended; any can be reopened).

## Next

1. **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
2. **Phase 4** by `docs/phases.md` (ADR 136): ADR 137 (accepted): the data guards in `docs/backlog.md` first, then the relay setting, onboarding, Settings → Sync and the web app on Cloudflare Pages at `app.cinnabar.app`. Before writing its first synced write, read §4 of `docs/architecture.md`; each new write path gets its two-replica test.
3. **The owner's extended testing** runs alongside Phase 4: the Mac app against the browser.
4. **The guards in `docs/backlog.md`** (B-01…B-04) when the code they guard is next touched, or before Phase 4's first sync write if sooner.

## Things to watch in daily use

Known consequences of the design, likely sources of the next feedback:
- Every edit that takes a task out of the view keeps it in place for 5 seconds ([UI-46]); completing is instant, with Undo in the toast (ADR 036).
- Subtasks inherit a parent's due date and deadline, so on the parent's due day the open branch shows in Today.
- Removing a task's only date or tag sends it back to the Inbox if it was never marked processed; dropping a tagged or dated task on the Inbox clears them.
- A single click inside a multi-selection waits 0.3 s, for a double-click ([UI-55]); a second click at the same spot within 0.5 s of a row leaving is ignored ([CMD-33]).
- Deleting a built-in view deletes no tasks; "Restore built-in views" brings it back (ADR 032).
- Tags are one word (ADR 038); older tags with spaces are marked for renaming in Settings → Tags.

## Resuming on a machine

- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`) and runs the visual snapshots.
- **The VPS** (`~/cinnabar`, user `dev`; the owner reaches it as `sagar` over the tailnet for admin, which has sudo; the relay is deployed from the Mac with `infra/relay/README.md`'s commands): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1` in `~/.profile`. Its coverage map is its own (`~/.cache/cinnabar/test-impact/`); a layout change gets its snapshot check on the Mac. Setup notes in the owner's Mycelium wiki (`references/procedures/vps-development-environment.md`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; user-changeable defaults over locked behaviour; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** read evoluhq/evolu#734 first (ADR 096).
