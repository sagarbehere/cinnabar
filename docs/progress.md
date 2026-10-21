# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-21, end of the fiftieth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done; Phase 3's exit recorded 2026-10-20 (`docs/status.json` = `{"phase": 4}`). |
| **4 — sync on: the Mac app and the browser** | **Exit in progress:** fixing the 2026-10-20 architecture review's findings, all before the exit (the owner). By the review file's Status lines **74 of 87 done**, 13 open; R-204–R-211 are Phase 5's first work (Q101), so **5 remain for the exit**, with R-205's `pointercancel` fix and R-211's Q97 line. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): proceed on your own until the Phase 4 findings are done; take your recommendations; log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D25 so far; next D26); an ADR written under it says "accepted (by owner's delegation, 2026-10-20)". Still stop for anything destructive or outward-facing (a deploy), and for the owner's own checks.

**Done in the fiftieth session** (Status lines, D21–D25): R-179 (Q80's depth limit), R-177 (`refusals.test.ts`), R-175 (ADR 166, the drawn order), R-180, R-182–R-184, R-187 ([CMD-02]'s dependency rule), R-188–R-190. Baseline 25 → 23. Full runs passed on 7d6b343 and c28202a (the last product commit).

## Next: the review's order of work (section 4)

1. **The last five:** R-212 (this device's state read once and written whole: two windows), R-154 (the list's click and drag rules out of `TaskList.vue`, timers named), R-157 (one plain button look), R-159, R-162 (a task's built-in columns decoded once); then R-205's `pointercancel` fix and Q97's Settings → Data line.
2. **Sizes:** `docs/architecture.md` is at its budget (29 KB, 2 bytes spare): the next §1 row needs room made first (review F5 of a15cb5f); `docs/process.md` is at its budget too (D25).
3. **Watch:** `tests/sync/order.test.ts`' "[TREE-05] twins that already exist…" timed out once (5 s) in a `verify:fast` beside other tests; 0.5 s alone. If it fails again, find why it slows tenfold under load.
4. When every Phase 4 finding is done: the Mac app check by hand (ADR 156 decision 3), the web → Mac idle check, `npm run test:chaos`, `phase:exit`, `docs/status.json` → 5.
5. **On the VPS, next time it is used:** `git pull && npm ci` (the root's `postinstall` now installs `infra/relay`); set `CINNABAR_DEV_HOSTS=.ts.net` (below) before `npm run dev`, or Vite refuses the tailnet host; then a full run: nothing ran on Linux this session, and WebKit there is where a key-platform mistake (R-138) would show first.

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing fixes; fix, re-review; push. The full run (`verify:commit`) only after a unit's review and fixes, about every 6 units (at once for a risky one), never beside a review. The owner: group small findings that share files or a theme into one unit.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D25), ADR 161–166, ADR 133 decision 5. To decide: B-36 (`command-id-list`'s four exceptions: a proposed change to the rule); B-39 (`group.create` has no caller).
- At the exit: the Mac app's chaos check by hand and the web → Mac idle check (ADR 156). For Q97: on the iPhone, make an account in a Safari tab, add to Home Screen, and see whether the installed app opens it.

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29, B-31) when their code is touched; B-31 (the banner for any Evolu error) before the exit.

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
