# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-22, the fifty-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done; Phase 3's exit recorded 2026-10-20 (`docs/status.json` = `{"phase": 4}`). |
| 4 — sync on: the Mac app and the browser | Done; exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`): `phase:exit`, `test:chaos`, and the owner's two checks by hand on build 2b0fb64. |
| **5 — the iPhone** | **Started 2026-10-22.** Decisions accepted (`docs/reviews/2026-10-22-phase-5-decisions.md`, with the owner's iPhone checks); R-206 (the long-press menu) fixed; the scanner (ADR 171) and `npm run large-export` built, for the owner to try on the iPhone. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D39; next D40); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the fifty-second session:** B-31; Phase 4's exit; ADR 170 (scoped reviews); Phase 5's decisions and the owner's iPhone checks; R-206; ADR 171's scanner; `npm run large-export`; two scoped reviews (R-213–R-240), all done (D29–D35). New: B-42, B-43.

## Next

0. **Two bugs from the owner's iPhone test 2 (fix first):** (a) after a long-press opens the menu, the same finger, or a new press, still drags rows behind it: end click-intent's press when the long-press fires, and start no drag while a menu is open ([UI-50]). (b) the row editor closes only on blur, which iOS never gives for a tap on empty space: close it on a press outside the row, as the entry row's `onDocumentPointer` does ([CMD-44]). Then redeploy for the owner.
1. **The owner's iPhone steps** (in the conversation of 2026-10-22): deploy; R-206 on the device; import `npm run large-export`'s file into the phone's throwaway account and time views with Web Inspector (Q100's budget); join the real account with the scanner, and background the app mid-scan (whether iOS ends or mutes the camera, ADR 171). The camera failing takes the scanner out (ADR 171 decision 6).
2. **Phase 5's spec pass** (R-210), from the accepted decisions: [UI-24]–[UI-27] and [UI-32] rewritten and Part 2's rows as spec IDs, with the ADRs (the phone layout; the phone's input; its tests; the page's lifecycle), then the guards before any screen (R-204's size rule, the phone Playwright project, the touch-path registry test, the 44px check). A scoped review whenever `test:report` says one is due.
3. **Backlog added lately:** B-40 (`no-unnecessary-type-assertion`), B-41 (the strict snapshot bound), B-42 (Evolu's query cache, with B-24), B-43 (room in the owner map: the owner's call).
4. **Sizes:** `docs/architecture.md` and `docs/process.md` are at their budgets (B-43).
5. **Watch:** `tests/sync/order.test.ts`' "[TREE-05] twins…" (timed out once under load).
6. **On the VPS, next time it is used:** `git pull && npm ci`; `CINNABAR_DEV_HOSTS=.ts.net` before `npm run dev`; then a full run (nothing has run on Linux for two sessions).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing fixes; fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D29), ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To decide: B-36 (`command-id-list`'s four exceptions: a proposed change to the rule); B-39 (`group.create` has no caller).
- **For Q97 (i)** (Phase 5): on the iPhone, make an account in a Safari tab, add to Home Screen, and see whether the installed app opens it.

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
