# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-20, end of the forty-fifth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done; Phase 3's exit recorded 2026-10-20 (`docs/status.json` = `{"phase": 4}`). |
| **4 — sync on: the Mac app and the browser** | **Exit in progress:** fixing the 2026-10-20 architecture review's findings, all before the exit (the owner). **17 of 79 done**; 62 open. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. R-204–R-211 are Phase 5's first work (Q101). |

**Working under the owner's delegation** (2026-10-20): "Proceed on your own until the architecture review items are addressed; go with your recommendations, log them for me to review later." Each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`, Q68–Q90, Q97) doesn't settle goes to `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D5 so far); an ADR written under it says "accepted (by owner's delegation, 2026-10-20)". Still stop for anything destructive or outward-facing (a deploy), and for the owner's own checks.

**Done in the forty-fifth session** (pushed; details in `git log` and each finding's Status line): R-156 (words in core, a command's label its title, `spec-words.test.ts`; D4); R-145 + R-144 (ADR 159: the store in layers, start-up the queue's first job; D5); R-146 (Q73: `OVERLAYS`, one list for Esc, queued keys and held keys); R-147 (Q74: `updateView` repairs from the stored row; Save a job); R-152 + R-153 (`/` on its pinned view; the drag a gesture at once, its tasks decided in their turn); R-141 (Q72: the Evolu adapter rejects a failed write with `StorageWriteError`, by a barrier read; refused, at once; B-17's `ChangeTooBigError`). `arch:check` 709 → 697. Full runs passed on 6db9e65, e6b7ceb and 588bad5, the session's last. The owner raised `docs/architecture.md`'s budget to 29 KB and set the full run to about every 6 units (ADR 121, ADR 134).

## Next: the review's order of work (section 4), from step 3

1. **Step 3:** R-142 then R-203 (R-181, Q82, inside R-142's catalogue). With the next adapter change: `WriteHealth.refusal` takes `ErrorStore`'s type (note F5 of fb421ce).
2. **Steps 4–7** as section 4 lists them; then R-212, R-154, R-157, R-159, R-205's `pointercancel` fix, Q97's Settings → Data line.
3. When every Phase 4 finding is done: the Mac app check by hand (ADR 156 decision 3), the web → Mac idle check, `npm run test:chaos`, `phase:exit`, `docs/status.json` → 5.

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing fixes; fix, re-review; push. The full run (`verify:commit`) only after a unit's review and fixes, about every 6 units (at once for a risky one: start-up, sync, storage, the queue, behaviour only end-to-end tests cover), never beside a review: the guard blocks every test run while it goes.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D5).
- At the exit: the Mac app's chaos check by hand and the web → Mac idle check (ADR 156). For Q97: on the iPhone, make an account in a Safari tab, add to Home Screen, and see whether the installed app opens it.

## Also due

- **Small backlog items** (B-10, B-14, B-17's words, B-21, B-22, B-23, B-28, B-29, B-31) when their code is touched; B-14 is R-163 now; B-31 (the banner for any Evolu error) before the exit.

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
