# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-14, the hundred-and-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–5 | Done; Phase 5's exit recorded 2026-11-13 by the owner, its week of use merged into Phase 6's (`docs/status.json` = `{"phase": 6}`). |
| **6 — times of day, recurrence, notifications** | **Building** (ADR 200). Units 1–9 built and deployed; unit 10, the exit, next. **Delivered unit by unit** (ADR 202): each unit deploys to the owner's devices once reviewed and a full run passed (`docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started (ADR 199). Xcode 27.2 installed 2026-11-13; the owner leans to the $99 program and TestFlight (his wife, then friends). |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D163); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`; each finding's Status line says what is done). The 101st session did 15 findings and [VIEW-21] (bf1daf2).
**Done in the 102nd session** (531a936..HEAD, each unit reviewed, follow-ups until clean): R-449, R-450 (Q121), R-445 and R-446 (ADR 205, D157–D159: `verify:fast` runs no end-to-end, phone or snapshot test, the chooser and coverage map retired; ADR 103's strict snapshots in the full run; `npm run deploy:web` refuses a commit with no passing full run unless `--without-full-run "<reason>"`), R-451, R-452, R-458, R-459, R-460, R-461, R-472, R-466 (D160), R-475. New: B-146 (next B-147).
1. **The full run** at a low load: none since unit 9 (it covers [VIEW-21] and everything above; finzytrack's java checker held load 10–30 all of 2026-11-13/14), then `perf:sweep` alone (its result to D92). The deploy now refuses without it (ADR 205).
2. **The rest of the review:** R-465, R-467, R-468 (with B-138), R-469, R-471 (ui and app); R-473, R-474, R-464 (guards and tooling). **R-443** with Phase 7's first ADR.
3. **Unit 10's rest:** the owner's checks (a fixed time set in another zone on the Mac; the week of repeats from 2026-11-13); `npm run phase:exit`.
- **The owner answered Q121–Q132 as recommended** (2026-11-13; Q125 reworded: native first, the iOS PWA kept at a floor). Waiting on the owner: R-416; OQ-27.
- **During the owner's week:** fix what the owner finds; watch **Evolu #777** (B-102) and the plugin's #406.
- **Phase 7** starts with its ADR (Q125–Q132 as answered; R-443, the readiness list), a storage spike (Q127). **Phase 8**, the agent, after it (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08 to 2026-11-13: units 1–8 (`git log` of this file), units 5–8 from 779e328 after their full run.
- 2026-11-13: Phase 6's unit 9 (notifications: the planner, Settings → Notifications, the Mac scheduler, the click; the Mac app now macOS 13+), deployed by the owner from 7b518e1 (product code of 43d227f), web app and Mac app, **before its full run** (the load held it); the full run follows, and any fix deploys as usual.
- 2026-11-13: the smoke test's fixes (a refusal shown live; a click opens Today), by the owner from 2fd92b4.

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss. Then the checks of unit 10 (a fixed time set in another zone on the Mac).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; Xcode 27.2 installed and active (the owner, 2026-11-13, ahead of Phase 7; its ADR records it), no Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app with an App Store exception (ADR 197), MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
