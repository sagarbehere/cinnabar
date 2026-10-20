# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-20, end of the forty-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done; Phase 3's exit recorded 2026-10-20 (`docs/status.json` = `{"phase": 4}`, the phase in progress). |
| **4 — sync on: the Mac app and the browser** | **Exit in progress.** Its tests are done; what's left is fixing the architecture review's findings (all of them before the exit, the owner, 2026-10-20). |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the forty-third session** (all pushed; details in `git log`):
- **ADR 155:** CI stays manual, out of Phase 4's exit; the Mac app stays.
- **ADR 156, the exit's tests:** `tests/sync/races.test.ts` (reparent races, three devices, a key rename racing a view edit); the core chaos test (`tests/chaos/replicas.test.ts`: short in `test:evolu`, long in `npm run test:chaos`); the browser chaos test (`tests/chaos/browsers.spec.ts`, by hand: the web app in WebKit for the Mac app, and Chromium, cut off at random). `npm run test:chaos` passed in full. [SYNC-12] checked by hand (overnight, Mac → web); B-24 moved to Phase 5.
- **The architecture review** (`docs/reviews/2026-10-20-architecture-review.md`): 87 findings (R-126–R-212), 79 Phase 4 defects; R-204–R-211 are Phase 5's first work (Q101). **Every question answered** (`docs/reviews/2026-10-20-decisions.md`: all as recommended but Q89, WebKit only now; Q78 and Q83 from a render).
- **Fixed:** R-126 (a list's add and remove are one write: data loss on [AGENT-16]'s path), R-174 (no whole-list tag write).

## Next: the review's findings, in its order of work (section 4)

1. **Q68's guard, ADR 157 (accepted, not built):** `Tx.write` refuses a second, different write to one column of one row in a step (`updated_by` exempt); `tx.update(…, { replan: true })` for `rekeyTwins` only; `writeInForm` stops clearing `task_prop.value` before writing it (split `writeOptionRows`' clear). Run the whole suite with the check on and name every trip in the `Sweep:`.
2. **R-171 + R-172**, one unit: `afterRules` returns the task's own values after a move (`rebasedFlags`' clearing), and typed multi-select values on creation go through it; the property test from the finding.
3. **R-173** (import refuses an unknown table), then **R-127** (property values by id, Q69: amend ADRs 138 and 125 first).
4. Then steps 2–7 of section 4. Each decision that changes behaviour gets its ADR first, `accepted (by owner, 2026-10-20, in conversation)` for what the decisions file records; R-205's `pointercancel` fix and Q97's Settings → Data line (after the iPhone check) are Phase 4 work too.
5. When every Phase 4 finding is done: the Mac app check by hand (ADR 156 decision 3), the web → Mac idle check, `npm run test:chaos`, `phase:exit` (the review dated today satisfies it), `docs/status.json` → 5.

## Waiting on the owner

- At the exit: the Mac app's chaos check by hand and the web → Mac idle check (ADR 156). For Q97: on the iPhone, make an account in a Safari tab, add to Home Screen, and see whether the installed app opens it.

## Also due

- **Small backlog items** (B-10, B-14, B-17, B-21, B-22, B-23) when their code is touched; B-14 is R-163 now.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`. Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/process.md`).
- **The web app:** deployed by the owner from the Mac (`docs/process.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153), its idle check last (ADR 156); `deploy:web --relay` warns on a protocol mismatch; `npm run test:chaos` before and after.

## Things to watch in daily use

- A key rename on one device while another edits a view under the old key leaves the view "needs repair" on both (nothing lost; `tests/sync/races.test.ts`).
- An edit that takes a task out of the view keeps it there for 5 s ([UI-46]); completing is instant, Undo in the toast (ADR 036).
- Subtasks inherit a parent's due date and deadline, so on that day the open branch shows in Today.
- A click in a multi-selection waits 0.3 s for a double-click ([UI-55]); a second click at a row that just left is ignored for 0.5 s ([CMD-33]).
