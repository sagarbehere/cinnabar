# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-22, the fifty-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175); the guards before any screen are built (the size rule, the phone project, the touch-path test, the 44px and 16px checks); the owner's iPhone bugs (a), (b) fixed and pushed. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D42; next D43); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the fifty-third session:** the iPhone's two bugs (a long-press's drag, [UI-50]; the row editor on a tap elsewhere, [CMD-44]); the spec pass (D38–D40, Q97 (i)'s words in [UI-40]); R-204's size rule (D41), the phone project (D42), the touch-path test ([UI-89]), the touch-target checks ([UI-32]). New: B-45, B-46, OQ-26.

## Next

The owner's iPhone test with 10,000 tasks (2026-10-23) found the app far too slow, on the Mac's web app too, and the queue unsafe on a slow device. Work in this order (the owner, 2026-10-23):

1. **B-47, the watchdog:** a slow job never lets the next start; a slow device is no storage fault. ADR first (ADR 053).
2. **B-48, the speed on the real stack:** the query plans of `tasks_v` (stand-in, Evolu, Evolu with indexes and `ANALYZE`); a browser benchmark at 10,000 tasks as [UI-36]'s guard on Evolu; then the fix it points to. Indexes alone made it 10× slower (B-48's numbers).
3. **The scoped review** (ADR 170: due since 43bcb59), between units.
4. **The phone's shell and screens** (ADR 172, R-204's order): each screen's sizes to tokens (95 left), a `@phone` test that presses its controls and passes `smallTargets`. OQ-26 before the sheet; ADR 175's measurement before the lifecycle. B-49 (import progress) when its turn comes.
5. **The owner's iPhone steps** after 1 and 2: the timings again (Q100); R-206 on the device; join the real account with the scanner, backgrounding it mid-scan (ADR 171). The phone's app holds a throwaway account with 10,003 tasks.
6. **Backlog added lately:** B-40–B-43, B-45, B-46. **Sizes:** `docs/architecture.md` is 11 bytes under its budget, `docs/process.md` at it (B-43). **Watch:** `tests/sync/order.test.ts`' "[TREE-05] twins…". **On the VPS, next time:** `git pull && npm ci`; `CINNABAR_DEV_HOSTS=.ts.net` before `npm run dev`; a full run.

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D42; D38 changes Q91's "one width" to two tokens and a pointer test, so an iPhone sideways is a phone; D39: Q103 is *Move to…*; D40: Settings → Data's new words), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller); whether Settings → Data gets *Erase this device's data…* (a fresh, empty account; nothing removed from the relay), proposed 2026-10-23.

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/process.md`).
- **The web app:** deployed by the owner from the Mac (`docs/process.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153), its idle check last (ADR 156); `deploy:web --relay` warns on a protocol mismatch; `npm run test:chaos` before and after.

Things to watch in daily use: `docs/archive/progress-2026-10.md`.
